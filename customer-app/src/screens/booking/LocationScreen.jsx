import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { Button, Field, Notice } from "../../components/Phase12UI";
import { colors, shadows } from "../../theme/theme";
import RouteMap from "../../components/RouteMap";
import routeService from "../../services/routeService";
import { isPassengerCategory } from "../../utils/vehicleDisplay";
import { useLanguage } from "../../store/LanguageContext";
import { useAppTheme } from "../../store/ThemeContext";

export default function LocationScreen({ route, navigation }) {
  const { t } = useLanguage();
  const { colors: themeColors } = useAppTheme();
  const bookingMode = route.params?.bookingMode || "instant";
  const returnTo = route.params?.returnTo || null;
  const viewOnly = route.params?.viewOnly === true;
  const isPassengerRide =
    isPassengerCategory(route.params?.serviceCategory) ||
    isPassengerCategory(route.params?.vehicleType);

  const [pickupAddress, setPickupAddress] = useState(route.params?.pickup?.address || "");
  const [pickupCoords, setPickupCoords] = useState({
    latitude: route.params?.pickup?.latitude || 26.8467,
    longitude: route.params?.pickup?.longitude || 80.9462
  });

  const [dropAddress, setDropAddress] = useState(route.params?.drop?.address || "");
  const [dropCoords, setDropCoords] = useState({
    latitude: route.params?.drop?.latitude || 28.6139,
    longitude: route.params?.drop?.longitude || 77.2090
  });

  const [activePinMode, setActivePinMode] = useState(route.params?.selectionMode || "pickup");
  const [routeData, setRouteData] = useState(null);
  const [calculatingRoute, setCalculatingRoute] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [error, setError] = useState("");

  const [pickupSuggestions, setPickupSuggestions] = useState([]);
  const [dropSuggestions, setDropSuggestions] = useState([]);
  const searchTimeoutRef = useRef(null);

  useEffect(() => {
    if (route.params?.selectionMode) {
      setActivePinMode(route.params.selectionMode);
    }
  }, [route.params?.selectionMode]);

  const handleAddressSearch = (text, type) => {
    if (type === "pickup") {
      setPickupAddress(text);
    } else {
      setDropAddress(text);
    }

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    if (!text || text.trim().length < 3) {
      if (type === "pickup") setPickupSuggestions([]);
      else setDropSuggestions([]);
      return;
    }

    searchTimeoutRef.current = setTimeout(async () => {
      const results = await routeService.searchAddress(text);
      if (type === "pickup") {
        setPickupSuggestions(results);
      } else {
        setDropSuggestions(results);
      }
    }, 400);
  };

  const selectSuggestion = (item, type) => {
    setError("");
    if (type === "pickup") {
      setPickupAddress(item.displayName);
      setPickupCoords({ latitude: item.latitude, longitude: item.longitude });
      setPickupSuggestions([]);
    } else {
      setDropAddress(item.displayName);
      setDropCoords({ latitude: item.latitude, longitude: item.longitude });
      setDropSuggestions([]);
    }
  };

  const handleLocationSelect = async (mode, latitude, longitude) => {
    if (viewOnly) return;
    setError("");
    const lat = parseFloat(latitude.toFixed(6));
    const lon = parseFloat(longitude.toFixed(6));

    if (mode === "pickup") {
      setPickupCoords({ latitude: lat, longitude: lon });
      const addr = await routeService.reverseGeocode(lat, lon);
      if (addr) setPickupAddress(addr);
    } else {
      setDropCoords({ latitude: lat, longitude: lon });
      const addr = await routeService.reverseGeocode(lat, lon);
      if (addr) setDropAddress(addr);
    }
  };

  const useCurrentLocation = async () => {
    setGpsLoading(true);
    setError("");

    const applyCoords = async (latitude, longitude) => {
      const lat = parseFloat(latitude.toFixed(6));
      const lon = parseFloat(longitude.toFixed(6));
      if (activePinMode === "drop") {
        setDropCoords({ latitude: lat, longitude: lon });
        const addr = await routeService.reverseGeocode(lat, lon);
        if (addr) setDropAddress(addr);
      } else {
        setPickupCoords({ latitude: lat, longitude: lon });
        const addr = await routeService.reverseGeocode(lat, lon);
        if (addr) setPickupAddress(addr);
      }
    };

    try {
      if (Location && typeof Location.requestForegroundPermissionsAsync === "function") {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") {
          setError("Location permission denied. You can enter or mark points manually on the map.");
          setGpsLoading(false);
          return;
        }

        let loc = await Location.getLastKnownPositionAsync();
        if (!loc) {
          loc = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced
          });
        }

        if (loc?.coords) {
          await applyCoords(loc.coords.latitude, loc.coords.longitude);
          setGpsLoading(false);
          return;
        }
      }

      if (typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            await applyCoords(pos.coords.latitude, pos.coords.longitude);
            setGpsLoading(false);
          },
          () => {
            setError("Location access denied or unavailable. Please mark points on the map.");
            setGpsLoading(false);
          },
          { enableHighAccuracy: true, timeout: 8000 }
        );
      } else {
        setError("Geolocation is not supported on this device. Please select on the map.");
        setGpsLoading(false);
      }
    } catch (_err) {
      setError("Unable to obtain GPS location. Please select points manually on the map.");
      setGpsLoading(false);
    }
  };

  useEffect(() => {
    if (
      pickupCoords.latitude &&
      pickupCoords.longitude &&
      dropCoords.latitude &&
      dropCoords.longitude
    ) {
      let isMounted = true;
      setCalculatingRoute(true);

      routeService
        .calculateDistance(
          { ...pickupCoords, address: pickupAddress },
          { ...dropCoords, address: dropAddress },
          route.params?.vehicleType
        )
        .then((res) => {
          if (isMounted) {
            setRouteData(res);
            setCalculatingRoute(false);
          }
        })
        .catch((err) => {
          if (isMounted) {
            setRouteData(null);
            setCalculatingRoute(false);
            setError(
              err?.response?.data?.message ||
                err?.message ||
                "Failed to calculate road route. Please verify addresses or coordinates."
            );
          }
        });

      return () => {
        isMounted = false;
      };
    }
  }, [pickupCoords, dropCoords]);

  const handleConfirm = () => {
    setError("");
    if (viewOnly) {
      navigation.goBack();
      return;
    }

    const pickupObj = pickupAddress.trim()
      ? {
          address: pickupAddress.trim(),
          latitude: pickupCoords.latitude,
          longitude: pickupCoords.longitude
        }
      : null;

    const dropObj = dropAddress.trim()
      ? {
          address: dropAddress.trim(),
          latitude: dropCoords.latitude,
          longitude: dropCoords.longitude
        }
      : null;

    // Picker mode returning to Home or Vehicle Selection
    if (returnTo) {
      if (activePinMode === "pickup" && !pickupObj) {
        setError("Please enter or mark a pickup location.");
        return;
      }
      if (activePinMode === "drop" && !dropObj) {
        setError("Please enter or mark a drop location.");
        return;
      }

      if (returnTo === "Home") {
        navigation.navigate("MainTabs", {
          screen: "Home",
          params: {
            selectedPickup: pickupObj,
            selectedDrop: dropObj,
            routeData,
            locationUpdatedAt: Date.now()
          }
        });
        return;
      }

      navigation.navigate(returnTo, {
        ...route.params,
        pickup: pickupObj || route.params?.pickup,
        drop: dropObj || route.params?.drop,
        distanceKm: routeData?.distanceKm || route.params?.distanceKm,
        distanceMeters: routeData?.distanceMeters || route.params?.distanceMeters,
        durationSeconds: routeData?.durationSeconds || route.params?.durationSeconds,
        durationFormatted: routeData?.durationFormatted || route.params?.durationFormatted,
        routeGeometry: routeData?.geometry || route.params?.routeGeometry,
        routingProfile: routeData?.routingProfile || route.params?.routingProfile
      });
      return;
    }

    // Standard Booking Flow Mode -> continue to Ride/Goods Details
    if (!pickupObj) {
      setError(t("location.errPickup"));
      return;
    }
    if (!dropObj) {
      setError(t("location.errDrop"));
      return;
    }
    if (calculatingRoute) {
      setError(t("location.errCalculating"));
      return;
    }
    if (!routeData?.distanceKm || routeData.distanceKm <= 0) {
      setError(t("location.errRoute"));
      return;
    }

    navigation.navigate("BookingGoods", {
      ...route.params,
      bookingMode,
      pickup: pickupObj,
      drop: dropObj,
      distanceKm: routeData.distanceKm,
      distanceMeters: routeData.distanceMeters,
      durationSeconds: routeData.durationSeconds,
      durationFormatted: routeData.durationFormatted,
      routeGeometry: routeData.geometry,
      routingProfile: routeData.routingProfile,
      vehicleType: route.params?.vehicleType,
      vehicleId: route.params?.vehicleId
    });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={["bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* INTERACTIVE FULL-WIDTH MAP (ONLY ON LOCATION SCREEN) */}
        <View style={[styles.mapContainer, { backgroundColor: themeColors.surfaceAlt, borderBottomColor: themeColors.line }]}>
          <RouteMap
            pickup={pickupCoords}
            drop={dropCoords}
            routeCoordinates={routeData?.coordinates || []}
            activeSelectionMode={activePinMode}
            onLocationSelect={handleLocationSelect}
            distanceKm={routeData?.distanceKm}
            durationFormatted={routeData?.durationFormatted}
            height={300}
          />

          {/* Floating Map Mode & GPS Controls */}
          {!viewOnly ? (
            <View style={[styles.floatingControls, { backgroundColor: themeColors.surface, borderTopColor: themeColors.lineLight }]}>
              <View style={[styles.modeToggleGroup, { backgroundColor: themeColors.surfaceAlt }, shadows.soft]}>
                <TouchableOpacity
                  style={[styles.modeTab, activePinMode === "pickup" && styles.modeTabActivePickup]}
                  onPress={() => setActivePinMode("pickup")}
                >
                  <Ionicons
                    name="radio-button-on"
                    size={14}
                    color={activePinMode === "pickup" ? themeColors.white : themeColors.primary}
                  />
                  <Text style={[styles.modeTabText, { color: themeColors.textMuted }, activePinMode === "pickup" && styles.modeTabTextActive]}>
                    {t("location.setPickup")}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modeTab, activePinMode === "drop" && styles.modeTabActiveDrop]}
                  onPress={() => setActivePinMode("drop")}
                >
                  <Ionicons
                    name="location"
                    size={14}
                    color={activePinMode === "drop" ? themeColors.white : themeColors.danger}
                  />
                  <Text style={[styles.modeTabText, { color: themeColors.textMuted }, activePinMode === "drop" && styles.modeTabTextActive]}>
                    {t("location.setDrop")}
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.gpsButton, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.line }, shadows.soft]}
                onPress={useCurrentLocation}
                disabled={gpsLoading}
              >
                {gpsLoading ? (
                  <ActivityIndicator size="small" color={themeColors.primary} />
                ) : (
                  <Ionicons name="navigate" size={16} color={themeColors.primary} />
                )}
                <Text style={[styles.gpsButtonText, { color: themeColors.primary }]}>
                  {gpsLoading ? t("location.locating") : t("location.current")}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {/* BOTTOM SHEET / ADDRESS SEARCH & CONFIRMATION */}
        <ScrollView
          style={styles.sheetScroll}
          contentContainerStyle={styles.sheetContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {routeData ? (
            <View style={[styles.routeStatsBox, { backgroundColor: themeColors.surface, borderColor: themeColors.line }]}>
              <View style={styles.routeStatItem}>
                <Ionicons name="speedometer-outline" size={16} color={themeColors.primary} />
                <Text style={[styles.routeStatText, { color: themeColors.textMuted }]}>
                  {t("location.distance")} <Text style={[styles.boldText, { color: themeColors.text }]}>{routeData.distanceKm} {t("common.km")}</Text>
                </Text>
              </View>
              <View style={[styles.routeStatDivider, { backgroundColor: themeColors.line }]} />
              <View style={styles.routeStatItem}>
                <Ionicons name="time-outline" size={16} color={themeColors.success} />
                <Text style={[styles.routeStatText, { color: themeColors.textMuted }]}>
                  {t("location.estTime")} <Text style={[styles.boldText, { color: themeColors.text }]}>{routeData.durationFormatted}</Text>
                </Text>
              </View>
            </View>
          ) : null}

          <View style={[styles.addressCard, { backgroundColor: themeColors.surface, borderColor: themeColors.line }, shadows.soft]}>
            <View style={styles.inputGroup}>
              <View style={styles.fieldHeader}>
                <View style={styles.iconCirclePickup}>
                  <Ionicons name="radio-button-on" size={14} color={themeColors.primary} />
                </View>
                <Text style={[styles.fieldLabel, { color: themeColors.text }]}>{t("location.pickupLocation")}</Text>
                <Text style={[styles.coordsHint, { color: themeColors.textMuted }]}>
                  {pickupCoords.latitude.toFixed(4)}, {pickupCoords.longitude.toFixed(4)}
                </Text>
              </View>
              <Field
                value={pickupAddress}
                editable={!viewOnly}
                onFocus={() => setActivePinMode("pickup")}
                onChangeText={(txt) => handleAddressSearch(txt, "pickup")}
                placeholder={t("location.searchPickup")}
              />
              {pickupSuggestions.length > 0 ? (
                <View style={[styles.suggestionsList, { backgroundColor: themeColors.surface, borderColor: themeColors.line }]}>
                  {pickupSuggestions.map((item, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={[styles.suggestionItem, { borderBottomColor: themeColors.lineLight }]}
                      onPress={() => selectSuggestion(item, "pickup")}
                    >
                      <Ionicons name="location-outline" size={15} color={themeColors.primary} />
                      <Text style={[styles.suggestionText, { color: themeColors.text }]} numberOfLines={2}>
                        {item.displayName}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            </View>

            <View style={styles.inputGroup}>
              <View style={styles.fieldHeader}>
                <View style={styles.iconCircleDrop}>
                  <Ionicons name="location" size={14} color={themeColors.danger} />
                </View>
                <Text style={[styles.fieldLabel, { color: themeColors.text }]}>{t("location.dropLocation")}</Text>
                <Text style={[styles.coordsHint, { color: themeColors.textMuted }]}>
                  {dropCoords.latitude.toFixed(4)}, {dropCoords.longitude.toFixed(4)}
                </Text>
              </View>
              <Field
                value={dropAddress}
                editable={!viewOnly}
                onFocus={() => setActivePinMode("drop")}
                onChangeText={(txt) => handleAddressSearch(txt, "drop")}
                placeholder={t("location.searchDrop")}
              />
              {dropSuggestions.length > 0 ? (
                <View style={[styles.suggestionsList, { backgroundColor: themeColors.surface, borderColor: themeColors.line }]}>
                  {dropSuggestions.map((item, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={[styles.suggestionItem, { borderBottomColor: themeColors.lineLight }]}
                      onPress={() => selectSuggestion(item, "drop")}
                    >
                      <Ionicons name="location-outline" size={15} color={themeColors.danger} />
                      <Text style={[styles.suggestionText, { color: themeColors.text }]} numberOfLines={2}>
                        {item.displayName}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            </View>
          </View>

          <Notice message={error} />

          <View style={styles.actionsRow}>
            {!viewOnly ? (
              <Button
                title={t("common.cancel")}
                secondary
                onPress={() => navigation.goBack()}
                style={{ flex: 0.4 }}
              />
            ) : null}
            <Button
              title={
                viewOnly
                  ? t("location.closeMap")
                  : calculatingRoute
                    ? t("location.calculating")
                    : returnTo
                      ? t("location.confirmLocation")
                      : isPassengerRide
                        ? t("location.confirmRideDetails")
                        : t("location.confirmContinue")
              }
              icon={<Ionicons name="checkmark-circle-outline" size={18} color={themeColors.white} />}
              disabled={calculatingRoute}
              onPress={handleConfirm}
              style={{ flex: 1 }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background
  },
  mapContainer: {
    position: "relative",
    backgroundColor: colors.surfaceAlt,
    borderBottomWidth: 1,
    borderBottomColor: colors.line
  },
  floatingControls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line
  },
  modeToggleGroup: {
    flexDirection: "row",
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: "hidden"
  },
  modeTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  modeTabActivePickup: {
    backgroundColor: colors.primary
  },
  modeTabActiveDrop: {
    backgroundColor: colors.danger
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text
  },
  modeTabTextActive: {
    color: colors.white
  },
  gpsButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: "#BFDBFE",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10
  },
  gpsButtonText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primary
  },
  sheetScroll: {
    flex: 1
  },
  sheetContent: {
    padding: 16,
    paddingBottom: 28,
    gap: 12
  },
  routeStatsBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.line
  },
  routeStatItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  routeStatDivider: {
    width: 1,
    height: 18,
    backgroundColor: colors.line
  },
  routeStatText: {
    fontSize: 13,
    color: colors.textMuted
  },
  boldText: {
    fontWeight: "800",
    color: colors.text
  },
  addressCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 14
  },
  inputGroup: {
    gap: 6
  },
  fieldHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  iconCirclePickup: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center"
  },
  iconCircleDrop: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.dangerBg,
    alignItems: "center",
    justifyContent: "center"
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text
  },
  coordsHint: {
    marginLeft: "auto",
    fontSize: 11,
    color: colors.textLight,
    fontWeight: "500"
  },
  suggestionsList: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: "hidden"
  },
  suggestionItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.lineLight
  },
  suggestionText: {
    fontSize: 13,
    color: colors.text,
    flex: 1
  },
  actionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4
  }
});
