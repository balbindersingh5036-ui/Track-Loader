import React from "react";
import { Text, View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Heading, Screen } from "../../components/Phase12UI";
import { colors } from "../../theme/theme";
import { useLanguage } from "../../store/LanguageContext";
import { useAppTheme } from "../../store/ThemeContext";

export default function FareScreen({ route, navigation }) {
  const { t } = useLanguage();
  const { colors: themeColors } = useAppTheme();
  const { totalFare, weight, distance, vehicleType } = route.params || {};

  return (
    <Screen>
      <Heading
        title={t("fare.title")}
        subtitle={t("fare.subtitle")}
      />

      <Card style={styles.fareCard}>
        <View style={styles.badgeRow}>
          <View style={[styles.vehiclePill, { backgroundColor: themeColors.surfaceAlt }]}>
            <Text style={[styles.vehiclePillText, { color: themeColors.primary }]}>
              {vehicleType ? vehicleType.replace(/-/g, " ") : t("fare.standardLogistics")}
            </Text>
          </View>
        </View>

        <Text style={[styles.fareTitle, { color: themeColors.textMuted }]}>{t("fare.estimatedTotalFare")}</Text>
        <Text style={[styles.fareAmount, { color: themeColors.text }]}>
          ₹{Number(totalFare || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </Text>

        <View style={[styles.divider, { backgroundColor: themeColors.lineLight }]} />

        <View style={styles.detailRow}>
          <View style={[styles.detailItem, { backgroundColor: themeColors.surfaceAlt }]}>
            <Ionicons name="speedometer-outline" size={16} color={themeColors.primary} />
            <Text style={[styles.detailLabel, { color: themeColors.textMuted }]}>{t("fare.estimatedWeight")}</Text>
            <Text style={[styles.detailValue, { color: themeColors.text }]}>{weight ? `${weight} kg` : "—"}</Text>
          </View>

          <View style={[styles.detailItem, { backgroundColor: themeColors.surfaceAlt }]}>
            <Ionicons name="navigate-outline" size={16} color={themeColors.primary} />
            <Text style={[styles.detailLabel, { color: themeColors.textMuted }]}>{t("fare.estimatedDistance")}</Text>
            <Text style={[styles.detailValue, { color: themeColors.text }]}>{distance ? `${distance} ${t("common.km")}` : t("fare.calculatedOnRoute")}</Text>
          </View>
        </View>

        <View style={[styles.infoBox, { backgroundColor: themeColors.infoBg }]}>
          <Ionicons name="information-circle-outline" size={16} color={themeColors.infoText} />
          <Text style={[styles.infoText, { color: themeColors.infoText }]}>
            {t("fare.infoText")}
          </Text>
        </View>
      </Card>

      <Button
        title={t("fare.returnToBooking")}
        onPress={() => navigation.goBack()}
        style={{ marginTop: 10 }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fareCard: {
    padding: 20,
    gap: 12
  },
  badgeRow: {
    flexDirection: "row"
  },
  vehiclePill: {
    backgroundColor: colors.surfaceAlt,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6
  },
  vehiclePillText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "capitalize"
  },
  fareTitle: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "600"
  },
  fareAmount: {
    color: colors.text,
    fontSize: 34,
    fontWeight: "800",
    letterSpacing: -0.5
  },
  divider: {
    height: 1,
    backgroundColor: colors.lineLight,
    marginVertical: 4
  },
  detailRow: {
    flexDirection: "row",
    gap: 16
  },
  detailItem: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: 12,
    gap: 4
  },
  detailLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "500"
  },
  detailValue: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  infoBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.infoBg,
    borderRadius: 8,
    padding: 10,
    gap: 8
  },
  infoText: {
    flex: 1,
    color: colors.infoText,
    fontSize: 12,
    lineHeight: 16
  }
});
