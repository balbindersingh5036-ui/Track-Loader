import React, { useCallback, useEffect, useState } from "react";
import {
  Image,
  Platform,
  Pressable,
  Text,
  View,
  ScrollView,
  RefreshControl,
  StyleSheet
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import bookingService from "../../services/bookingService";
import notificationService from "../../services/notificationService";
import configService from "../../services/configService";
import vehicleService from "../../services/vehicleService";
import { useAuth } from "../../store/AuthContext";
import { subscribeToBookingEvents, subscribeToNotifications } from "../../services/socketService";
import { getErrorMessage } from "../../utils/errorMessage";
import { Loading, Notice, Status } from "../../components/Phase12UI";
import LoadBalbinLogo from "../../components/LoadBalbinLogo";
import BannerCarousel from "../../components/BannerCarousel";
import HorizontalSwipeRow from "../../components/HorizontalSwipeRow";
import EVBadge from "../../components/EVBadge";
import { colors, shadows } from "../../theme/theme";
import { useAppTheme } from "../../store/ThemeContext";
import { useLanguage } from "../../store/LanguageContext";
import {
  SERVICE_CATEGORIES,
  isEVVehicle,
  isPassengerCategory,
  getVehicleCategoryLabel,
  formatVehicleCategory
} from "../../utils/vehicleDisplay";

const RECENT_SEARCHES_KEY = "loadbalbin.customer.recent_searches";

const getVehicleIcon = (type) => {
  switch (type) {
    case "electric-rickshaw":
    case "electric-passenger-three-wheeler":
      return "rickshaw";
    case "sedan":
    case "hatchback":
    case "suv":
    case "other-electric-passenger":
      return "car-outline";
    case "mini-truck":
      return "truck-fast-outline";
    case "pickup":
      return "truck-outline";
    case "small-truck":
    case "medium-truck":
    case "large-truck":
      return "truck-delivery-outline";
    default:
      return "truck-outline";
  }
};

export default function HomeScreen({ navigation, route }) {
  const { user } = useAuth();
  const { colors: themeColors } = useAppTheme();
  const { t } = useLanguage();
  const [config, setConfig] = useState({});
  const [vehicles, setVehicles] = useState([]);
  const [activeBooking, setActiveBooking] = useState(null);
  const [previousBookings, setPreviousBookings] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentSearches, setRecentSearches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  // Main Booking Card State (No map on Home Screen)
  const [bookingMode, setBookingMode] = useState("instant");
  const [selectedServiceCategory, setSelectedServiceCategory] = useState(SERVICE_CATEGORIES.GOODS_TRANSPORT);
  const [pickup, setPickup] = useState(null);
  const [drop, setDrop] = useState(null);
  const [routeSummary, setRouteSummary] = useState(null);

  const loadRecentSearches = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(RECENT_SEARCHES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecentSearches(parsed);
      }
    } catch (_err) {
      // Ignore storage errors
    }
  }, []);

  const saveRecentSearch = useCallback(async (nextPickup, nextDrop, nextRoute) => {
    if (!nextPickup?.address || !nextDrop?.address) return;
    try {
      const entry = {
        id: `${Date.now()}`,
        pickup: nextPickup,
        drop: nextDrop,
        routeData: nextRoute || null,
        savedAt: new Date().toISOString()
      };
      setRecentSearches((prev) => {
        const filtered = prev.filter(
          (item) =>
            item.pickup?.address !== nextPickup.address ||
            item.drop?.address !== nextDrop.address
        );
        const updated = [entry, ...filtered].slice(0, 4);
        AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated)).catch(() => {});
        return updated;
      });
    } catch (_err) {
      // Ignore storage errors
    }
  }, []);

  // Receive confirmed coordinates and addresses from LocationScreen
  useEffect(() => {
    const incomingPickup = route.params?.selectedPickup;
    const incomingDrop = route.params?.selectedDrop;
    const incomingRoute = route.params?.routeData;
    const incomingCat = route.params?.serviceCategory;
    const incomingMode = route.params?.bookingMode;

    if (incomingPickup || incomingDrop) {
      const nextP = incomingPickup || pickup;
      const nextD = incomingDrop || drop;
      if (incomingPickup) setPickup(incomingPickup);
      if (incomingDrop) setDrop(incomingDrop);
      if (incomingRoute) setRouteSummary(incomingRoute);
      if (nextP?.address && nextD?.address) {
        saveRecentSearch(nextP, nextD, incomingRoute);
      }
    }
    if (incomingCat) setSelectedServiceCategory(incomingCat);
    if (incomingMode) setBookingMode(incomingMode);
  }, [route.params?.selectedPickup, route.params?.selectedDrop, route.params?.routeData, route.params?.locationUpdatedAt]);

  const load = useCallback(async () => {
    try {
      setError("");
      const [publicConfig, vehicleList, bookingResult] = await Promise.all([
        configService.getPublicConfig(),
        vehicleService.getVehicles(),
        bookingService.getMyBookings({ limit: 20 })
      ]);
      setConfig(publicConfig || {});
      setVehicles(vehicleList || []);
      const bookingsList = bookingResult?.bookings || [];
      setActiveBooking(
        bookingsList.find((b) =>
          ["pending", "accepted", "in-progress"].includes(b.bookingStatus)
        ) || null
      );
      setPreviousBookings(
        bookingsList.filter((b) =>
          ["completed", "cancelled"].includes(b.bookingStatus)
        ).slice(0, 3)
      );

      try {
        setUnreadCount(await notificationService.getUnreadCount());
      } catch (_err) {
        // Notification unread badge is optional
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    loadRecentSearches();
    const unsubscribeBooking = subscribeToBookingEvents(() => load());
    const unsubscribeNotification = subscribeToNotifications(() => load());
    return () => {
      unsubscribeBooking();
      unsubscribeNotification();
    };
  }, [load, loadRecentSearches]);

  const openLocationPicker = (targetMode) => {
    navigation.navigate("BookingLocation", {
      selectionMode: targetMode,
      returnTo: "Home",
      bookingMode,
      serviceCategory: selectedServiceCategory,
      pickup,
      drop
    });
  };

  const handleSwapLocations = () => {
    if (!pickup && !drop) return;
    const prevPickup = pickup;
    const prevDrop = drop;
    setPickup(prevDrop);
    setDrop(prevPickup);
    setRouteSummary(null);
  };

  const handleProceedBooking = () => {
    if (!pickup?.address || !drop?.address || !routeSummary?.distanceKm) {
      navigation.navigate("BookingLocation", {
        selectionMode: !pickup?.address ? "pickup" : "drop",
        bookingMode,
        serviceCategory: selectedServiceCategory,
        pickup,
        drop
      });
      return;
    }

    navigation.navigate("BookingGoods", {
      bookingMode,
      serviceCategory: selectedServiceCategory,
      pickup,
      drop,
      distanceKm: routeSummary.distanceKm,
      distanceMeters: routeSummary.distanceMeters,
      durationSeconds: routeSummary.durationSeconds,
      durationFormatted: routeSummary.durationFormatted,
      routeGeometry: routeSummary.geometry,
      routingProfile: routeSummary.routingProfile
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <Loading label="Loading LoadBalbin..." />
      </SafeAreaView>
    );
  }

  const isMaintenance = config["system.maintenanceMode"] === true;
  const isBookingDisabled = config["booking.enabled"] !== true;
  const isEvEnabled = (config["service.ev_passenger.enabled"] ?? config["service.ev_goods.enabled"]) === true;
  const isTaxiEnabled = (config["service.taxi.enabled"] ?? config["service.goods_taxi.enabled"]) === true;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={["top"]}>
      {/* HEADER BAR */}
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.line }]}>
        <View style={styles.brandRow}>
          <LoadBalbinLogo width={46} height={44} resizeMode="contain" />
          <View style={styles.brandTextWrap}>
            <View style={styles.brandWordmarkRow}>
              <Text style={[styles.brandLoad, { color: themeColors.primary }]}>Load</Text>
              <Text style={[styles.brandBalbin, { color: themeColors.navy }]}>Balbin</Text>
            </View>
            <Text style={[styles.brandTagline, { color: themeColors.textMuted }]}>{t("home.tagline")}</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            style={styles.iconBtn}
            onPress={() => navigation.navigate("Notifications")}
            hitSlop={8}
            accessibilityLabel="Notifications"
          >
            <Ionicons name="notifications-outline" size={21} color={colors.text} />
            {unreadCount > 0 ? (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadCount}>
                  {unreadCount > 9 ? "9+" : unreadCount}
                </Text>
              </View>
            ) : null}
          </Pressable>

          <Pressable
            style={styles.profileBtn}
            onPress={() => navigation.navigate("Profile")}
            hitSlop={8}
            accessibilityLabel="User Profile"
          >
            <Ionicons name="person-outline" size={19} color={colors.primary} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={[
          styles.scrollView,
          Platform.OS === "web" ? styles.webScrollView : null
        ]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        directionalLockEnabled
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {/* GREETING */}
        <View style={styles.greetingRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.greetingSub, { color: themeColors.textMuted }]}>
              {t("home.greetingPrefix")}{user?.name ? `, ${user.name.split(" ")[0]}` : ""}
            </Text>
            <Text style={[styles.greetingTitle, { color: themeColors.text }]}>
              {t("home.greetingTitle")}
            </Text>
          </View>
        </View>

        {/* SYSTEM STATUS ALERTS */}
        {isMaintenance ? (
          <Notice
            message="System is currently in maintenance mode. Some features may be limited."
            tone="warning"
          />
        ) : null}

        {isBookingDisabled && !isMaintenance ? (
          <Notice
            message="New bookings are currently paused by the administrator."
            tone="info"
          />
        ) : null}

        {error ? <Notice message={error} /> : null}

        {/* MAIN BOOKING CARD (Map opens ONLY when tapping Pickup/Drop) */}
        <View style={[styles.bookingCard, shadows.card]}>
          <View style={styles.modeToggleRow}>
            <Pressable
              style={[styles.modePill, bookingMode === "instant" && styles.modePillActive]}
              onPress={() => setBookingMode("instant")}
            >
              <Ionicons
                name="flash"
                size={14}
                color={bookingMode === "instant" ? colors.white : colors.textMuted}
              />
              <Text style={[styles.modePillText, bookingMode === "instant" && styles.modePillTextActive]}>
                Instant
              </Text>
            </Pressable>
            <Pressable
              style={[styles.modePill, bookingMode === "scheduled" && styles.modePillActive]}
              onPress={() => setBookingMode("scheduled")}
            >
              <Ionicons
                name="calendar-outline"
                size={14}
                color={bookingMode === "scheduled" ? colors.white : colors.textMuted}
              />
              <Text style={[styles.modePillText, bookingMode === "scheduled" && styles.modePillTextActive]}>
                Scheduled
              </Text>
            </Pressable>

            {routeSummary?.distanceKm ? (
              <View style={styles.distanceChip}>
                <Ionicons name="navigate-outline" size={12} color={colors.primary} />
                <Text style={styles.distanceChipText}>{routeSummary.distanceKm} km</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.inputsWrapper}>
            {/* Pickup Location Row */}
            <Pressable
              style={styles.locationInputRow}
              onPress={() => openLocationPicker("pickup")}
            >
              <View style={styles.pickupDotWrap}>
                <View style={styles.pickupDot} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputMicroLabel}>PICKUP LOCATION</Text>
                <Text
                  style={[styles.inputValueText, !pickup?.address && styles.inputPlaceholder]}
                  numberOfLines={1}
                >
                  {pickup?.address || "Tap to mark pickup on map"}
                </Text>
              </View>
              <Ionicons name="locate-outline" size={18} color={colors.primary} />
            </Pressable>

            <View style={styles.inputDividerRow}>
              <View style={styles.inputDividerLine} />
            </View>

            {/* Drop Location Row */}
            <Pressable
              style={styles.locationInputRow}
              onPress={() => openLocationPicker("drop")}
            >
              <View style={styles.dropDotWrap}>
                <Ionicons name="location" size={14} color={colors.danger} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputMicroLabel}>DROP LOCATION</Text>
                <Text
                  style={[styles.inputValueText, !drop?.address && styles.inputPlaceholder]}
                  numberOfLines={1}
                >
                  {drop?.address || "Tap to mark destination on map"}
                </Text>
              </View>
              <Ionicons name="map-outline" size={18} color={colors.skyBlue} />
            </Pressable>

            {/* Swap Pickup/Drop Button */}
            <Pressable
              style={[styles.swapBtn, shadows.soft]}
              onPress={handleSwapLocations}
              hitSlop={8}
              accessibilityLabel="Swap pickup and drop locations"
            >
              <Ionicons name="swap-vertical" size={18} color={colors.primary} />
            </Pressable>
          </View>

          {/* Primary Search / Continue Action */}
          <Pressable
            style={({ pressed }) => [
              styles.searchCta,
              pressed && !isBookingDisabled && styles.searchCtaPressed,
              isBookingDisabled && styles.btnDisabled
            ]}
            disabled={isBookingDisabled}
            onPress={handleProceedBooking}
          >
            <Ionicons name="search-outline" size={18} color={colors.white} />
            <Text style={styles.searchCtaText}>
              {pickup?.address && drop?.address ? "Continue Booking" : "Select Route & Book"}
            </Text>
            <Ionicons name="arrow-forward" size={16} color={colors.white} />
          </Pressable>
        </View>

        {/* SERVICE SELECTION: TWO PRIMARY CARDS */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: themeColors.text }]}>{t("home.chooseService")}</Text>
          <Pressable onPress={() => navigation.navigate("VehicleType")}>
            <Text style={[styles.sectionLink, { color: themeColors.primary }]}>{t("home.allCategories")}</Text>
          </Pressable>
        </View>

        <View style={styles.serviceCardsGrid}>
          {/* 1. Goods Loading & Transport */}
          <Pressable
            style={[
              styles.primaryServiceCard,
              { backgroundColor: themeColors.surface, borderColor: themeColors.line },
              shadows.soft,
              selectedServiceCategory === SERVICE_CATEGORIES.GOODS_TRANSPORT && styles.primaryServiceCardActive
            ]}
            onPress={() => {
              setSelectedServiceCategory(SERVICE_CATEGORIES.GOODS_TRANSPORT);
              navigation.navigate("BookingLocation", {
                bookingMode,
                serviceCategory: SERVICE_CATEGORIES.GOODS_TRANSPORT,
                pickup,
                drop
              });
            }}
            disabled={isBookingDisabled}
          >
            <View style={[styles.serviceIconCircle, { backgroundColor: themeColors.primarySoft }]}>
              <MaterialCommunityIcons name="truck-fast-outline" size={26} color={themeColors.primary} />
            </View>
            <Text style={[styles.serviceCardTitle, { color: themeColors.text }]}>{t("home.goodsTitle")}</Text>
            <Text style={[styles.serviceCardDesc, { color: themeColors.textMuted }]}>
              {t("home.goodsDesc")}
            </Text>
            <View style={styles.serviceCardFooter}>
              <Text style={[styles.serviceCardCta, { color: themeColors.primary }]}>{t("home.bookCargo")}</Text>
              <Ionicons name="chevron-forward" size={14} color={themeColors.primary} />
            </View>
          </Pressable>

          {/* 2. Passenger Ride */}
          <View
            style={[
              styles.primaryServiceCard,
              { backgroundColor: themeColors.surface, borderColor: themeColors.line },
              shadows.soft,
              isPassengerCategory(selectedServiceCategory) && styles.primaryServiceCardActive
            ]}
          >
            <View style={[styles.serviceIconCircle, { backgroundColor: themeColors.infoBg }]}>
              <Ionicons name="car-sport-outline" size={26} color={themeColors.skyBlue} />
            </View>
            <Text style={[styles.serviceCardTitle, { color: themeColors.text }]}>{t("home.passengerTitle")}</Text>
            <Text style={[styles.serviceCardDesc, { color: themeColors.textMuted }]}>
              {t("home.passengerDesc")}
            </Text>
            <View style={styles.passengerOptionsRow}>
              <Pressable
                style={[styles.passengerOptionChip, !isEvEnabled && styles.chipDisabled]}
                disabled={isBookingDisabled || !isEvEnabled}
                onPress={() => {
                  setSelectedServiceCategory(SERVICE_CATEGORIES.EV_PASSENGER);
                  navigation.navigate("BookingLocation", {
                    bookingMode,
                    serviceCategory: SERVICE_CATEGORIES.EV_PASSENGER,
                    pickup,
                    drop
                  });
                }}
              >
                <MaterialCommunityIcons name="lightning-bolt" size={13} color={colors.success} />
                <Text style={styles.passengerOptionText}>EV Passenger</Text>
              </Pressable>

              <Pressable
                style={[styles.passengerOptionChip, !isTaxiEnabled && styles.chipDisabled]}
                disabled={isBookingDisabled || !isTaxiEnabled}
                onPress={() => {
                  setSelectedServiceCategory(SERVICE_CATEGORIES.TAXI);
                  navigation.navigate("BookingLocation", {
                    bookingMode,
                    serviceCategory: SERVICE_CATEGORIES.TAXI,
                    pickup,
                    drop
                  });
                }}
              >
                <Ionicons name="car-outline" size={13} color={colors.primary} />
                <Text style={styles.passengerOptionText}>Taxi</Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* PROMOTIONAL BANNER */}
        <BannerCarousel audience="customer" />

        {/* RECENT SEARCHES */}
        {recentSearches.length > 0 ? (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Recent Searches</Text>
            </View>
            <View style={styles.recentList}>
              {recentSearches.map((item) => (
                <Pressable
                  key={item.id}
                  style={[styles.recentItem, shadows.soft]}
                  onPress={() => {
                    setPickup(item.pickup);
                    setDrop(item.drop);
                    setRouteSummary(item.routeData || null);
                  }}
                >
                  <View style={styles.recentIconBox}>
                    <Ionicons name="time-outline" size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.recentRouteText} numberOfLines={1}>
                      {item.pickup?.address}
                    </Text>
                    <Text style={styles.recentDropText} numberOfLines={1}>
                      → {item.drop?.address}
                    </Text>
                  </View>
                  {item.routeData?.distanceKm ? (
                    <Text style={styles.recentDist}>{item.routeData.distanceKm} km</Text>
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                  )}
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {/* ACTIVE / PREVIOUS BOOKINGS */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {activeBooking ? "Active Booking" : "Recent Bookings"}
          </Text>
          <Pressable onPress={() => navigation.navigate("Bookings")}>
            <Text style={styles.sectionLink}>View all</Text>
          </Pressable>
        </View>

        {activeBooking ? (
          <Pressable
            style={[styles.activeBookingCard, shadows.soft]}
            onPress={() =>
              navigation.navigate("BookingDetails", { bookingId: activeBooking._id })
            }
          >
            <View style={styles.activeBookingTop}>
              <View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={styles.activeBookingId}>{activeBooking.bookingId}</Text>
                  <EVBadge vehicle={activeBooking} size="small" />
                </View>
                <Text style={styles.activeBookingVehicle}>
                  {getVehicleCategoryLabel(activeBooking)} ·{" "}
                  {activeBooking.vehicle?.vehicleModel ||
                    activeBooking.vehicleType?.replaceAll("-", " ")}
                </Text>
              </View>
              <Status
                value={activeBooking.bookingStatus}
                assignmentStatus={activeBooking.assignmentStatus}
                assigned={Boolean(activeBooking.driver)}
              />
            </View>

            <View style={styles.activeBookingRoute}>
              <View style={styles.routeRow}>
                <Ionicons name="radio-button-on" size={14} color={colors.primary} />
                <Text style={styles.routeText} numberOfLines={1}>
                  {activeBooking.pickup?.address || "Pickup Location"}
                </Text>
              </View>
              <View style={styles.routeRow}>
                <Ionicons name="location" size={14} color={colors.danger} />
                <Text style={styles.routeText} numberOfLines={1}>
                  {activeBooking.drop?.address || "Drop Location"}
                </Text>
              </View>
            </View>

            <View style={styles.activeBookingBottom}>
              <Text style={styles.activeBookingFare}>
                Fare: ₹{activeBooking.estimatedFare}
              </Text>
              <View style={styles.viewDetailsRow}>
                <Text style={styles.viewDetailsText}>Track Details</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.primary} />
              </View>
            </View>
          </Pressable>
        ) : previousBookings.length > 0 ? (
          <View style={styles.recentList}>
            {previousBookings.slice(0, 2).map((b) => (
              <Pressable
                key={b._id}
                style={[styles.recentItem, shadows.soft]}
                onPress={() => navigation.navigate("BookingDetails", { bookingId: b._id })}
              >
                <View style={styles.recentIconBox}>
                  <MaterialCommunityIcons
                    name={isPassengerCategory(b) ? "car-outline" : "truck-outline"}
                    size={18}
                    color={colors.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.recentRouteText} numberOfLines={1}>
                    {b.bookingId} · ₹{b.finalFare || b.estimatedFare}
                  </Text>
                  <Text style={styles.recentDropText} numberOfLines={1}>
                    {b.pickup?.address} → {b.drop?.address}
                  </Text>
                </View>
                <Status value={b.bookingStatus} />
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.emptyActiveBooking}>
            <Ionicons name="clipboard-outline" size={22} color={colors.textMuted} />
            <Text style={styles.emptyActiveText}>No recent bookings yet</Text>
          </View>
        )}

        {/* AVAILABLE VEHICLES SECTION */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Available Fleet</Text>
          <Pressable onPress={() => navigation.navigate("VehicleList")}>
            <Text style={styles.sectionLink}>View all ({vehicles.length})</Text>
          </Pressable>
        </View>

        {vehicles.length === 0 ? (
          <View style={styles.emptyVehiclesBox}>
            <MaterialCommunityIcons name="truck-outline" size={32} color={colors.textMuted} />
            <Text style={styles.emptyVehiclesTitle}>No vehicles available</Text>
            <Text style={styles.emptyVehiclesDesc}>
              Check back soon for available transport vehicles.
            </Text>
          </View>
        ) : (
          <HorizontalSwipeRow contentContainerStyle={{ gap: 14, paddingRight: 16 }}>
            {vehicles.slice(0, 5).map((vehicle) => {
              const isEV = isEVVehicle(vehicle);
              const isPass = isPassengerCategory(vehicle);
              return (
                <Pressable
                  key={vehicle._id}
                  style={[styles.fleetCard, shadows.soft]}
                  onPress={() => navigation.navigate("VehicleDetails", { vehicleId: vehicle._id })}
                >
                  <View style={{ position: "relative" }}>
                    {vehicle.vehicleImage ? (
                      <Image source={{ uri: vehicle.vehicleImage }} style={styles.fleetImage} resizeMode="cover" />
                    ) : (
                      <View style={[styles.fleetImage, styles.fleetImagePlaceholder]}>
                        <MaterialCommunityIcons
                          name={isEV ? "lightning-bolt-outline" : getVehicleIcon(vehicle.vehicleType)}
                          size={44}
                          color={isEV ? colors.success : colors.textMuted}
                        />
                      </View>
                    )}
                    {isEV ? (
                      <View style={{ position: "absolute", top: 10, left: 10 }}>
                        <EVBadge vehicle={vehicle} size="small" />
                      </View>
                    ) : null}
                  </View>
                  <View style={{ padding: 14, gap: 6 }}>
                    <Text style={styles.fleetModel} numberOfLines={1}>{vehicle.vehicleModel}</Text>
                    <Text style={styles.fleetCategory}>
                      {getVehicleCategoryLabel(vehicle)} · {formatVehicleCategory(vehicle.vehicleType)}
                    </Text>

                    <View style={styles.fleetMetaRow}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Ionicons
                          name={isPass ? "people-outline" : "cube-outline"}
                          size={14}
                          color={colors.textMuted}
                        />
                        <Text style={styles.fleetMetaText}>
                          {isPass
                            ? `${vehicle.seatingCapacity || 4} Seats${vehicle.isAirConditioned ? " · AC" : ""}`
                            : `${vehicle.loadCapacity?.value || 0} ${vehicle.loadCapacity?.unit || "kg"}`}
                        </Text>
                      </View>
                      <View style={styles.availPill}>
                        <Text style={styles.availPillText}>
                          {vehicle.isAvailable ? "Available" : "Busy"}
                        </Text>
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </HorizontalSwipeRow>
        )}

        {/* SUPPORT / HELP BANNER */}
        <View style={[styles.supportBanner, shadows.soft]}>
          <View style={styles.supportIconBox}>
            <Ionicons name="headset-outline" size={22} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.supportTitle}>Need Help with a Booking?</Text>
            <Text style={styles.supportDesc}>
              Our support team is ready to assist you.
            </Text>
          </View>
          <Pressable
            style={styles.supportBtn}
            onPress={() => navigation.navigate("Support")}
          >
            <Text style={styles.supportBtnText}>Support</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    minHeight: 0,
    backgroundColor: colors.background
  },
  scrollView: {
    flex: 1,
    minHeight: 0
  },
  webScrollView: {
    touchAction: "pan-y",
    overflowY: "auto",
    overflowX: "hidden",
    WebkitOverflowScrolling: "touch"
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  brandTextWrap: {
    justifyContent: "center"
  },
  brandWordmarkRow: {
    flexDirection: "row",
    alignItems: "center"
  },
  brandLoad: {
    fontSize: 19,
    fontWeight: "800",
    color: colors.primary,
    letterSpacing: -0.4
  },
  brandBalbin: {
    fontSize: 19,
    fontWeight: "800",
    color: colors.navy,
    letterSpacing: -0.4
  },
  brandTagline: {
    fontSize: 10,
    fontWeight: "600",
    color: colors.textMuted,
    marginTop: -1
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.line
  },
  profileBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BFDBFE"
  },
  unreadBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    backgroundColor: colors.danger,
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: colors.surface
  },
  unreadCount: {
    color: colors.white,
    fontSize: 10,
    fontWeight: "800"
  },
  scrollContent: {
    flexGrow: 1,
    padding: 16,
    paddingBottom: 32,
    gap: 16
  },
  greetingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  greetingSub: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "600"
  },
  greetingTitle: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.4,
    marginTop: 2
  },
  bookingCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 14
  },
  modeToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  modePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.line
  },
  modePillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary
  },
  modePillText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted
  },
  modePillTextActive: {
    color: colors.white
  },
  distanceChip: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12
  },
  distanceChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primary
  },
  inputsWrapper: {
    backgroundColor: colors.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 4,
    position: "relative"
  },
  locationInputRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 11,
    paddingRight: 44,
    gap: 10
  },
  pickupDotWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center"
  },
  pickupDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.primary
  },
  dropDotWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.dangerBg,
    alignItems: "center",
    justifyContent: "center"
  },
  inputMicroLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.textMuted,
    letterSpacing: 0.5
  },
  inputValueText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.text,
    marginTop: 1
  },
  inputPlaceholder: {
    color: colors.textLight,
    fontWeight: "500"
  },
  inputDividerRow: {
    paddingHorizontal: 12
  },
  inputDividerLine: {
    height: 1,
    backgroundColor: colors.line
  },
  swapBtn: {
    position: "absolute",
    right: 12,
    top: "50%",
    marginTop: -17,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 5
  },
  searchCta: {
    backgroundColor: colors.primary,
    borderRadius: 14,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  searchCtaPressed: {
    backgroundColor: colors.primaryDark
  },
  searchCtaText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: "700"
  },
  btnDisabled: {
    opacity: 0.5
  },
  sectionBlock: {
    gap: 10
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 2
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.2
  },
  sectionLink: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "700"
  },
  serviceCardsGrid: {
    flexDirection: "row",
    gap: 12
  },
  primaryServiceCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 8
  },
  primaryServiceCardActive: {
    borderColor: colors.primary,
    borderWidth: 1.5
  },
  serviceIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center"
  },
  serviceCardTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
    lineHeight: 19
  },
  serviceCardDesc: {
    fontSize: 11,
    color: colors.textMuted,
    lineHeight: 15
  },
  serviceCardFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: "auto",
    paddingTop: 4
  },
  serviceCardCta: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primary
  },
  passengerOptionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: "auto",
    paddingTop: 4
  },
  passengerOptionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5
  },
  passengerOptionText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.text
  },
  chipDisabled: {
    opacity: 0.45
  },
  recentList: {
    gap: 10
  },
  recentItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.line
  },
  recentIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center"
  },
  recentRouteText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text
  },
  recentDropText: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2
  },
  recentDist: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primary
  },
  activeBookingCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    gap: 12
  },
  activeBookingTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start"
  },
  activeBookingId: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800"
  },
  activeBookingVehicle: {
    color: colors.textMuted,
    fontSize: 12,
    textTransform: "capitalize",
    marginTop: 2
  },
  activeBookingRoute: {
    gap: 6,
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.line
  },
  routeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  routeText: {
    color: colors.text,
    fontSize: 13,
    flex: 1
  },
  activeBookingBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  activeBookingFare: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: "800"
  },
  viewDetailsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  viewDetailsText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "700"
  },
  emptyActiveBooking: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: colors.line
  },
  emptyActiveText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "600"
  },
  fleetCard: {
    width: 240,
    backgroundColor: colors.surface,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.line
  },
  fleetImage: {
    width: "100%",
    height: 132
  },
  fleetImagePlaceholder: {
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center"
  },
  fleetModel: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800"
  },
  fleetCategory: {
    color: colors.textMuted,
    fontSize: 12,
    textTransform: "capitalize"
  },
  fleetMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4
  },
  fleetMetaText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "600"
  },
  availPill: {
    backgroundColor: colors.successBg,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: colors.successBorder
  },
  availPillText: {
    color: colors.successText,
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase"
  },
  emptyVehiclesBox: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 24,
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: colors.line
  },
  emptyVehiclesTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700"
  },
  emptyVehiclesDesc: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: "center"
  },
  supportBanner: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: colors.line
  },
  supportIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center"
  },
  supportTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  supportDesc: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2
  },
  supportBtn: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#BFDBFE"
  },
  supportBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "700"
  }
});
