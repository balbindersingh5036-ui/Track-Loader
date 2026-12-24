import React, { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Field, Heading, Notice, Screen } from "../../components/Phase12UI";
import { colors } from "../../theme/theme";
import { useLanguage } from "../../store/LanguageContext";
import { useAppTheme } from "../../store/ThemeContext";

export default function FeedbackScreen({ navigation, route }) {
  const { t } = useLanguage();
  const { colors: themeColors } = useAppTheme();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const submit = () => {
    if (!message.trim()) {
      setError(t("feedback.errorEmpty"));
      return;
    }
    setError("");
    if (route.params?.onSubmit) {
      route.params.onSubmit({ message: message.trim() });
    }
    setSubmitted(true);
    setTimeout(() => {
      navigation.goBack();
    }, 1200);
  };

  return (
    <Screen>
      <Heading
        title={t("feedback.title")}
        subtitle={t("feedback.subtitle")}
      />

      <Card style={styles.card}>
        <View style={[styles.iconWrap, { backgroundColor: themeColors.surfaceAlt }]}>
          <Ionicons name="bulb-outline" size={32} color={themeColors.primary} />
        </View>

        <Field
          label={t("feedback.label")}
          value={message}
          onChangeText={setMessage}
          multiline
          placeholder={t("feedback.placeholder")}
        />

        {error ? <Notice message={error} /> : null}
        {submitted ? <Notice message={t("feedback.successNotice")} tone="success" /> : null}

        <Button
          title={t("feedback.submitFeedback")}
          disabled={submitted}
          onPress={submit}
          style={{ marginTop: 8 }}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 20,
    gap: 14
  },
  iconWrap: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 4
  }
});
