import React, { useCallback, useEffect, useState } from "react";
import { Alert, Text, View, StyleSheet, Pressable, Image } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import bookingService from "../../services/bookingService";
import configService from "../../services/configService";
import paymentService from "../../services/paymentService";
import ratingService from "../../services/ratingService";
import { joinBookingRoom, subscribeToBookingEvents } from "../../services/socketService";
import { getErrorMessage } from "../../utils/errorMessage";
import { Button, Card, Field, Heading, Loading, Notice, Screen, Status } from "../../components/Phase12UI";
import { colors, shadows } from "../../theme/theme";
import {
  getCleanVehicleDisplayName,
  isEVVehicle,
  getVehicleCategoryLabel,
  isPassengerCategory,
  isGoodsCategory,
  canonicalizeServiceCategory
} from "../../utils/vehicleDisplay";
import EVBadge from "../../components/EVBadge";
import RazorpayCheckoutModal from "../../components/RazorpayCheckoutModal";
import { useLanguage } from "../../store/LanguageContext";
import { useAppTheme } from "../../store/ThemeContext";

export default function BookingDetailsScreen({ route, navigation }) {
  const { t } = useLanguage();
  const { colors: themeColors } = useAppTheme();
  const bookingId = route.params?.bookingId || route.params?.id;
  const [booking, setBooking] = useState(null);
  const [reason, setReason] = useState("");
  const [showCancelInput, setShowCancelInput] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [generatingOtp, setGeneratingOtp] = useState(false);
  const [otpActionError, setOtpActionError] = useState("");
  const [cancelSuccess, setCancelSuccess] = useState("");
  const [error, setError] = useState("");
  const [paymentInfo, setPaymentInfo] = useState(null);
  const [paymentStatus, setPaymentStatus] = useState(null);
  const [paymentEnabled, setPaymentEnabled] = useState(false);
  const [hasRating, setHasRating] = useState(false);
  const [switchingPayment, setSwitchingPayment] = useState(false);
  const [checkoutModalVisible, setCheckoutModalVisible] = useState(false);
  const [activeCheckoutOrder, setActiveCheckoutOrder] = useState(null);
  const [approveWaiting, setApproveWaiting] = useState(false);
  const [approveExtraDistance, setApproveExtraDistance] = useState(false);

  const handleSwitchPaymentMethod = async (newMethod) => {
    if (!booking || switchingPayment) return;
    if (booking.paymentMethod === newMethod) return;
    if (booking.paymentStatus === "paid") return;

    setSwitchingPayment(true);
    setError("");
    try {
      const res = await paymentService.updatePaymentMethod(booking._id, newMethod);
      setBooking((prev) => ({
        ...prev,
        paymentMethod: res.paymentMethod || newMethod
      }));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSwitchingPayment(false);
    }
  };

  const load = useCallback(async () => {
    setError("");
    try {
      const currentBooking = await bookingService.getBooking(bookingId);
      setBooking(currentBooking);
      joinBookingRoom(currentBooking._id);

      if (currentBooking.bookingStatus === "completed" && currentBooking.driver) {
        try {
          const ratingData = await ratingService.getBookingRating(currentBooking._id);
          setHasRating(Boolean(ratingData));
        } catch (ratingError) {
          // ignore rating 404
        }
      } else {
        setHasRating(false);
      }

      const config = await configService.getPublicConfig();
      const isPaymentEnabled = config["payment.enabled"] === true;
      setPaymentEnabled(isPaymentEnabled);

      if (isPaymentEnabled) {
        try {
          const statusData = await paymentService.getPaymentStatus(currentBooking._id);
          setPaymentStatus(statusData);
        } catch (paymentError) {
          // If no payment record exists yet (404), that is an expected initial state before order creation
          if (paymentError?.response?.status !== 404) {
            setError(getErrorMessage(paymentError));
          }
          setPaymentStatus(null);
        }
      } else {
        setPaymentStatus(null);
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    if (!booking) return undefined;
    const unsubscribe = subscribeToBookingEvents((eventName, payload) => {
      if (
        booking &&
        (payload?.bookingId === booking.bookingId || payload?.bookingId === booking._id)
      ) {
        load();
      }
    });
    return unsubscribe;
  }, [booking?._id, booking?.bookingId, load]);

  const cancel = async () => {
    if (!booking?._id || busy) return;
    setBusy(true);
    setError("");
    setCancelSuccess("");
    try {
      const updated = await bookingService.cancelBooking(booking._id, reason.trim());
      setBooking((prev) => ({
        ...prev,
        ...updated,
        bookingStatus: updated?.bookingStatus || "cancelled"
      }));
      setShowCancelInput(false);
      setReason("");
      setCancelSuccess("Booking cancelled successfully.");
      loadDetails().catch(() => {});
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const createPaymentOrder = async (paymentPurpose = "initial") => {
    if (!booking || busy) return;
    setBusy(true);
    setError("");
    try {
      // Ensure backend booking paymentMethod is set to ONLINE before creating order
      if (booking.paymentMethod !== "ONLINE") {
        await paymentService.updatePaymentMethod(booking._id, "ONLINE");
        setBooking((prev) => ({ ...prev, paymentMethod: "ONLINE" }));
      }

      const order = await paymentService.createOrder(booking._id, paymentPurpose);
      if (!order?.orderId) {
        throw new Error("Payment order could not be established by the gateway.");
      }
      setPaymentInfo(order);

      // Refresh payment record state now that the order is confirmed
      try {
        const updatedStatus = await paymentService.getPaymentStatus(booking._id);
        setPaymentStatus(updatedStatus);
      } catch (statusError) {
        // Safe fallback
      }

      setActiveCheckoutOrder({
        orderId: order.orderId,
        amount: order.amount,
        currency: order.currency || "INR",
        keyId: order.keyId,
        bookingRef: booking.bookingId || booking._id,
        customerName: booking.customer?.fullName || booking.customer?.name || "",
        customerPhone: booking.customer?.phone || ""
      });
      setCheckoutModalVisible(true);
    } catch (requestError) {
      setPaymentInfo(null);
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const handlePaymentSuccess = async (response) => {
    setCheckoutModalVisible(false);
    setBusy(true);
    setError("");
    try {
      await paymentService.verifyPayment({
        bookingId: booking._id,
        razorpay_order_id: response.razorpay_order_id,
        razorpay_payment_id: response.razorpay_payment_id,
        razorpay_signature: response.razorpay_signature
      });
      Alert.alert("Payment Successful", "Your payment was verified successfully!");
      await load();
    } catch (verifyErr) {
      setError(getErrorMessage(verifyErr));
    } finally {
      setBusy(false);
    }
  };

  const handlePaymentError = (errPayload) => {
    setCheckoutModalVisible(false);
    const msg =
      typeof errPayload === "string"
        ? errPayload
        : errPayload?.description || errPayload?.message || "Payment could not be completed.";
    setError(msg);
  };

  const handlePaymentDismiss = () => {
    setCheckoutModalVisible(false);
  };

  const reviewTripAdjustments = async () => {
    if (!booking || busy) return;
    setBusy(true);
    setError("");
    try {
      const updatedBooking = await bookingService.approveTripAdjustments(booking._id, {
        approveWaiting,
        approveExtraDistance
      });
      setBooking(updatedBooking);
      setApproveWaiting(false);
      setApproveExtraDistance(false);
      await load();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateStartOtp = async () => {
    if (!booking?._id || generatingOtp) return;
    setGeneratingOtp(true);
    setOtpActionError("");
    try {
      const result = await bookingService.generateStartOtp(booking._id);
      if (result?.booking) {
        setBooking(result.booking);
      } else if (result?.startOtp) {
        setBooking((prev) => ({
          ...prev,
          startOtp: result.startOtp,
          startOtpExpiresAt: result.startOtpExpiresAt
        }));
      }
    } catch (err) {
      setOtpActionError(getErrorMessage(err));
    } finally {
      setGeneratingOtp(false);
    }
  };

  if (loading) {
    return (
      <Screen>
        <Loading label="Loading booking details..." />
      </Screen>
    );
  }

  if (!booking) {
    return (
      <Screen>
        <Card style={{ padding: 24, alignItems: "center" }}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "700" }}>
            Booking not found
          </Text>
          <Button
            title="Back to Bookings"
            onPress={() => navigation.navigate("MainTabs", { screen: "Bookings" })}
            style={{ marginTop: 12 }}
          />
        </Card>
      </Screen>
    );
  }

  const isCancellable =
    ["pending", "accepted"].includes(booking.bookingStatus) &&
    !booking.startedAt &&
    !booking.tripCompletedAt &&
    !booking.completedAt &&
    !booking.cancelledAt;
  const isCompleted = booking.bookingStatus === "completed";
  const isTripCompletedPendingCash = booking.bookingStatus === "in-progress" && Boolean(booking.tripCompletedAt);
  const canRateBooking = isCompleted && ((booking.paymentMethod || "COD") !== "COD" || booking.paymentStatus === "paid");
  const isPassenger = isPassengerCategory(booking);
  const adjustmentRates = booking.pricingSnapshot || {};
  const requestedAdjustments = booking.postTripAdjustments || {};
  const waitingAdjustment = Number((
    (Number(requestedAdjustments.waitingMinutes || 0) / 60) *
    Number(adjustmentRates.waitingChargePerHour || 0)
  ).toFixed(2));
  const distanceAdjustment = Number((
    Number(requestedAdjustments.extraDistanceKm || 0) *
    Number(adjustmentRates.extraDistanceChargePerKm || 0)
  ).toFixed(2));
  const finalSnapshot = booking.finalPricingSnapshot;
  const paymentDue = Number(paymentStatus?.balanceDue ?? Math.max(
    0,
    Number(((finalSnapshot?.finalFare ?? booking.estimatedFare) - Number(paymentStatus?.amountPaid || 0)).toFixed(2))
  ));

  return (
    <Screen>
      {/* ALTERNATIVE VEHICLE ASSIGNMENT NOTICE */}
      {booking.alternativeVehicleAssigned ? (
        <Card style={{ backgroundColor: themeColors.warningBg, borderColor: themeColors.warningBorder, borderWidth: 1, padding: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="information-circle" size={20} color={themeColors.warningText} />
            <Text style={{ color: themeColors.warningText, fontSize: 13, fontWeight: "700", flex: 1 }}>
              {t("bookingDetails.altNotice")}
            </Text>
          </View>
        </Card>
      ) : null}

      {/* HEADER CARD */}
      <Card style={styles.headerCard}>
        <View style={styles.headerBlock}>
          <View style={styles.bookingIdSection}>
            <View style={styles.bookingIdRow}>
              <Text style={[styles.bookingId, { color: themeColors.text }]}>{booking.bookingId}</Text>
              <EVBadge vehicle={booking} size="small" />
            </View>
            {booking.createdAt ? (
              <Text style={[styles.bookingDate, { color: themeColors.textMuted }]}>
                {new Date(booking.createdAt).toLocaleDateString()}
              </Text>
            ) : null}
          </View>
          <View style={styles.badgesRow}>
            {booking.bookingMode ? (
              <View style={[styles.modeBadge, { backgroundColor: themeColors.surfaceAlt }]}>
                <Text style={[styles.modeBadgeText, { color: themeColors.primary }]}>
                  {booking.bookingMode}
                </Text>
              </View>
            ) : null}
            <Status
              value={booking.bookingStatus}
              assignmentStatus={booking.assignmentStatus}
              assigned={Boolean(booking.driver)}
              tripCompleted={Boolean(booking.tripCompletedAt)}
              style={styles.statusBadgeWrap}
            />
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: themeColors.lineLight }]} />

        <View style={styles.fareRow}>
          <Text style={[styles.fareLabel, { color: themeColors.textMuted }]}>
            {isTripCompletedPendingCash || isCompleted ? t("bookingDetails.finalFare") : t("booking.estimatedTotal")}
          </Text>
          <Text style={[styles.fareValue, { color: themeColors.text }]}>₹{booking.finalFare ?? booking.estimatedFare}</Text>
        </View>
      </Card>

      {/* TRIP START OTP CARD */}
      {booking.bookingStatus === "accepted" && booking.startOtp && (!booking.startOtpExpiresAt || new Date(booking.startOtpExpiresAt).getTime() > Date.now()) ? (
        <Card style={[styles.otpCard, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.primary }]}>
          <View style={styles.otpHeaderRow}>
            <View style={[styles.otpIconWrap, { backgroundColor: themeColors.surface }]}>
              <Ionicons name="key-outline" size={18} color={themeColors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.otpTitle, { color: themeColors.text }]}>{t("booking.tripStartOtp")}</Text>
              <Text style={[styles.otpSubtitle, { color: themeColors.textMuted }]}>
                {t("booking.shareOtpMessage")}
              </Text>
            </View>
          </View>
          <View style={styles.otpDigitsRow}>
            {String(booking.startOtp)
              .slice(0, 6)
              .split("")
              .map((digit, idx) => (
                <View key={`${idx}-${digit}`} style={[styles.otpDigitBox, { backgroundColor: themeColors.surface, borderColor: themeColors.line }]}>
                  <Text style={[styles.otpDigitText, { color: themeColors.text }]}>{digit}</Text>
                </View>
              ))}
          </View>
          {booking.startOtpExpiresAt ? (
            <Text style={[styles.otpExpiryText, { color: themeColors.textMuted }]}>
              {t("receipt.validUntil")} {new Date(booking.startOtpExpiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </Text>
          ) : null}
        </Card>
      ) : booking.bookingStatus === "accepted" ? (
        <Card style={[styles.otpCard, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.primary }]}>
          <View style={styles.otpHeaderRow}>
            <View style={[styles.otpIconWrap, { backgroundColor: themeColors.surface }]}>
              <Ionicons name="key-outline" size={18} color={themeColors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.otpTitle, { color: themeColors.text }]}>{t("booking.tripStartOtp")}</Text>
              <Text style={[styles.otpSubtitle, { color: themeColors.textMuted }]}>
                {t("bookingDetails.otpUnavailable")}
              </Text>
            </View>
          </View>
          {otpActionError ? <Notice message={otpActionError} /> : null}
          <Button
            title={t("booking.generateStartOtp")}
            loading={generatingOtp}
            disabled={generatingOtp}
            icon={<Ionicons name="refresh-outline" size={16} color={themeColors.white} />}
            onPress={handleGenerateStartOtp}
          />
        </Card>
      ) : null}

      {/* ROUTE CARD */}
      <Card>
        <View style={styles.sectionTitleRow}>
          <Text style={[styles.sectionTitle, { color: themeColors.text }]}>{t("bookingDetails.routeTitle")}</Text>
          <Pressable
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              backgroundColor: themeColors.surfaceAlt,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 8
            }}
            onPress={() =>
              navigation.navigate("BookingLocation", {
                viewOnly: true,
                pickup: booking.pickup,
                drop: booking.drop,
                vehicleType: booking.vehicleType,
                serviceCategory: booking.serviceCategory
              })
            }
          >
            <Ionicons name="map-outline" size={14} color={themeColors.primary} />
            <Text style={{ fontSize: 12, fontWeight: "700", color: themeColors.primary }}>{t("bookingDetails.viewRoute")}</Text>
          </Pressable>
        </View>

        <View style={[styles.routeBox, { backgroundColor: themeColors.surfaceAlt }]}>
          <View style={styles.routeItem}>
            <Ionicons name="radio-button-on" size={14} color={themeColors.primary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.routeLabel, { color: themeColors.textMuted }]}>{t("booking.pickupLocation")}</Text>
              <Text style={[styles.routeText, { color: themeColors.text }]}>{booking.pickup?.address}</Text>
            </View>
          </View>

          <View style={[styles.routeLine, { backgroundColor: themeColors.line }]} />

          <View style={styles.routeItem}>
            <Ionicons name="location" size={14} color={themeColors.danger} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.routeLabel, { color: themeColors.textMuted }]}>{t("booking.dropLocation")}</Text>
              <Text style={[styles.routeText, { color: themeColors.text }]}>{booking.drop?.address}</Text>
            </View>
          </View>
        </View>
      </Card>

      {/* DRIVER & VEHICLE INFO */}
      <Card>
        <View style={styles.sectionTitleRow}>
          <Text style={[styles.sectionTitle, { color: themeColors.text }]}>{t("bookingDetails.driverVehicleTitle")}</Text>
          <MaterialCommunityIcons
            name={isEVVehicle(booking) ? "lightning-bolt-outline" : isPassenger ? "car-outline" : "truck-outline"}
            size={18}
            color={isEVVehicle(booking) ? "#10B981" : themeColors.primary}
          />
        </View>

        {booking.driver ? (
          <View style={[styles.driverInfoBox, { backgroundColor: themeColors.surfaceAlt }]}>
            <View style={[styles.driverAvatar, { backgroundColor: themeColors.surface }]}>
              <Ionicons name="person" size={20} color={themeColors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.driverName, { color: themeColors.text }]}>
                {booking.driver.fullName || booking.driver.name || t("bookingDetails.assignedDriver")}
              </Text>
              <Text style={[styles.driverPhone, { color: themeColors.textMuted }]}>
                {booking.driver.phone || t("bookingDetails.phoneDispatch")}
              </Text>
            </View>
          </View>
        ) : (
          <View style={[styles.unassignedBox, { backgroundColor: themeColors.surfaceAlt }]}>
            <Ionicons name="hourglass-outline" size={18} color={themeColors.textMuted} />
            <Text style={[styles.unassignedText, { color: themeColors.textMuted }]}>
              {t("bookingDetails.unassignedMsg")}
            </Text>
          </View>
        )}

        <View style={styles.vehicleInfoRow}>
          <Text style={[styles.infoLabel, { color: themeColors.textMuted }]}>{t("vehicleDetails.serviceCategory")}:</Text>
          <View style={styles.infoValueGroup}>
            <Text style={[styles.infoValue, { color: themeColors.text }]}>
              {getVehicleCategoryLabel(booking)}
            </Text>
            <EVBadge vehicle={booking} size="small" />
          </View>
        </View>

        <View style={styles.vehicleInfoRow}>
          <Text style={[styles.infoLabel, { color: themeColors.textMuted }]}>{t("bookingDetails.vehicleModel")}</Text>
          <View style={styles.infoValueGroup}>
            <Text style={[styles.infoValue, { color: themeColors.text }]}>
              {getCleanVehicleDisplayName(booking, booking.vehicleType)}
            </Text>
            <EVBadge vehicle={booking} size="small" />
          </View>
        </View>

        {booking.vehicle?.vehicleNumber ? (
          <View style={styles.vehicleInfoRow}>
            <Text style={[styles.infoLabel, { color: themeColors.textMuted }]}>{t("bookingDetails.vehicleNumber")}</Text>
            <Text style={[styles.infoValue, { color: themeColors.text }]}>{booking.vehicle.vehicleNumber}</Text>
          </View>
        ) : null}

        {isPassenger && (booking.vehicle?.seatingCapacity || booking.passengerCount) ? (
          <View style={styles.vehicleInfoRow}>
            <Text style={[styles.infoLabel, { color: themeColors.textMuted }]}>{t("bookingDetails.seatingCapacity")}</Text>
            <Text style={[styles.infoValue, { color: themeColors.text }]}>
              {booking.vehicle?.seatingCapacity ? `${booking.vehicle.seatingCapacity} ${t("vehicleList.passengers")}` : t("bookingDetails.standardSeating")}
            </Text>
          </View>
        ) : null}
      </Card>

      {/* CARGO OR PASSENGER & SCHEDULE */}
      <Card>
        <View style={styles.sectionTitleRow}>
          <Text style={[styles.sectionTitle, { color: themeColors.text }]}>{isPassenger ? t("booking.passengerSpecs") : t("booking.cargoSpecs")}</Text>
          <Ionicons name={isPassenger ? "people-outline" : "cube-outline"} size={16} color={themeColors.primary} />
        </View>

        {isPassenger ? (
          <View style={styles.cargoGrid}>
            <View style={[styles.cargoItem, { backgroundColor: themeColors.surfaceAlt }]}>
              <Text style={[styles.cargoLabel, { color: themeColors.textMuted }]}>{t("bookingDetails.servicePurpose")}</Text>
              <Text style={[styles.cargoVal, { color: themeColors.text }]}>{t("bookingDetails.passengerTransport")}</Text>
            </View>
            <View style={[styles.cargoItem, { backgroundColor: themeColors.surfaceAlt }]}>
              <Text style={[styles.cargoLabel, { color: themeColors.textMuted }]}>{t("vehicleList.passengers")}</Text>
              <Text style={[styles.cargoVal, { color: themeColors.text }]}>
                {booking.passengerCount || booking.quantity || 1} {t("vehicleList.passengers")}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.cargoGrid}>
            <View style={[styles.cargoItem, { backgroundColor: themeColors.surfaceAlt }]}>
              <Text style={[styles.cargoLabel, { color: themeColors.textMuted }]}>{t("goodsDetails.stepGoods")}</Text>
              <Text style={[styles.cargoVal, { color: themeColors.text }]}>{booking.goods || t("receipt.generalCargo")}</Text>
            </View>
            <View style={[styles.cargoItem, { backgroundColor: themeColors.surfaceAlt }]}>
              <Text style={[styles.cargoLabel, { color: themeColors.textMuted }]}>{t("goodsDetails.cargoWeightLabel")}</Text>
              <Text style={[styles.cargoVal, { color: themeColors.text }]}>
                {booking.weight?.value || 0} {booking.weight?.unit || "kg"}
              </Text>
            </View>
          </View>
        )}

        {booking.preferredPickupDate ? (
          <View style={styles.cargoGrid}>
            <View style={[styles.cargoItem, { backgroundColor: themeColors.surfaceAlt }]}>
              <Text style={[styles.cargoLabel, { color: themeColors.textMuted }]}>{t("confirmBooking.pickupDate")}</Text>
              <Text style={[styles.cargoVal, { color: themeColors.text }]}>{booking.preferredPickupDate}</Text>
            </View>
            <View style={[styles.cargoItem, { backgroundColor: themeColors.surfaceAlt }]}>
              <Text style={[styles.cargoLabel, { color: themeColors.textMuted }]}>{t("confirmBooking.pickupTime")}</Text>
              <Text style={[styles.cargoVal, { color: themeColors.text }]}>{booking.preferredPickupTime || "—"}</Text>
            </View>
          </View>
        ) : null}

        {booking.customerNote ? (
          <View style={[styles.noteBox, { backgroundColor: themeColors.surfaceAlt }]}>
            <Text style={[styles.noteLabel, { color: themeColors.textMuted }]}>{t("confirmBooking.driverNote")}</Text>
            <Text style={[styles.noteVal, { color: themeColors.text }]}>{booking.customerNote}</Text>
          </View>
        ) : null}
      </Card>

      {/* DELIVERY OR TRIP PROOF */}
      {(booking.deliveryProofUrl || booking.deliveryProof?.url) ? (
        <Card>
          <View style={styles.sectionTitleRow}>
            <Text style={[styles.sectionTitle, { color: themeColors.text }]}>{isPassenger ? t("bookingDetails.tripProof") : t("bookingDetails.deliveryProof")}</Text>
            <Ionicons name="checkmark-done-circle-outline" size={18} color="#12B76A" />
          </View>
          <View style={{ marginTop: 10, alignItems: "center" }}>
            <Image
              source={{ uri: booking.deliveryProofUrl || booking.deliveryProof?.url }}
              style={{ width: "100%", height: 220, borderRadius: 8, resizeMode: "cover" }}
            />
            {booking.unloadedAt ? (
              <Text style={{ marginTop: 8, fontSize: 13, color: colors.textSecondary }}>
                {isPassenger ? "Completed: " : "Delivered & Unloaded: "}
                {new Date(booking.unloadedAt).toLocaleString()}
              </Text>
            ) : null}
          </View>
        </Card>
      ) : null}

      {/* PAYMENT & BILLING CARD */}
      <Card>
        <View style={styles.sectionTitleRow}>
          <Text style={[styles.sectionTitle, { color: themeColors.text }]}>{t("bookingDetails.paymentBilling")}</Text>
          <Ionicons name="wallet-outline" size={18} color={themeColors.primary} />
        </View>

        <View style={styles.billingSummaryRow}>
          <View>
            <Text style={[styles.billingAmountLabel, { color: themeColors.textMuted }]}>{t("bookingDetails.bookingAmount")}</Text>
            <Text style={[styles.billingAmountValue, { color: themeColors.text }]}>
              ₹{booking.finalFare || booking.estimatedFare}
            </Text>
          </View>
          <View
            style={[
              styles.statusBadgeBase,
              booking.paymentStatus === "paid" ? styles.paidBadge : styles.pendingBadge
            ]}
          >
            <Ionicons
              name={booking.paymentStatus === "paid" ? "checkmark-circle" : "time-outline"}
              size={14}
              color={booking.paymentStatus === "paid" ? "#027A48" : "#B54708"}
            />
            <Text
              style={[
                styles.statusBadgeTextBase,
                booking.paymentStatus === "paid" ? styles.paidBadgeText : styles.pendingBadgeText
              ]}
            >
              {booking.paymentStatus === "paid"
                ? "PAID"
                : booking.paymentStatus === "partially_paid"
                  ? "PARTIALLY PAID"
                  : booking.paymentStatus === "refund_pending"
                    ? "REFUND PENDING"
                    : "PENDING"}
            </Text>
          </View>
        </View>

        <View style={{ marginTop: 10, gap: 4 }}>
          <Text style={styles.paymentOptionDesc}>Estimated fare at booking: ₹{Number(booking.estimatedFare || 0).toFixed(2)}</Text>
          {finalSnapshot ? (
            <>
              <Text style={styles.paymentOptionDesc}>
                Trip distance: {Number(finalSnapshot.actualDistanceKm ?? finalSnapshot.estimatedDistanceKm ?? 0).toFixed(2)} km actual · {Number(finalSnapshot.estimatedDistanceKm || 0).toFixed(2)} km estimated
              </Text>
              <Text style={styles.paymentOptionDesc}>Base fare after trip distance: ₹{Number(finalSnapshot.baseFare || 0).toFixed(2)}</Text>
              <Text style={styles.paymentOptionDesc}>Approved waiting: {finalSnapshot.waitingMinutes} min · ₹{Number(finalSnapshot.waitingCharge || 0).toFixed(2)}</Text>
              <Text style={styles.paymentOptionDesc}>Approved extra distance: {finalSnapshot.extraDistanceKm} km · ₹{Number(finalSnapshot.extraDistanceCharge || 0).toFixed(2)}</Text>
              <Text style={[styles.paymentOptionDesc, { fontWeight: "700", color: colors.text }]}>Final fare: ₹{Number(finalSnapshot.finalFare).toFixed(2)}</Text>
            </>
          ) : null}
          <Text style={styles.paymentOptionDesc}>
            Settlement: {(booking.settlementStatus || "pending").replace(/_/g, " ")}
            {paymentStatus?.amountPaid != null ? ` · Verified paid: ₹${Number(paymentStatus.amountPaid).toFixed(2)}` : ""}
          </Text>
        </View>

        {booking.settlementStatus === "awaiting_customer_approval" ? (
          <View style={{ marginTop: 12, gap: 8 }}>
            <Text style={styles.paymentOptionTitle}>Review delivery adjustments</Text>
            {requestedAdjustments.waitingMinutes > 0 ? (
              <Pressable
                onPress={() => setApproveWaiting((current) => !current)}
                style={styles.paymentOptionCard}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: approveWaiting }}
              >
                <Text style={styles.paymentOptionDesc}>
                  {approveWaiting ? "☑" : "☐"} Approve {requestedAdjustments.waitingMinutes} minutes waiting
                  ({requestedAdjustments.waitingReason === "customer_requested" ? "customer-requested wait" : "customer unavailable"}) · ₹{waitingAdjustment.toFixed(2)}
                </Text>
              </Pressable>
            ) : null}
            {requestedAdjustments.extraDistanceKm > 0 ? (
              <Pressable
                onPress={() => setApproveExtraDistance((current) => !current)}
                style={styles.paymentOptionCard}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: approveExtraDistance }}
              >
                <Text style={styles.paymentOptionDesc}>
                  {approveExtraDistance ? "☑" : "☐"} Approve {requestedAdjustments.extraDistanceKm} extra km · ₹{distanceAdjustment.toFixed(2)}
                  {requestedAdjustments.extraDistanceReason ? `\nReason: ${requestedAdjustments.extraDistanceReason}` : ""}
                </Text>
              </Pressable>
            ) : null}
            <Text style={styles.paymentOptionDesc}>
              Traffic, driver delays, and vehicle breakdowns are not billable waiting reasons. Unselected charges will not be added.
            </Text>
            <Button
              title="Confirm Choices & Calculate Final Fare"
              loading={busy}
              disabled={busy}
              onPress={reviewTripAdjustments}
            />
          </View>
        ) : null}

        {booking.paymentStatus === "paid" && booking.settlementStatus === "settled" ? (
          <View style={styles.paymentCompletedBox}>
            <Ionicons name="checkmark-done-circle" size={18} color="#027A48" />
            <Text style={styles.paymentCompletedText}>
              Payment confirmed via <Text style={{ fontWeight: "700" }}>{booking.paymentMethod === "COD" ? "Cash on Delivery" : "Online Payment (Razorpay)"}</Text>
              {booking.cashCollectedAt ? ` on ${new Date(booking.cashCollectedAt).toLocaleString()}` : ""}.
            </Text>
          </View>
        ) : booking.settlementStatus === "pending_refund" ? (
          <View style={[styles.codNoticeBox, { marginTop: 12 }]}>
            <Ionicons name="time-outline" size={16} color={colors.primary} />
            <Text style={styles.codNoticeText}>
              A refund for the fare difference is being processed through Razorpay. No additional payment is due.
            </Text>
          </View>
        ) : booking.paymentMethod === "ONLINE" && booking.settlementStatus === "pending_payment" ? (
          <View style={{ marginTop: 12, gap: 8 }}>
            <Text style={styles.paymentOptionDesc}>
              Verified payments: ₹{Number(paymentStatus?.amountPaid || 0).toFixed(2)} · Outstanding balance: ₹{paymentDue.toFixed(2)}
            </Text>
            {paymentDue > 0 && paymentEnabled ? (
              <Button
                title={`Pay Outstanding Balance · ₹${paymentDue.toFixed(2)}`}
                loading={busy}
                icon={<Ionicons name="card-outline" size={16} color={colors.white} />}
                onPress={() => createPaymentOrder("balance")}
              />
            ) : null}
          </View>
        ) : isCompleted || isTripCompletedPendingCash ? (
          <View style={[styles.codNoticeBox, { marginTop: 12 }]}>
            <Ionicons name="information-circle-outline" size={16} color={colors.primary} />
            <Text style={styles.codNoticeText}>
              {booking.paymentMethod === "COD"
                ? `Trip completed. Please pay ₹${Number(finalSnapshot?.finalFare ?? booking.finalFare ?? booking.estimatedFare).toFixed(2)} in cash to the driver to finalize this booking.`
                : "Waiting for customer approval of delivery adjustments before final settlement."}
            </Text>
          </View>
        ) : (
          <View style={{ marginTop: 10, gap: 10 }}>
            <Text style={styles.paymentSelectLabel}>Payment Method:</Text>

            {/* COD Option */}
            <Pressable
              style={[
                styles.paymentOptionCard,
                styles.paymentOptionCardActive
              ]}
              disabled={switchingPayment}
              onPress={() => handleSwitchPaymentMethod("COD")}
            >
              <View style={styles.paymentRadioRow}>
                <View style={[styles.radioDot, styles.radioDotActive]}>
                  <View style={styles.radioDotInner} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={styles.paymentOptionTitle}>Cash on Delivery (COD)</Text>
                    <View style={styles.badgeCash}>
                      <Text style={styles.badgeCashText}>Cash</Text>
                    </View>
                  </View>
                  <Text style={styles.paymentOptionDesc}>
                    Pay the driver in cash according to the booking payment terms.
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name="cash-multiple"
                  size={24}
                  color={colors.primary}
                />
              </View>
            </Pressable>

            <View style={styles.codNoticeBox}>
              <Ionicons name="information-circle-outline" size={16} color={colors.primary} />
              <Text style={styles.codNoticeText}>
                Pay the driver in cash according to the booking payment terms.
              </Text>
            </View>
          </View>
        )}
      </Card>

      {error ? <Notice message={error} /> : null}
      {cancelSuccess ? <Notice type="success" message={cancelSuccess} /> : null}

      {/* ACTIONS */}
      <View style={styles.actionContainer}>
        {/* VIEW RECEIPT */}
        <Button
          title={t("bookingDetails.viewReceiptBtn")}
          secondary
          icon={<Ionicons name="document-text-outline" size={16} color={themeColors.primary} />}
          onPress={() => navigation.navigate("BookingReceipt", { booking })}
        />

        {/* RATE DRIVER IF COMPLETED AND SETTLED */}
        {canRateBooking && !hasRating ? (
          <Button
            title={isPassenger ? t("bookingDetails.rateRideBtn") : t("bookingDetails.rateDeliveryBtn")}
            icon={<Ionicons name="star" size={16} color={themeColors.white} />}
            onPress={() => navigation.navigate("Rating", { bookingId: booking._id })}
          />
        ) : null}

        {/* CANCEL BOOKING (IF PERMITTED) */}
        {isCancellable ? (
          <View style={styles.cancelSection}>
            {showCancelInput ? (
              <View style={[styles.cancelForm, { backgroundColor: themeColors.surface, borderColor: themeColors.line }]}>
                <Field
                  label={t("booking.optionalReason")}
                  value={reason}
                  onChangeText={setReason}
                  placeholder={t("bookingDetails.cancelReasonPlaceholder")}
                />
                <View style={styles.cancelBtnRow}>
                  <Button
                    title={t("booking.dismiss")}
                    secondary
                    disabled={busy}
                    onPress={() => {
                      if (busy) return;
                      setShowCancelInput(false);
                      setReason("");
                      setError("");
                    }}
                    style={{ flex: 1, minHeight: 40 }}
                  />
                  <Button
                    title={t("booking.confirmCancel")}
                    danger
                    loading={busy}
                    disabled={busy}
                    onPress={cancel}
                    style={{ flex: 1, minHeight: 40 }}
                  />
                </View>
              </View>
            ) : (
              <Pressable
                onPress={() => setShowCancelInput(true)}
                style={[styles.cancelTrigger, { backgroundColor: themeColors.dangerBg || "#FEF2F2", borderColor: themeColors.danger }]}
              >
                <Text style={[styles.cancelTriggerText, { color: themeColors.danger }]}>{t("bookingDetails.cancelThisBooking")}</Text>
              </Pressable>
            )}
          </View>
        ) : null}
      </View>

      <RazorpayCheckoutModal
        visible={checkoutModalVisible}
        order={activeCheckoutOrder}
        onSuccess={handlePaymentSuccess}
        onError={handlePaymentError}
        onDismiss={handlePaymentDismiss}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerCard: {
    padding: 16,
    gap: 10
  },
  headerBlock: {
    gap: 10,
    minWidth: 0,
    maxWidth: "100%"
  },
  bookingIdSection: {
    alignItems: "flex-start",
    minWidth: 0,
    maxWidth: "100%"
  },
  bookingIdRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    minWidth: 0,
    maxWidth: "100%"
  },
  badgesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
    maxWidth: "100%"
  },
  modeBadge: {
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    flexShrink: 0
  },
  modeBadgeText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase"
  },
  statusBadgeWrap: {
    flexShrink: 1,
    maxWidth: "100%"
  },
  bookingId: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
    flexShrink: 1
  },
  bookingDate: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2
  },
  divider: {
    height: 1,
    backgroundColor: colors.lineLight
  },
  fareRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
    minWidth: 0
  },
  fareLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "500"
  },
  fareValue: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "800",
    textAlign: "right"
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
    marginBottom: 4
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700"
  },
  otpCard: {
    padding: 16,
    gap: 12,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary
  },
  otpHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0
  },
  otpIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center"
  },
  otpTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800"
  },
  otpSubtitle: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17
  },
  otpDigitsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 6,
    flexWrap: "wrap"
  },
  otpDigitBox: {
    flex: 1,
    minWidth: 40,
    height: 46,
    borderRadius: 10,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center"
  },
  otpDigitText: {
    color: colors.primary,
    fontSize: 20,
    fontWeight: "800"
  },
  otpExpiryText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "right"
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
  routeLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "500"
  },
  routeText: {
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
  driverInfoBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: 12,
    gap: 12
  },
  driverAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center"
  },
  driverName: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  driverPhone: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 1
  },
  unassignedBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: 12,
    gap: 10
  },
  unassignedText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17
  },
  vehicleInfoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
    minWidth: 0,
    paddingVertical: 3
  },
  infoValueGroup: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    flexShrink: 1,
    minWidth: 0,
    gap: 6
  },
  infoLabel: {
    color: colors.textMuted,
    fontSize: 13,
    flexShrink: 0
  },
  infoValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
    textTransform: "capitalize",
    flexShrink: 1,
    textAlign: "right"
  },
  cargoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    minWidth: 0
  },
  cargoItem: {
    flex: 1,
    minWidth: 120,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 8,
    padding: 10,
    gap: 2
  },
  cargoLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "500"
  },
  cargoVal: {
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
  noteVal: {
    color: colors.textLight,
    fontSize: 12,
    fontStyle: "italic"
  },
  actionContainer: {
    gap: 10,
    marginTop: 4
  },
  cancelSection: {
    marginTop: 4
  },
  cancelForm: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    padding: 14,
    gap: 10
  },
  cancelBtnRow: {
    flexDirection: "row",
    gap: 10
  },
  cancelTrigger: {
    alignItems: "center",
    paddingVertical: 10
  },
  cancelTriggerText: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: "700"
  },
  billingSummaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: 12,
    marginTop: 8
  },
  billingAmountLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "500"
  },
  billingAmountValue: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
    marginTop: 2
  },
  statusBadgeBase: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6
  },
  statusBadgeTextBase: {
    fontSize: 12,
    fontWeight: "700"
  },
  paidBadge: {
    backgroundColor: colors.badgePaidBg || "#D1FADF"
  },
  paidBadgeText: {
    color: colors.badgePaidText || "#027A48"
  },
  pendingBadge: {
    backgroundColor: colors.badgePendingBg || "#FEF0C7"
  },
  pendingBadgeText: {
    color: colors.badgePendingText || "#B54708"
  },
  paymentCompletedBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.badgePaidBg || "#D1FADF",
    borderRadius: 8,
    padding: 12,
    marginTop: 10
  },
  paymentCompletedText: {
    flex: 1,
    color: colors.badgePaidText || "#027A48",
    fontSize: 12,
    lineHeight: 16
  },
  paymentSelectLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 2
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
  badgeCash: {
    backgroundColor: colors.badgePaidBg || "#D1FADF",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4
  },
  badgeCashText: {
    color: colors.badgePaidText || "#027A48",
    fontSize: 10,
    fontWeight: "700"
  },
  badgeDigital: {
    backgroundColor: colors.badgePendingBg || "#E0F2FE",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4
  },
  badgeDigitalText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: "700"
  },
  codNoticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.surfaceAlt
  },
  codNoticeText: {
    flex: 1,
    color: colors.textLight,
    fontSize: 12,
    lineHeight: 16
  }
});
