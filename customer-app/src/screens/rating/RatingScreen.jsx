import React, { useState } from "react";
import { Pressable, Text, View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import ratingService from "../../services/ratingService";
import { getErrorMessage } from "../../utils/errorMessage";
import { Button, Card, Field, Heading, Notice, Screen } from "../../components/Phase12UI";
import { colors } from "../../theme/theme";
import { useLanguage } from "../../store/LanguageContext";
import { useAppTheme } from "../../store/ThemeContext";

export default function RatingScreen({ navigation, route }) {
  const { t } = useLanguage();
  const { colors: themeColors } = useAppTheme();
  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (rating < 1 || busy) {
      if (rating < 1) setError(t("rating.starError"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await ratingService.createRating({
        bookingId: route.params?.bookingId,
        rating,
        feedback: feedback.trim()
      });
      navigation.goBack();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const starLabels = [
    t("rating.poor"),
    t("rating.fair"),
    t("rating.good"),
    t("rating.veryGood"),
    t("rating.excellent")
  ];

  return (
    <Screen>
      <Heading
        title={t("rating.title")}
        subtitle={t("rating.subtitle")}
      />

      <Card style={styles.ratingCard}>
        <Text style={[styles.cardHeaderTitle, { color: themeColors.text }]}>{t("rating.overallSatisfaction")}</Text>

        <View style={styles.starRow}>
          {[1, 2, 3, 4, 5].map((value) => {
            const isFilled = rating >= value;
            return (
              <Pressable
                key={value}
                onPress={() => {
                  setRating(value);
                  setError("");
                }}
                style={styles.starBtn}
                hitSlop={6}
              >
                <Ionicons
                  name={isFilled ? "star" : "star-outline"}
                  size={36}
                  color={isFilled ? "#F59E0B" : themeColors.textLight}
                />
              </Pressable>
            );
          })}
        </View>

        {rating > 0 ? (
          <Text style={styles.ratingVerdictText}>{starLabels[rating - 1]}</Text>
        ) : null}

        <Field
          label={t("rating.feedbackLabel")}
          value={feedback}
          onChangeText={setFeedback}
          multiline
          placeholder={t("rating.feedbackPlaceholder")}
          icon={<Ionicons name="chatbox-ellipses-outline" size={18} color={themeColors.textMuted} />}
        />

        <Notice message={error} />

        <Button
          title={t("rating.submitRating")}
          loading={busy}
          disabled={rating < 1}
          onPress={submit}
          style={{ marginTop: 8 }}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ratingCard: {
    padding: 20,
    gap: 14,
    alignItems: "stretch"
  },
  cardHeaderTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center"
  },
  starRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10
  },
  starBtn: {
    padding: 4
  },
  ratingVerdictText: {
    color: "#D97706",
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
    marginTop: -4,
    marginBottom: 4
  }
});
