import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import configService from "../../services/configService";
import bookingService from "../../services/bookingService";
import { Button, Card, Heading, Notice, Screen } from "../../components/Phase12UI";
import { colors } from "../../theme/theme";
import { getErrorMessage } from "../../utils/errorMessage";
import {
  getCleanVehicleDisplayName,
  formatVehicleCategory,
  isEVVehicle,
  getVehicleCategoryLabel,
  isPassengerCategory,
  isGoodsCategory,
  canonicalizeServiceCategory,
  SERVICE_CATEGORIES
} from "../../utils/vehicleDisplay";
import EVBadge from "../../components/EVBadge";

function AnimatedConfirmButton({ title, loading, disabled, onPress }) {
  const [buttonWidth, setButtonWidth] = useState(320);
  const [reduceMotion, setReduceMotion] = useState(false);
  const shimmerAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const isDisabled = Boolean(disabled || loading);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (enabled) => {
      setReduceMotion(Boolean(enabled));
    });

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (isDisabled || reduceMotion) {
      shimmerAnim.stopAnimation();
      shimmerAnim.setValue(0);
      return;
    }

    shimmerAnim.setValue(0);
    const loop = Animated.loop(
      Animated.timing(shimmerAnim, {
        toValue: 1,
        duration: 2200,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true
      })
    );
    loop.start();
    return () => loop.stop();
  }, [isDisabled, reduceMotion, shimmerAnim]);

  const handlePressIn = () => {
    if (isDisabled || reduceMotion) return;
    Animated.spring(scaleAnim, {
      toValue: 0.975,
      useNativeDriver: true,
      speed: 28,
      bounciness: 4
    }).start();
  };

  const handlePressOut = () => {
    if (reduceMotion) return;
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      speed: 24,
      bounciness: 4
    }).start();
  };

  const shimmerWidth = Math.max(72, Math.round(buttonWidth * 0.28));
  const translateX = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-shimmerWidth, buttonWidth + shimmerWidth]
  });

  return (
    <Animated.View style={{ marginTop: 8, transform: [{ scale: scaleAnim }] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: isDisabled, busy: Boolean(loading) }}
        disabled={isDisabled}
        onPress={() => {
          if (!isDisabled && onPress) onPress();
        }}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onLayout={(e) => {
          const w = e.nativeEvent?.layout?.width;
          if (w && w > 0) setButtonWidth(w);
        }}
        style={({ pressed }) => [
          styles.confirmButton,
          isDisabled && styles.confirmButtonDisabled,
          pressed && !isDisabled && styles.confirmButtonPressed
        ]}
      >
        {!isDisabled && !reduceMotion ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.confirmShimmer,
              {
                width: shimmerWidth,
                transform: [{ translateX }, { skewX: "-18deg" }]
              }
            ]}
          />
        ) : null}

        {loading ? (
          <ActivityIndicator size="small" color={colors.white} style={styles.confirmButtonContent} />
        ) : (
          <View style={styles.confirmButtonContent}>
            <Ionicons name="checkmark-circle" size={18} color={colors.white} />
            <Text style={styles.confirmButtonText}>{title}</Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

export default function BookingConfirmScreen({ route, navigation }) {
  const details = route.params || {};
  const bookingMode = details.bookingMode || "instant";
  const paymentMethod = "COD";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fareEstimate, setFareEstimate] = useState(null);

  const vehicleEntity = details.vehicle || {
    displayName: details.vehicle?.displayName,
    vehicleModel: details.vehicle?.vehicleModel || details.vehicleModel,
    serviceCategory: details.serviceCategory,
    vehicleType: details.vehicleType
  };

  const isPassenger = isPassengerCategory(details.serviceCategory) || isPassengerCategory(details.vehicleType) || isPassengerCategory(vehicleEntity);
  const passengerCount = Number(details.passengerCount) || Number(details.quantity) || 1;

  React.useEffect(() => {
    if (details.vehicleType) {
      import("../../services/fareService").then(({ default: fareService }) => {
        fareService.getFare(details.vehicleType)
          .then((fare) => setFareEstimate(fare))
          .catch(() => {});
      });
    }
  }, [details.vehicleType]);

  const distanceKm = Number(details.distanceKm) || 0;
  const weightVal = Number(details.weight?.value) || 0;
  const weightInTon = details.weight?.unit === "ton" ? weightVal : weightVal / 1000;
  const baseFareCharge = Number(fareEstimate?.baseFare || 0);
  const includedDistanceKm = isPassenger ? Number(fareEstimate?.includedDistanceKm || 0) : 0;
  const billableDistanceKm = Math.max(0, Number((distanceKm - includedDistanceKm).toFixed(2)));
  const distanceCharge = billableDistanceKm * (fareEstimate?.perKmRate || 0);
  const weightCharge = isPassenger ? 0 : weightInTon * (fareEstimate?.perTonRate || 0);
  const loadingCharge = (!isPassenger && details.loadingRequired) ? Number(fareEstimate?.loadingCharge || 0) : 0;
  const unloadingCharge = (!isPassenger && details.unloadingRequired) ? Number(fareEstimate?.unloadingCharge || 0) : 0;
  const calculatedFare = baseFareCharge + distanceCharge + weightCharge + loadingCharge + unloadingCharge;
  const estimatedTotal = fareEstimate
    ? Number(details.estimatedFare ?? Math.max(calculatedFare, fareEstimate.minimumFare || 0))
    : null;

  const isEV = isEVVehicle(vehicleEntity);
  const vehicleCategoryLabel = getVehicleCategoryLabel(vehicleEntity);

  const resolvedVehicleModel = getCleanVehicleDisplayName(vehicleEntity);

  const submit = async () => {
    if (busy) return;
    setError("");

    if (!distanceKm || distanceKm <= 0) {
      setError("Valid road distance is required before confirming booking. Please return to the Route screen and re-select your pickup and drop locations.");
      return;
    }

    setBusy(true);
    try {
      try {
        const config = await configService.getPublicConfig();
        if (config["booking.enabled"] === false || config["system.maintenanceMode"] === true) {
          setError(
            config["system.maintenanceMode"] === true
              ? "System is currently undergoing maintenance. Please try again later."
              : "Booking service is currently disabled. Please try again later."
          );
          setBusy(false);
          return;
        }

        const canonicalCat = canonicalizeServiceCategory(details.serviceCategory);
        if (canonicalCat === SERVICE_CATEGORIES.EV_PASSENGER && config["service.ev_passenger.enabled"] === false) {
          setError("EV Passenger Transport is currently disabled by the administrator. Please choose an alternative transport service.");
          setBusy(false);
          return;
        }
        if (canonicalCat === SERVICE_CATEGORIES.TAXI && config["service.taxi.enabled"] === false) {
          setError("Taxi Service is currently disabled by the administrator. Please choose an alternative transport service.");
          setBusy(false);
          return;
        }
      } catch (cfgErr) {
        // Non-blocking: let backend server enforce authoritative availability
      }

      const isInstant = bookingMode === "instant";
      const now = new Date();
      const todayDate = now.toISOString().split("T")[0];
      const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

      const payload = {
        pickup: details.pickup,
        drop: details.drop,
        goods: isPassenger ? `Passenger Ride (${passengerCount} passenger${passengerCount > 1 ? "s" : ""})` : details.goods,
        passengerCount: isPassenger ? passengerCount : undefined,
        weight: isPassenger ? { value: 0, unit: "kg" } : details.weight,
        quantity: isPassenger ? passengerCount : details.quantity,
        loadingRequired: isPassenger ? false : details.loadingRequired,
        unloadingRequired: isPassenger ? false : details.unloadingRequired,
        loadingInstructions: isPassenger ? undefined : details.loadingInstructions,
        unloadingInstructions: isPassenger ? undefined : details.unloadingInstructions,
        preferredPickupDate: isInstant ? todayDate : details.preferredPickupDate,
        preferredPickupTime: isInstant ? currentTime : details.preferredPickupTime,
        vehicleType: details.vehicleType,
        serviceCategory: canonicalizeServiceCategory(details.serviceCategory),
        bookingMode,
        paymentMethod: "COD",
        vehicleModel: resolvedVehicleModel
      };
      if (details.vehicleId) payload.vehicle = details.vehicleId;
      if (!details.vehicleId && details.agencyId) payload.agencyId = details.agencyId;
      if (details.customerNote) payload.customerNote = details.customerNote;

      const booking = await bookingService.createBooking(payload);
      navigation.replace("BookingSuccess", {
        booking,
        alternativeAssigned: booking.alternativeAssigned,
        serverMessage: booking.serverMessage
      });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Heading
        title="Review Your Booking"
        subtitle="Confirm all transportation details before submitting your request."
      />

      {/* ROUTE CARD */}
      <Card>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardHeaderTitle}>Route Information</Text>
          <Ionicons name="map-outline" size={18} color={colors.primary} />
        </View>

        <View style={styles.routeBox}>
          <View style={styles.routeItem}>
            <Ionicons name="radio-button-on" size={14} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.routeRoleLabel}>Pickup Location</Text>
              <Text style={styles.routeAddressText}>{details.pickup?.address}</Text>
            </View>
          </View>

          <View style={styles.routeLine} />

          <View style={styles.routeItem}>
            <Ionicons name="location" size={14} color={colors.danger} />
            <View style={{ flex: 1 }}>
              <Text style={styles.routeRoleLabel}>Drop-Off Location</Text>
              <Text style={styles.routeAddressText}>{details.drop?.address}</Text>
            </View>
          </View>

          {details.distanceKm != null && (
            <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Ionicons name="navigate-circle-outline" size={16} color={colors.primary} />
                <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>
                  Road Distance: {details.distanceKm} km
                </Text>
              </View>
              {details.durationFormatted ? (
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  Est: {details.durationFormatted}
                </Text>
              ) : null}
            </View>
          )}
        </View>
      </Card>

      {/* GOODS OR PASSENGER & SCHEDULE CARD */}
      <Card>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardHeaderTitle}>{isPassenger ? "Passenger & Schedule" : "Cargo & Schedule"}</Text>
          <Ionicons name={isPassenger ? "people-outline" : "cube-outline"} size={18} color={colors.primary} />
        </View>

        {isPassenger ? (
          <View style={styles.grid2}>
            <View style={styles.gridItem}>
              <Text style={styles.gridLabel}>Service Purpose</Text>
              <Text style={styles.gridValue}>Passenger Transportation</Text>
            </View>
            <View style={styles.gridItem}>
              <Text style={styles.gridLabel}>Passengers</Text>
              <Text style={styles.gridValue}>{passengerCount} Person{passengerCount > 1 ? "s" : ""}</Text>
            </View>
            <View style={styles.gridItem}>
              <Text style={styles.gridLabel}>Service Category</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={styles.gridValue}>{vehicleCategoryLabel}</Text>
                <EVBadge vehicle={vehicleEntity} size="small" />
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.grid2}>
            <View style={styles.gridItem}>
              <Text style={styles.gridLabel}>Cargo</Text>
              <Text style={styles.gridValue}>{details.goods}</Text>
            </View>
            <View style={styles.grid2}>
              <View style={styles.gridItem}>
                <Text style={styles.gridLabel}>Quantity</Text>
                <Text style={styles.gridValue}>{details.quantity ?? 1}</Text>
              </View>
              <View style={styles.gridItem}>
                <Text style={styles.gridLabel}>Service Category</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={styles.gridValue}>{vehicleCategoryLabel}</Text>
                  <EVBadge vehicle={vehicleEntity} size="small" />
                </View>
              </View>
            </View>
            <View style={styles.gridItem}>
              <Text style={styles.gridLabel}>Weight</Text>
              <Text style={styles.gridValue}>
                {details.weight?.value} {details.weight?.unit}
              </Text>
            </View>
          </View>
        )}

        {bookingMode === "instant" ? (
          <View style={[styles.grid2, { marginTop: isPassenger ? 10 : 0 }]}>
            <View style={styles.gridItem}>
              <Text style={styles.gridLabel}>Pickup Schedule</Text>
              <Text style={[styles.gridValue, { color: colors.primary }]}>Immediate Dispatch (Now)</Text>
            </View>
          </View>
        ) : (
          <View style={[styles.grid2, { marginTop: isPassenger ? 10 : 0 }]}>
            <View style={styles.gridItem}>
              <Text style={styles.gridLabel}>Pickup Date</Text>
              <Text style={styles.gridValue}>{details.preferredPickupDate}</Text>
            </View>
            <View style={styles.gridItem}>
              <Text style={styles.gridLabel}>Pickup Time</Text>
              <Text style={styles.gridValue}>{details.preferredPickupTime}</Text>
            </View>
          </View>
        )}

        {details.customerNote ? (
          <View style={styles.noteBox}>
            <Text style={styles.noteLabel}>{isPassenger ? "Driver Note:" : "Cargo / Driver Note:"}</Text>
            <Text style={styles.noteText}>{details.customerNote}</Text>
          </View>
        ) : null}
        {!isPassenger && (details.loadingRequired || details.unloadingRequired) ? (
          <View style={styles.noteBox}>
            <Text style={styles.noteLabel}>Handling Requirements</Text>
            {details.loadingRequired ? (
              <Text style={styles.noteText}>
                Loading required{details.loadingInstructions ? `: ${details.loadingInstructions}` : ""}
              </Text>
            ) : null}
            {details.unloadingRequired ? (
              <Text style={styles.noteText}>
                Unloading required{details.unloadingInstructions ? `: ${details.unloadingInstructions}` : ""}
              </Text>
            ) : null}
          </View>
        ) : null}
      </Card>

      {/* VEHICLE CARD */}
      <Card>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardHeaderTitle}>Vehicle Assignment</Text>
          <MaterialCommunityIcons
            name={isEV ? "lightning-bolt-outline" : isPassenger ? "car-outline" : "truck-outline"}
            size={18}
            color={isEV ? "#10B981" : colors.primary}
          />
        </View>

        <View style={styles.vehicleRow}>
          <View style={[styles.vehicleIconBadge, isEV && styles.vehicleIconBadgeEV]}>
            <MaterialCommunityIcons
              name={isEV ? "lightning-bolt" : isPassenger ? "car" : "truck-fast"}
              size={24}
              color={isEV ? "#10B981" : colors.primary}
            />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <Text style={styles.vehicleTitle}>
                {resolvedVehicleModel}
              </Text>
              <EVBadge vehicle={vehicleEntity} size="small" />
            </View>
            <Text style={styles.vehicleSubtitle}>
              Category: {vehicleCategoryLabel} · {formatVehicleCategory(details.vehicleType)}
              {isPassenger && vehicleEntity?.seatingCapacity ? ` · Seats: ${vehicleEntity.seatingCapacity}` : ""}
            </Text>
          </View>
        </View>
      </Card>

      {/* FARE & BOOKING MODE CARD */}
      <Card>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardHeaderTitle}>Fare & Booking Summary</Text>
          <Ionicons name="pricetag-outline" size={18} color={colors.primary} />
        </View>

        <View style={styles.grid2}>
          <View style={styles.gridItem}>
            <Text style={styles.gridLabel}>Booking Mode</Text>
            <Text style={[styles.gridValue, { color: colors.primary, textTransform: "uppercase" }]}>
              {bookingMode}
            </Text>
          </View>
          <View style={styles.gridItem}>
            <Text style={styles.gridLabel}>Estimated Total</Text>
            <Text style={[styles.gridValue, { color: colors.primaryDark || "#0071AB", fontWeight: "800" }]}>
              {estimatedTotal != null ? `₹${estimatedTotal.toFixed(2)}` : "Calculating..."}
            </Text>
          </View>
        </View>

        {fareEstimate ? (
          <View style={styles.noteBox}>
            <Text style={styles.noteLabel}>Road Pricing Breakdown:</Text>
            {baseFareCharge > 0 ? (
              <Text style={styles.noteText}>
                • Base Fare: ₹{baseFareCharge.toFixed(2)}
                {includedDistanceKm > 0 ? ` (includes first ${includedDistanceKm} km)` : ""}
              </Text>
            ) : null}
            <Text style={styles.noteText}>
              • {includedDistanceKm > 0 ? "Additional Distance" : "Distance"}: {billableDistanceKm} km × ₹{fareEstimate.perKmRate}/km = ₹{distanceCharge.toFixed(2)}
            </Text>
            {!isPassenger && (
              <Text style={styles.noteText}>
                • Cargo Weight: {weightInTon.toFixed(2)} ton × ₹{fareEstimate.perTonRate || 0}/ton = ₹{weightCharge.toFixed(2)}
              </Text>
            )}
            <Text style={styles.noteText}>
              • Minimum Fare: ₹{fareEstimate.minimumFare} (Applied if calculated total is less)
            </Text>
            {!isPassenger && details.loadingRequired ? (
              <Text style={styles.noteText}>• Loading: ₹{loadingCharge.toFixed(2)}</Text>
            ) : null}
            {!isPassenger && details.unloadingRequired ? (
              <Text style={styles.noteText}>• Unloading: ₹{unloadingCharge.toFixed(2)}</Text>
            ) : null}
            <Text style={styles.noteText}>
              Waiting and extra-distance charges, if applicable, are settled based on recorded trip details.
            </Text>
          </View>
        ) : null}
      </Card>

      {/* PAYMENT METHOD SELECTION CARD */}
      <Card>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardHeaderTitle}>Payment Method</Text>
          <Ionicons name="wallet-outline" size={18} color={colors.primary} />
        </View>

        <View style={styles.paymentOptionList}>
          {/* COD OPTION */}
          <Pressable
            style={[
              styles.paymentOptionCard,
              styles.paymentOptionCardActive
            ]}
            accessibilityRole="radio"
            accessibilityState={{ selected: true }}
          >
            <View style={styles.paymentRadioRow}>
              <View style={[styles.radioDot, styles.radioDotActive]}>
                <View style={styles.radioDotInner} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={styles.paymentOptionTitle}>Cash on Delivery (COD)</Text>
                  <View style={styles.badgeSuccess}>
                    <Text style={styles.badgeSuccessText}>Cash</Text>
                  </View>
                </View>
                <Text style={styles.paymentOptionDesc}>
                  Pay the driver in cash according to the booking payment terms.
                </Text>
              </View>
              <MaterialCommunityIcons name="cash-multiple" size={24} color={colors.primary} />
            </View>
          </Pressable>
        </View>

        <View style={styles.selectedPaymentNotice}>
          <Ionicons name="information-circle-outline" size={16} color={colors.primary} />
          <Text style={styles.selectedPaymentNoticeText}>
            Selected: <Text style={{ fontWeight: "700" }}>Cash on Delivery (COD)</Text> · Pay the driver in cash according to the booking payment terms.
          </Text>
        </View>
      </Card>

      {distanceKm <= 0 ? (
        <Notice
          type="error"
          message="Road distance is 0 km. OpenRouteService distance could not be determined. Please go back to the Route screen to verify pickup and destination points."
        />
      ) : null}

      <Notice message={error} />

      <AnimatedConfirmButton
        title="Confirm & Submit Request"
        loading={busy}
        disabled={busy || distanceKm <= 0}
        onPress={submit}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  confirmButton: {
    position: "relative",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 50,
    borderRadius: 14,
    paddingHorizontal: 18,
    backgroundColor: colors.primary
  },
  confirmButtonDisabled: {
    opacity: 0.55
  },
  confirmButtonPressed: {
    opacity: 0.92
  },
  confirmShimmer: {
    position: "absolute",
    top: -12,
    bottom: -12,
    left: 0,
    backgroundColor: "rgba(255, 255, 255, 0.24)",
    zIndex: 1
  },
  confirmButtonContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    zIndex: 2
  },
  confirmButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.2
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4
  },
  cardHeaderTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700"
  },
  routeBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: 12,
    gap: 4
  },
  routeItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10
  },
  routeRoleLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "600"
  },
  routeAddressText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
    marginTop: 1
  },
  routeLine: {
    width: 1,
    height: 12,
    backgroundColor: colors.line,
    marginLeft: 6,
    marginVertical: 1
  },
  grid2: {
    flexDirection: "row",
    gap: 12
  },
  gridItem: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 8,
    padding: 10,
    gap: 2
  },
  gridLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "500"
  },
  gridValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700"
  },
  noteBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: 8,
    padding: 10,
    gap: 2
  },
  noteLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "600"
  },
  noteText: {
    color: colors.textLight,
    fontSize: 13,
    fontStyle: "italic"
  },
  vehicleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  vehicleIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center"
  },
  vehicleIconBadgeEV: {
    backgroundColor: "rgba(16, 185, 129, 0.15)"
  },
  vehicleTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700"
  },
  vehicleSubtitle: {
    color: colors.textMuted,
    fontSize: 12,
    textTransform: "capitalize",
    marginTop: 1
  },
  paymentOptionList: {
    gap: 10,
    marginTop: 6
  },
  paymentOptionCard: {
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 12,
    backgroundColor: colors.surface
  },
  paymentOptionCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceAlt
  },
  paymentRadioRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  radioDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center"
  },
  radioDotActive: {
    borderColor: colors.primary
  },
  radioDotInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary
  },
  paymentOptionTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  paymentOptionDesc: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16
  },
  badgeSuccess: {
    backgroundColor: colors.badgePaidBg || "#D1FADF",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4
  },
  badgeSuccessText: {
    color: colors.badgePaidText || "#027A48",
    fontSize: 10,
    fontWeight: "700"
  },
  badgeInfo: {
    backgroundColor: colors.badgePendingBg || "#E0F2FE",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4
  },
  badgeInfoText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: "700"
  },
  selectedPaymentNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.surfaceAlt
  },
  selectedPaymentNoticeText: {
    flex: 1,
    color: colors.textLight,
    fontSize: 12,
    lineHeight: 16
  }
});
