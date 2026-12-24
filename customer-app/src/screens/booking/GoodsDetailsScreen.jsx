import React, { useState } from "react";
import { Pressable, Text, View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Field, Heading, Notice, Screen } from "../../components/Phase12UI";
import { colors } from "../../theme/theme";
import DatePickerModal, { getLocalDateString } from "../../components/DatePickerModal";
import TimePickerModal, { formatTime12h } from "../../components/TimePickerModal";
import { isPassengerCategory } from "../../utils/vehicleDisplay";
import { useLanguage } from "../../store/LanguageContext";
import { useAppTheme } from "../../store/ThemeContext";

export default function GoodsDetailsScreen({ route, navigation }) {
  const { t } = useLanguage();
  const { colors: themeColors } = useAppTheme();
  const bookingMode = route.params?.bookingMode || "instant";
  const isPassengerRide = isPassengerCategory(route.params?.serviceCategory);

  const getTodayDateString = () => getLocalDateString();

  const getCurrentTimeString = () => {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  };

  const [passengerCount, setPassengerCount] = useState(
    route.params?.passengerCount !== undefined ? String(route.params.passengerCount) : "1"
  );
  const [goods, setGoods] = useState(route.params?.goods || "");
  const [weightValue, setWeightValue] = useState(
    route.params?.weight?.value !== undefined ? String(route.params.weight.value) : ""
  );
  const [weightUnit, setWeightUnit] = useState(route.params?.weight?.unit || "kg");
  const [preferredPickupDate, setPreferredPickupDate] = useState(
    route.params?.preferredPickupDate || (bookingMode === "instant" ? getTodayDateString() : "")
  );
  const [preferredPickupTime, setPreferredPickupTime] = useState(
    route.params?.preferredPickupTime || (bookingMode === "instant" ? getCurrentTimeString() : "")
  );
  const [customerNote, setCustomerNote] = useState(route.params?.customerNote || "");
  const [quantity, setQuantity] = useState(
    route.params?.quantity !== undefined ? String(route.params.quantity) : "1"
  );
  const [loadingRequired, setLoadingRequired] = useState(
    route.params?.loadingRequired === true
  );
  const [unloadingRequired, setUnloadingRequired] = useState(
    route.params?.unloadingRequired === true
  );
  const [loadingInstructions, setLoadingInstructions] = useState(
    route.params?.loadingInstructions || ""
  );
  const [unloadingInstructions, setUnloadingInstructions] = useState(
    route.params?.unloadingInstructions || ""
  );
  const [error, setError] = useState("");

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);

  const handleSelectDate = (dateStr) => {
    setPreferredPickupDate(dateStr);
    setError("");

    // If selected date is today, ensure currently selected time is not in the past
    if (dateStr === getTodayDateString()) {
      const now = new Date();
      const curH = now.getHours();
      const curM = now.getMinutes();

      if (preferredPickupTime) {
        const [h, m] = preferredPickupTime.split(":").map(Number);
        if (h < curH || (h === curH && m <= curM)) {
          const nextH = Math.min(23, curH + 1);
          setPreferredPickupTime(`${String(nextH).padStart(2, "0")}:00`);
        }
      } else {
        const nextH = Math.min(23, curH + 1);
        setPreferredPickupTime(`${String(nextH).padStart(2, "0")}:00`);
      }
    }
  };

  const handleSelectTime = (timeStr) => {
    setPreferredPickupTime(timeStr);
    setError("");
    if (!preferredPickupDate) {
      setPreferredPickupDate(getTodayDateString());
    }
  };

  const parseAndNormalizeTime = (timeStr) => {
    if (!timeStr || typeof timeStr !== "string") return null;
    const clean = timeStr.trim();
    // 24-hour format: HH:mm or H:mm
    const match24 = clean.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (match24) {
      const hh = match24[1].padStart(2, "0");
      const mm = match24[2];
      return `${hh}:${mm}`;
    }
    // 12-hour format: h:mm AM/PM or hh:mm AM/PM or h AM/PM
    const match12 = clean.match(/^(0?[1-9]|1[0-2])(?::([0-5]\d))?\s*([aApP][mM])$/i);
    if (match12) {
      let hours = parseInt(match12[1], 10);
      const minutes = match12[2] ? match12[2] : "00";
      const meridian = match12[3].toUpperCase();
      if (meridian === "PM" && hours < 12) hours += 12;
      if (meridian === "AM" && hours === 12) hours = 0;
      return `${String(hours).padStart(2, "0")}:${minutes}`;
    }
    return null;
  };

  const continueToVehicle = () => {
    setError("");

    if (isPassengerRide) {
      const passengers = Number(passengerCount);
      if (!passengerCount.trim() || !Number.isFinite(passengers) || passengers < 1) {
        return setError("Please enter a valid number of passengers (at least 1).");
      }
      const isInstant = bookingMode === "instant";
      const pickupDateToUse = isInstant ? getTodayDateString() : preferredPickupDate.trim();
      let pickupTimeToUse = isInstant ? getCurrentTimeString() : preferredPickupTime.trim();

      if (!isInstant) {
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(pickupDateToUse) ||
          Number.isNaN(Date.parse(pickupDateToUse))
        ) {
          return setError("Please enter the pickup date in YYYY-MM-DD format (e.g. 2026-10-15).");
        }

        const normalizedTime = parseAndNormalizeTime(pickupTimeToUse);
        if (!normalizedTime) {
          return setError("Please enter a valid pickup time (e.g. 14:30 or 2:30 PM).");
        }
        pickupTimeToUse = normalizedTime;

        const scheduledDateTime = new Date(`${pickupDateToUse}T${pickupTimeToUse}`);
        if (isNaN(scheduledDateTime.getTime()) || scheduledDateTime.getTime() <= Date.now()) {
          return setError("Scheduled pickup date and time must be set to a future date and time.");
        }
      }

      navigation.navigate("BookingVehicle", {
        ...route.params,
        bookingMode,
        passengerCount: passengers,
        goods: goods.trim() || "Passenger Transportation",
        weight: { value: 0, unit: "kg" },
        quantity: 1,
        loadingRequired: false,
        unloadingRequired: false,
        loadingInstructions: "",
        unloadingInstructions: "",
        preferredPickupDate: pickupDateToUse,
        preferredPickupTime: pickupTimeToUse,
        customerNote: customerNote.trim()
      });
      return;
    }

    const weight = Number(weightValue);
    if (!goods.trim()) {
      return setError("Please describe the goods being transported.");
    }
    if (!weightValue.trim() || !Number.isFinite(weight) || weight < 0) {
      return setError("Please enter a valid numeric weight.");
    }
    if (!["kg", "ton"].includes(weightUnit)) {
      return setError("Please select either kilograms (kg) or tons (ton).");
    }
    if (!quantity.trim() || !Number.isFinite(Number(quantity)) || Number(quantity) < 0) {
      return setError("Please enter a valid quantity.");
    }
    const isInstant = bookingMode === "instant";
    const pickupDateToUse = isInstant ? getTodayDateString() : preferredPickupDate.trim();
    let pickupTimeToUse = isInstant ? getCurrentTimeString() : preferredPickupTime.trim();

    if (!isInstant) {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(pickupDateToUse) ||
        Number.isNaN(Date.parse(pickupDateToUse))
      ) {
        return setError("Please enter the pickup date in YYYY-MM-DD format (e.g. 2026-10-15).");
      }

      const normalizedTime = parseAndNormalizeTime(pickupTimeToUse);
      if (!normalizedTime) {
        return setError("Please enter a valid pickup time (e.g. 14:30 or 2:30 PM).");
      }
      pickupTimeToUse = normalizedTime;

      const scheduledDateTime = new Date(`${pickupDateToUse}T${pickupTimeToUse}`);
      if (isNaN(scheduledDateTime.getTime()) || scheduledDateTime.getTime() <= Date.now()) {
        return setError("Scheduled pickup date and time must be set to a future date and time.");
      }
    }

    navigation.navigate("BookingVehicle", {
      ...route.params,
      bookingMode,
      goods: goods.trim(),
      weight: { value: weight, unit: weightUnit },
      quantity: Number(quantity),
      loadingRequired,
      unloadingRequired,
      loadingInstructions: loadingInstructions.trim(),
      unloadingInstructions: unloadingInstructions.trim(),
      preferredPickupDate: pickupDateToUse,
      preferredPickupTime: pickupTimeToUse,
      customerNote: customerNote.trim()
    });
  };

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
        <Heading
          title={isPassengerRide
            ? (bookingMode === "instant" ? t("goodsDetails.rideInstantTitle") : t("goodsDetails.rideScheduledTitle"))
            : (bookingMode === "instant" ? t("goodsDetails.goodsInstantTitle") : t("goodsDetails.goodsScheduledTitle"))}
          subtitle={isPassengerRide ? t("goodsDetails.rideSubtitle") : t("goodsDetails.goodsSubtitle")}
        />
        <View style={{
          backgroundColor: bookingMode === "instant" ? themeColors.surfaceAlt : (themeColors.primaryDark || "#0071AB"),
          borderWidth: 1,
          borderColor: bookingMode === "instant" ? themeColors.primary : (themeColors.primaryDark || "#0071AB"),
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 8
        }}>
          <Text style={{
            color: bookingMode === "instant" ? themeColors.primary : themeColors.white,
            fontSize: 11,
            fontWeight: "800",
            textTransform: "uppercase"
          }}>
            {bookingMode === "instant" ? t("home.instant") : t("home.scheduled")}
          </Text>
        </View>
      </View>

      {/* STEP INDICATOR */}
      <View style={styles.stepRow}>
        <View style={[styles.stepDot, styles.stepDotDone]}>
          <Ionicons name="checkmark" size={14} color={themeColors.white} />
        </View>
        <Text style={[styles.stepLabelDone, { color: themeColors.text }]}>{t("goodsDetails.stepLocation")}</Text>
        <View style={[styles.stepLine, styles.stepLineDone]} />
        <View style={[styles.stepDot, styles.stepDotActive]}>
          <Text style={styles.stepNumActive}>2</Text>
        </View>
        <Text style={[styles.stepLabelActive, { color: themeColors.primary }]}>{isPassengerRide ? t("goodsDetails.stepRide") : t("goodsDetails.stepGoods")}</Text>
        <View style={[styles.stepLine, { backgroundColor: themeColors.line }]} />
        <View style={[styles.stepDot, { backgroundColor: themeColors.surfaceAlt }]}>
          <Text style={[styles.stepNum, { color: themeColors.textMuted }]}>3</Text>
        </View>
        <Text style={[styles.stepLabel, { color: themeColors.textMuted }]}>{t("goodsDetails.stepVehicle")}</Text>
      </View>

      {isPassengerRide ? (
        <Card>
          <Text style={[styles.cardSectionTitle, { color: themeColors.text }]}>{t("goodsDetails.passengerRideDetails")}</Text>

          <Field
            label={t("goodsDetails.passengerCountLabel")}
            value={passengerCount}
            onChangeText={setPassengerCount}
            keyboardType="number-pad"
            placeholder="e.g. 1, 2, 4"
            icon={<Ionicons name="people-outline" size={18} color={themeColors.textMuted} />}
          />

          <Field
            label={t("goodsDetails.tripNotesLabel")}
            value={goods}
            onChangeText={setGoods}
            placeholder={t("goodsDetails.tripNotesPlaceholder")}
            icon={<Ionicons name="information-circle-outline" size={18} color={themeColors.textMuted} />}
          />
        </Card>
      ) : (
        <>
          <Card>
            <Text style={[styles.cardSectionTitle, { color: themeColors.text }]}>{t("goodsDetails.cargoInfoTitle")}</Text>

            <Field
              label={t("goodsDetails.goodsDescLabel")}
              value={goods}
              onChangeText={setGoods}
              placeholder={t("goodsDetails.goodsDescPlaceholder")}
              icon={<Ionicons name="cube-outline" size={18} color={themeColors.textMuted} />}
            />

            <Field
              label={t("goodsDetails.quantityLabel")}
              value={quantity}
              onChangeText={setQuantity}
              keyboardType="number-pad"
              placeholder="e.g. 12"
              icon={<Ionicons name="layers-outline" size={18} color={themeColors.textMuted} />}
            />

            <View style={styles.weightRow}>
              <Field
                style={{ flex: 1 }}
                label={t("goodsDetails.cargoWeightLabel")}
                value={weightValue}
                onChangeText={setWeightValue}
                keyboardType="decimal-pad"
                placeholder="e.g. 500"
                icon={<Ionicons name="speedometer-outline" size={18} color={themeColors.textMuted} />}
              />

              <View style={styles.unitSelector}>
                <Text style={[styles.unitLabel, { color: themeColors.textMuted }]}>{t("goodsDetails.unitLabel")}</Text>
                <View style={styles.unitPills}>
                  <Pressable
                    style={[styles.unitPill, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.line }, weightUnit === "kg" && styles.unitPillActive]}
                    onPress={() => setWeightUnit("kg")}
                  >
                    <Text style={[styles.unitPillText, { color: themeColors.text }, weightUnit === "kg" && styles.unitPillTextActive]}>
                      KG
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.unitPill, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.line }, weightUnit === "ton" && styles.unitPillActive]}
                    onPress={() => setWeightUnit("ton")}
                  >
                    <Text style={[styles.unitPillText, { color: themeColors.text }, weightUnit === "ton" && styles.unitPillTextActive]}>
                      TON
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </Card>

          <Card>
            <Text style={[styles.cardSectionTitle, { color: themeColors.text }]}>{t("goodsDetails.loadingUnloadingTitle")}</Text>
            <Pressable
              style={styles.requirementRow}
              onPress={() => setLoadingRequired((value) => !value)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: loadingRequired }}
            >
              <Ionicons
                name={loadingRequired ? "checkbox" : "square-outline"}
                size={20}
                color={themeColors.primary}
              />
              <Text style={[styles.requirementLabel, { color: themeColors.text }]}>{t("goodsDetails.loadingRequired")}</Text>
            </Pressable>
            {loadingRequired ? (
              <Field
                label={t("goodsDetails.loadingReqLabel")}
                value={loadingInstructions}
                onChangeText={setLoadingInstructions}
                multiline
                placeholder={t("goodsDetails.loadingReqPlaceholder")}
              />
            ) : null}
            <Pressable
              style={styles.requirementRow}
              onPress={() => setUnloadingRequired((value) => !value)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: unloadingRequired }}
            >
              <Ionicons
                name={unloadingRequired ? "checkbox" : "square-outline"}
                size={20}
                color={themeColors.primary}
              />
              <Text style={[styles.requirementLabel, { color: themeColors.text }]}>{t("goodsDetails.unloadingRequired")}</Text>
            </Pressable>
            {unloadingRequired ? (
              <Field
                label={t("goodsDetails.unloadingReqLabel")}
                value={unloadingInstructions}
                onChangeText={setUnloadingInstructions}
                multiline
                placeholder={t("goodsDetails.unloadingReqPlaceholder")}
              />
            ) : null}
          </Card>
        </>
      )}

      <Card>
        <Text style={[styles.cardSectionTitle, { color: themeColors.text }]}>
          {bookingMode === "instant" ? t("goodsDetails.scheduleImmediateTitle") : t("goodsDetails.scheduleFutureTitle")}
        </Text>

        {bookingMode === "instant" ? (
          <View style={{ backgroundColor: themeColors.surfaceAlt, borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <Text style={{ color: themeColors.primary, fontSize: 13, fontWeight: "600" }}>
              {t("goodsDetails.instantDispatchNote")}
            </Text>
          </View>
        ) : (
          <View style={styles.scheduleRow}>
            {/* Pickup Date Picker Trigger */}
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={[styles.pickerLabel, { color: themeColors.text }]}>{t("goodsDetails.pickupDate")}</Text>
              <Pressable
                onPress={() => setShowDatePicker(true)}
                style={({ pressed }) => [
                  styles.pickerTrigger,
                  { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.line },
                  pressed && styles.pickerTriggerPressed
                ]}
                accessibilityRole="button"
                accessibilityLabel={t("goodsDetails.pickupDate")}
              >
                <Ionicons
                  name="calendar-outline"
                  size={18}
                  color={preferredPickupDate ? themeColors.primary : themeColors.textMuted}
                  style={styles.pickerIcon}
                />
                <Text
                  style={[
                    styles.pickerValueText,
                    { color: themeColors.text },
                    !preferredPickupDate && { color: themeColors.textMuted }
                  ]}
                  numberOfLines={1}
                >
                  {preferredPickupDate || "YYYY-MM-DD"}
                </Text>
                <Ionicons name="chevron-down" size={16} color={themeColors.textMuted} />
              </Pressable>
            </View>

            {/* Pickup Time Picker Trigger */}
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={[styles.pickerLabel, { color: themeColors.text }]}>{t("goodsDetails.pickupTime")}</Text>
              <Pressable
                onPress={() => setShowTimePicker(true)}
                style={({ pressed }) => [
                  styles.pickerTrigger,
                  { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.line },
                  pressed && styles.pickerTriggerPressed
                ]}
                accessibilityRole="button"
                accessibilityLabel={t("goodsDetails.pickupTime")}
              >
                <Ionicons
                  name="time-outline"
                  size={18}
                  color={preferredPickupTime ? themeColors.primary : themeColors.textMuted}
                  style={styles.pickerIcon}
                />
                <Text
                  style={[
                    styles.pickerValueText,
                    { color: themeColors.text },
                    !preferredPickupTime && { color: themeColors.textMuted }
                  ]}
                  numberOfLines={1}
                >
                  {preferredPickupTime ? `${preferredPickupTime} (${formatTime12h(preferredPickupTime)})` : "HH:MM (24h)"}
                </Text>
                <Ionicons name="chevron-down" size={16} color={themeColors.textMuted} />
              </Pressable>
            </View>
          </View>
        )}

        <Field
          label={isPassengerRide ? t("goodsDetails.tripInstructionsLabel") : t("goodsDetails.specialInstructionsLabel")}
          value={customerNote}
          onChangeText={setCustomerNote}
          multiline
          placeholder={isPassengerRide ? t("goodsDetails.tripInstructionsPlaceholder") : t("goodsDetails.specialInstructionsPlaceholder")}
          icon={<Ionicons name={isPassengerRide ? "navigate-outline" : "document-text-outline"} size={18} color={themeColors.textMuted} />}
        />
      </Card>

      <Notice message={error} />

      <Button
        title={t("goodsDetails.continueToVehicle")}
        icon={<Ionicons name="arrow-forward" size={16} color={themeColors.white} />}
        iconPosition="right"
        onPress={continueToVehicle}
        style={{ marginTop: 8 }}
      />

      {/* Interactive Date Picker Modal */}
      <DatePickerModal
        visible={showDatePicker}
        onClose={() => setShowDatePicker(false)}
        selectedDate={preferredPickupDate}
        onSelectDate={handleSelectDate}
      />

      {/* Interactive Time Picker Modal */}
      <TimePickerModal
        visible={showTimePicker}
        onClose={() => setShowTimePicker(false)}
        selectedTime={preferredPickupTime}
        selectedDate={preferredPickupDate}
        onSelectTime={handleSelectTime}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stepRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 4
  },
  stepDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center"
  },
  stepDotDone: {
    backgroundColor: colors.primary
  },
  stepDotActive: {
    backgroundColor: colors.primary
  },
  stepNum: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700"
  },
  stepNumActive: {
    color: colors.white,
    fontSize: 12,
    fontWeight: "700"
  },
  stepLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "600",
    marginLeft: 4
  },
  stepLabelDone: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "600",
    marginLeft: 4
  },
  stepLabelActive: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "700",
    marginLeft: 4
  },
  stepLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.line,
    marginHorizontal: 8
  },
  stepLineDone: {
    backgroundColor: colors.primary
  },
  cardSectionTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 2
  },
  requirementRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 8
  },
  requirementLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600"
  },
  weightRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12
  },
  unitSelector: {
    gap: 6,
    paddingBottom: 2
  },
  unitLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600"
  },
  unitPills: {
    flexDirection: "row",
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.line
  },
  unitPill: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 8
  },
  unitPillActive: {
    backgroundColor: colors.primary
  },
  unitPillText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700"
  },
  unitPillTextActive: {
    color: colors.white
  },
  scheduleRow: {
    flexDirection: "row",
    gap: 12
  },
  pickerLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600"
  },
  pickerTrigger: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 12
  },
  pickerTriggerPressed: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceAlt
  },
  pickerIcon: {
    marginRight: 8
  },
  pickerValueText: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: "600"
  },
  pickerPlaceholderText: {
    color: "#94A3B8",
    fontWeight: "400"
  }
});
