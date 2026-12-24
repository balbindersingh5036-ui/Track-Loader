import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons, Ionicons } from "@expo/vector-icons";
import bookingService from "../../services/bookingService";
import { Button, Card, Heading, Screen, Status } from "../../components/Phase12UI";
import { colors, shadows } from "../../theme/theme";
import { getCleanVehicleDisplayName, isPassengerCategory } from "../../utils/vehicleDisplay";
import { useLanguage } from "../../store/LanguageContext";
import { useAppTheme } from "../../store/ThemeContext";

export default function BookingReceiptScreen({ route, navigation }) {
  const { t } = useLanguage();
  const { colors: themeColors } = useAppTheme();
  const initialBooking = route.params?.booking || {};
  const bookingId = initialBooking?._id || route.params?.bookingId;
  const [booking, setBooking] = useState(initialBooking);
  const [otpLoading, setOtpLoading] = useState(false);
  const [generatingOtp, setGeneratingOtp] = useState(false);
  const [otpError, setOtpError] = useState("");
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  const isAccepted = booking?.bookingStatus === "accepted";

  useEffect(() => {
    setBooking(route.params?.booking || {});
    setOtpError("");
  }, [route.params?.booking]);

  useEffect(() => {
    if (!bookingId || !isAccepted || initialBooking?.startOtp) return;
    if (typeof bookingService?.getBooking !== "function") return;
    let active = true;
    setOtpLoading(true);
    setOtpError("");
    bookingService
      .getBooking(bookingId)
      .then((fresh) => {
        if (!active) return;
        if (fresh) {
          setBooking(fresh);
          if (!fresh.startOtp) {
            setOtpError(t("receipt.otpNotGenerated"));
          }
        }
      })
      .catch(() => {
        if (active) {
          setOtpError(t("receipt.otpLoadFailed"));
        }
      })
      .finally(() => {
        if (active) setOtpLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bookingId, initialBooking?.startOtp, isAccepted]);

  const expiresAtMs = booking?.startOtpExpiresAt ? new Date(booking.startOtpExpiresAt).getTime() : null;
  const isOtpExpired = Boolean(expiresAtMs && Number.isFinite(expiresAtMs) && expiresAtMs <= nowMs);
  const showStartOtp = Boolean(isAccepted && booking?.startOtp && !isOtpExpired);

  const handleGenerateStartOtp = async () => {
    const targetId = booking?._id || bookingId;
    if (!targetId || generatingOtp) return;
    setGeneratingOtp(true);
    setOtpError("");
    try {
      const result = await bookingService.generateStartOtp(targetId);
      if (result?.booking) {
        setBooking(result.booking);
      } else if (result?.startOtp) {
        setBooking((prev) => ({
          ...prev,
          startOtp: result.startOtp,
          startOtpExpiresAt: result.startOtpExpiresAt
        }));
      }
      setNowMs(Date.now());
    } catch (err) {
      setOtpError(err?.response?.data?.message || t("receipt.otpGenerateFailed"));
    } finally {
      setGeneratingOtp(false);
    }
  };

  useEffect(() => {
    if (!showStartOtp || !expiresAtMs) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => clearInterval(timer);
  }, [showStartOtp, expiresAtMs]);

  const handleCopyOtp = async () => {
    if (!booking?.startOtp) return;
    const code = String(booking.startOtp);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        await Share.share({ message: code });
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore user-cancelled share sheet or unsupported clipboard
    }
  };

  return (
    <Screen>
      <Heading
        title={t("receipt.title")}
        subtitle={t("receipt.subtitle")}
      />

      <Card style={[styles.receiptCard, shadows.card]}>
        {/* INVOICE HEADER */}
        <View style={styles.invoiceHeader}>
          <View style={styles.brandRow}>
            <View style={[styles.logoBadge, { backgroundColor: themeColors.primary }]}>
              <MaterialCommunityIcons name="truck-fast" size={20} color={themeColors.white} />
            </View>
            <View style={{ minWidth: 0, flexShrink: 1 }}>
              <Text style={[styles.brandTitle, { color: themeColors.text }]}>{t("receipt.brandTitle")}</Text>
              <Text style={[styles.invoiceSub, { color: themeColors.textMuted }]}>{t("receipt.receiptLabel")}</Text>
            </View>
          </View>
          <Status
            value={booking.bookingStatus || "pending"}
            assignmentStatus={booking.assignmentStatus}
            assigned={Boolean(booking.driver)}
            style={{ flexShrink: 1, maxWidth: "100%" }}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: themeColors.line }]} />

        {/* BOOKING META */}
        <View style={styles.metaGrid}>
          <View style={styles.metaItem}>
            <Text style={[styles.metaLabel, { color: themeColors.textMuted }]}>{t("receipt.bookingReference")}</Text>
            <Text style={[styles.metaValue, { color: themeColors.text }]}>{booking.bookingId || "—"}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={[styles.metaLabel, { color: themeColors.textMuted }]}>{t("receipt.dateIssued")}</Text>
            <Text style={[styles.metaValue, { color: themeColors.text }]}>
              {booking.createdAt ? new Date(booking.createdAt).toLocaleDateString() : "—"}
            </Text>
          </View>
        </View>

        {/* ROUTE SECTION */}
        <View style={[styles.sectionBox, { backgroundColor: themeColors.surfaceAlt }]}>
          <Text style={[styles.sectionLabel, { color: themeColors.textMuted }]}>{t("receipt.routeSpecs")}</Text>
          <View style={styles.routeItem}>
            <Ionicons name="radio-button-on" size={13} color={themeColors.primary} />
            <Text style={[styles.routeVal, { color: themeColors.text }]} numberOfLines={2}>
              {booking.pickup?.address || t("receipt.pickupMissing")}
            </Text>
          </View>
          <View style={styles.routeItem}>
            <Ionicons name="location" size={13} color={themeColors.danger} />
            <Text style={[styles.routeVal, { color: themeColors.text }]} numberOfLines={2}>
              {booking.drop?.address || t("receipt.dropMissing")}
            </Text>
          </View>
        </View>

        {/* CARGO & VEHICLE SECTION */}
        <View style={[styles.sectionBox, { backgroundColor: themeColors.surfaceAlt }]}>
          <Text style={[styles.sectionLabel, { color: themeColors.textMuted }]}>{t("receipt.transportDetails")}</Text>
          <View style={styles.specRow}>
            <Text style={[styles.specKey, { color: themeColors.textMuted }]}>{t("receipt.vehicle")}</Text>
            <Text style={[styles.specVal, { color: themeColors.text }]}>
              {getCleanVehicleDisplayName(booking, booking.vehicleType)}
            </Text>
          </View>
          <View style={styles.specRow}>
            <Text style={[styles.specKey, { color: themeColors.textMuted }]}>{t("receipt.cargoDesc")}</Text>
            <Text style={[styles.specVal, { color: themeColors.text }]}>{booking.goods || t("receipt.generalCargo")}</Text>
          </View>
          <View style={styles.specRow}>
            <Text style={[styles.specKey, { color: themeColors.textMuted }]}>{t("receipt.totalWeight")}</Text>
            <Text style={[styles.specVal, { color: themeColors.text }]}>
              {booking.weight?.value || 0} {booking.weight?.unit || "kg"}
            </Text>
          </View>
        </View>

        {/* TRIP START OTP (EV PASSENGER & TAXI ONLY, ACCEPTED STATUS) */}
        {showStartOtp ? (
          <View style={[styles.otpSection, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.primary }]}>
            <View style={styles.otpHeaderRow}>
              <View style={styles.otpTitleGroup}>
                <Ionicons name="key-outline" size={16} color={themeColors.primary} />
                <Text style={[styles.otpSectionLabel, { color: themeColors.primary }]}>{t("booking.tripStartOtp")}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("booking.copyOtp")}
                onPress={handleCopyOtp}
                style={[styles.copyOtpBtn, { backgroundColor: themeColors.surface, borderColor: themeColors.line }]}
              >
                <Ionicons name={copied ? "checkmark" : "copy-outline"} size={14} color={themeColors.primary} />
                <Text style={[styles.copyOtpText, { color: themeColors.primary }]}>{copied ? t("common.copied") : t("booking.copyOtp")}</Text>
              </Pressable>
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

            <Text style={[styles.otpMessage, { color: themeColors.text }]}>
              {t("booking.shareOtpMessage")}
            </Text>

            {booking.startOtpExpiresAt ? (
              <Text style={[styles.otpExpiry, { color: themeColors.textMuted }]}>
                {t("receipt.validUntil")} {new Date(booking.startOtpExpiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </Text>
            ) : null}
          </View>
        ) : isAccepted ? (
          <View style={[styles.otpMissingBox, { backgroundColor: themeColors.warningBg, borderColor: themeColors.warningBorder }]}>
            {otpLoading ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <ActivityIndicator size="small" color={themeColors.primary} />
                <Text style={[styles.otpMissingText, { color: themeColors.warningText }]}>{t("receipt.loadingOtp")}</Text>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <Ionicons name="alert-circle-outline" size={16} color={themeColors.warningText || "#B54708"} />
                  <Text style={[styles.otpMissingText, { color: themeColors.warningText }]}>
                    {otpError || (isOtpExpired ? t("receipt.otpExpired") : t("receipt.otpMissing"))}
                  </Text>
                </View>
                <Button
                  title={t("booking.generateStartOtp")}
                  loading={generatingOtp}
                  disabled={generatingOtp}
                  icon={<Ionicons name="refresh-outline" size={16} color={themeColors.white} />}
                  onPress={handleGenerateStartOtp}
                />
              </View>
            )}
          </View>
        ) : null}

        <View style={[styles.divider, { backgroundColor: themeColors.line }]} />

        {/* TRIP START OTP (EV PASSENGER & TAXI ONLY, ACCEPTED STATUS) */}
        {showStartOtp ? (
          <View style={[styles.otpSection, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.primary }]}>
            <View style={styles.otpHeaderRow}>
              <View style={styles.otpTitleGroup}>
                <Ionicons name="key-outline" size={16} color={themeColors.primary} />
                <Text style={[styles.otpSectionLabel, { color: themeColors.primary }]}>{t("booking.tripStartOtp")}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("booking.copyOtp")}
                onPress={handleCopyOtp}
                style={[styles.copyOtpBtn, { backgroundColor: themeColors.surface, borderColor: themeColors.line }]}
              >
                <Ionicons name={copied ? "checkmark" : "copy-outline"} size={14} color={themeColors.primary} />
                <Text style={[styles.copyOtpText, { color: themeColors.primary }]}>{copied ? t("common.copied") : t("booking.copyOtp")}</Text>
              </Pressable>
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

            <Text style={[styles.otpMessage, { color: themeColors.text }]}>
              {t("booking.shareOtpMessage")}
            </Text>

            {booking.startOtpExpiresAt ? (
              <Text style={[styles.otpExpiry, { color: themeColors.textMuted }]}>
                {t("receipt.validUntil")} {new Date(booking.startOtpExpiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </Text>
            ) : null}
          </View>
        ) : isAccepted ? (
          <View style={[styles.otpMissingBox, { backgroundColor: themeColors.warningBg, borderColor: themeColors.warningBorder }]}>
            {otpLoading ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <ActivityIndicator size="small" color={themeColors.primary} />
                <Text style={[styles.otpMissingText, { color: themeColors.warningText }]}>{t("receipt.loadingOtp")}</Text>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <Ionicons name="alert-circle-outline" size={16} color={themeColors.warningText || "#B54708"} />
                  <Text style={[styles.otpMissingText, { color: themeColors.warningText }]}>
                    {otpError || (isOtpExpired ? t("receipt.otpExpired") : t("receipt.otpMissing"))}
                  </Text>
                </View>
                <Button
                  title={t("booking.generateStartOtp")}
                  loading={generatingOtp}
                  disabled={generatingOtp}
                  icon={<Ionicons name="refresh-outline" size={16} color={themeColors.white} />}
                  onPress={handleGenerateStartOtp}
                />
              </View>
            )}
          </View>
        ) : null}

        {/* FARE BREAKDOWN */}
        <View style={[styles.fareBreakdown, { backgroundColor: themeColors.surfaceAlt }]}>
          <View style={styles.fareRow}>
            <Text style={[styles.fareLabel, { color: themeColors.textMuted }]}>{t("receipt.estimatedTotalAmount")}</Text>
            <Text style={[styles.fareTotal, { color: themeColors.text }]}>₹{booking.estimatedFare || 0}</Text>
          </View>
          <View style={styles.fareRow}>
            <Text style={[styles.paymentStatusLabel, { color: themeColors.textMuted }]}>{t("receipt.paymentStatus")}</Text>
            <Text style={[styles.paymentStatusVal, { color: themeColors.primary }]}>
              {(booking.paymentStatus || t("booking.paymentStatuses.pending")).toUpperCase()}
            </Text>
          </View>
        </View>

        <Text style={[styles.disclaimer, { color: themeColors.textMuted }]}>
          {t("receipt.disclaimer")}
        </Text>
      </Card>

      <Button
        title={t("receipt.backToDetails")}
        onPress={() => navigation.goBack()}
        style={{ marginTop: 8 }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  receiptCard: {
    padding: 20,
    gap: 14
  },
  invoiceHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  logoBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center"
  },
  brandTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800"
  },
  invoiceSub: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "500"
  },
  divider: {
    height: 1,
    backgroundColor: colors.line
  },
  metaGrid: {
    flexDirection: "row",
    gap: 16
  },
  metaItem: {
    flex: 1,
    gap: 2
  },
  metaLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "500"
  },
  metaValue: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  sectionBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: 12,
    gap: 6
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.3,
    marginBottom: 2
  },
  routeItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8
  },
  routeVal: {
    flex: 1,
    color: colors.text,
    fontSize: 12,
    fontWeight: "600"
  },
  specRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  specKey: {
    color: colors.textMuted,
    fontSize: 12
  },
  specVal: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "600",
    textTransform: "capitalize"
  },
  otpSection: {
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: 14,
    gap: 10
  },
  otpHeaderRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8
  },
  otpTitleGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  otpSectionLabel: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.6
  },
  copyOtpBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5
  },
  copyOtpText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: "700"
  },
  otpDigitsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 6
  },
  otpDigitBox: {
    flex: 1,
    minWidth: 38,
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
    fontSize: 22,
    fontWeight: "800"
  },
  otpMessage: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17
  },
  otpExpiry: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "600"
  },
  otpMissingBox: {
    backgroundColor: colors.warningBg || "#FEF3C7",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.warningBorder || "#F59E0B",
    padding: 12
  },
  otpMissingText: {
    flex: 1,
    color: colors.warningText || "#92400E",
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17
  },
  fareBreakdown: {
    gap: 6
  },
  fareRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  fareLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  fareTotal: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "800"
  },
  paymentStatusLabel: {
    color: colors.textMuted,
    fontSize: 12
  },
  paymentStatusVal: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "800"
  },
  disclaimer: {
    color: colors.textLight,
    fontSize: 11,
    textAlign: "center",
    lineHeight: 16,
    marginTop: 4
  }
});
