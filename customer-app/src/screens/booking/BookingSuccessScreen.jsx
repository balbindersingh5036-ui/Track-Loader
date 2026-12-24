import React from "react";
import { Text, View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Screen, Status } from "../../components/Phase12UI";
import { colors } from "../../theme/theme";
import { useLanguage } from "../../store/LanguageContext";
import { useAppTheme } from "../../store/ThemeContext";

export default function BookingSuccessScreen({ route, navigation }) {
  const { t } = useLanguage();
  const { colors: themeColors } = useAppTheme();
  const booking = route.params?.booking;
  const isAlternativeAssigned =
    route.params?.alternativeAssigned ||
    booking?.alternativeVehicleAssigned ||
    false;
  const serverMessage = route.params?.serverMessage;

  if (!booking) {
    return (
      <Screen>
        <Card style={styles.errorCard}>
          <Text style={[styles.errorTitle, { color: themeColors.text }]}>{t("bookingSuccess.unavailableTitle")}</Text>
          <Button
            title={t("bookingSuccess.viewMyBookings")}
            onPress={() => navigation.navigate("MainTabs", { screen: "Bookings" })}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <View style={styles.successHeader}>
        <View style={styles.iconBadge}>
          <Ionicons name="checkmark-circle" size={54} color={themeColors.primary} />
        </View>
        <Text style={[styles.title, { color: themeColors.text }]}>{t("bookingSuccess.title")}</Text>
        <Text style={[styles.subtitle, { color: themeColors.textMuted }]}>
          {t("bookingSuccess.subtitle")}
        </Text>
      </View>

      {isAlternativeAssigned ? (
        <Card style={{ backgroundColor: themeColors.warningBg, borderColor: themeColors.warningBorder, borderWidth: 1, padding: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="information-circle" size={20} color={themeColors.warningText} />
            <Text style={{ color: themeColors.warningText, fontSize: 13, fontWeight: "700", flex: 1 }}>
              {serverMessage || t("bookingSuccess.altNotice")}
            </Text>
          </View>
        </Card>
      ) : null}

      <Card style={styles.detailsCard}>
        <View style={styles.cardHeaderBlock}>
          <View style={styles.bookingIdBlock}>
            <Text style={[styles.bookingIdLabel, { color: themeColors.textMuted }]}>{t("bookingSuccess.bookingIdLabel")}</Text>
            <Text style={[styles.bookingIdValue, { color: themeColors.text }]}>{booking.bookingId}</Text>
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
              style={styles.statusBadgeWrap}
            />
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: themeColors.lineLight }]} />

        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: themeColors.textMuted }]}>{t("bookingSuccess.estimatedTotalFare")}</Text>
          <Text style={[styles.infoFare, { color: themeColors.text }]}>₹{booking.estimatedFare}</Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={[styles.infoLabel, { color: themeColors.textMuted }]}>{t("bookingSuccess.vehicleAssigned")}</Text>
          <Text style={[styles.infoValue, { color: themeColors.text }]}>
            {booking.vehicle?.vehicleModel ||
              booking.vehicleType?.replace(/-/g, " ") ||
              t("bookingSuccess.standardFleet")}
          </Text>
        </View>

        <View style={[styles.routeBox, { backgroundColor: themeColors.surfaceAlt }]}>
          <View style={styles.routeRow}>
            <Ionicons name="radio-button-on" size={13} color={themeColors.primary} />
            <Text style={[styles.routeText, { color: themeColors.textLight }]} numberOfLines={1}>
              {booking.pickup?.address}
            </Text>
          </View>
          <View style={[styles.routeLine, { backgroundColor: themeColors.line }]} />
          <View style={styles.routeRow}>
            <Ionicons name="location" size={13} color={themeColors.danger} />
            <Text style={[styles.routeText, { color: themeColors.textLight }]} numberOfLines={1}>
              {booking.drop?.address}
            </Text>
          </View>
        </View>

        <View style={[styles.paymentBadgeRow, { borderTopColor: themeColors.lineLight }]}>
          <Text style={[styles.paymentLabel, { color: themeColors.textMuted }]}>{t("bookingSuccess.paymentStatus")}</Text>
          <Text style={[styles.paymentVal, { color: themeColors.primary }]}>{booking.paymentStatus || t("booking.paymentStatuses.pending")}</Text>
        </View>
      </Card>

      <View style={styles.actions}>
        <Button
          title={t("bookingSuccess.trackBookingDetails")}
          icon={<Ionicons name="receipt-outline" size={16} color={themeColors.white} />}
          onPress={() =>
            navigation.replace("BookingDetails", { bookingId: booking._id })
          }
        />

        <Button
          title={t("bookingSuccess.backToHome")}
          secondary
          onPress={() => navigation.navigate("MainTabs", { screen: "Home" })}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  successHeader: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 16
  },
  iconBadge: {
    marginBottom: 4
  },
  title: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.4
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 14,
    textAlign: "center",
    maxWidth: 300,
    lineHeight: 20
  },
  detailsCard: {
    padding: 18,
    gap: 12
  },
  cardHeaderBlock: {
    gap: 10,
    minWidth: 0,
    maxWidth: "100%"
  },
  bookingIdBlock: {
    alignItems: "flex-start",
    minWidth: 0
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
  bookingIdLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "500"
  },
  bookingIdValue: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
    marginTop: 2
  },
  divider: {
    height: 1,
    backgroundColor: colors.lineLight
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  infoLabel: {
    color: colors.textMuted,
    fontSize: 13
  },
  infoValue: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
    textTransform: "capitalize"
  },
  infoFare: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800"
  },
  routeBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: 8,
    padding: 10,
    gap: 4
  },
  routeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  routeLine: {
    width: 1,
    height: 10,
    backgroundColor: colors.line,
    marginLeft: 6
  },
  routeText: {
    flex: 1,
    color: colors.textLight,
    fontSize: 12,
    fontWeight: "500"
  },
  paymentBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: colors.lineLight,
    paddingTop: 8
  },
  paymentLabel: {
    color: colors.textMuted,
    fontSize: 12
  },
  paymentVal: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "capitalize"
  },
  actions: {
    gap: 10,
    marginTop: 8
  },
  errorCard: {
    padding: 24,
    gap: 14,
    alignItems: "center"
  },
  errorTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700"
  }
});
