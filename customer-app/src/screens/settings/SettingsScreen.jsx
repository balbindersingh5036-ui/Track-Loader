import React from "react";
import { Text, View, StyleSheet, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../store/AuthContext";
import { useLanguage } from "../../store/LanguageContext";
import { useAppTheme } from "../../store/ThemeContext";
import { Button, Card, Heading, Screen } from "../../components/Phase12UI";
import { colors as defaultColors } from "../../theme/theme";

export default function SettingsScreen({ navigation }) {
  const { signOut } = useAuth();
  const { language, setLanguage, supportedLanguages, t } = useLanguage();
  const { themeMode, setThemeMode, colors } = useAppTheme();

  const themeOptions = [
    { key: "light", label: t("settings.themeLight"), icon: "sunny-outline" },
    { key: "dark", label: t("settings.themeDark"), icon: "moon-outline" },
    { key: "system", label: t("settings.themeSystem"), icon: "phone-portrait-outline" }
  ];

  return (
    <Screen>
      <Heading
        title={t("settings.title")}
        subtitle={t("settings.subtitle")}
      />

      {/* LANGUAGE & APPEARANCE */}
      <View style={styles.section}>
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          {t("settings.appearanceLanguage")}
        </Text>
        <Card style={styles.menuCard}>
          <View style={styles.selectorBlock}>
            <View style={styles.selectorHeader}>
              <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name="language-outline" size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuTitle, { color: colors.text }]}>{t("settings.languageTitle")}</Text>
                <Text style={[styles.menuSub, { color: colors.textMuted }]}>{t("settings.languageSub")}</Text>
              </View>
            </View>
            <View style={styles.optionRow}>
              {supportedLanguages.map((lang) => {
                const active = language === lang.code;
                return (
                  <Pressable
                    key={lang.code}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setLanguage(lang.code)}
                    style={[
                      styles.optionPill,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        borderColor: active ? colors.primary : colors.line
                      }
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionPillText,
                        { color: active ? colors.white : colors.text }
                      ]}
                    >
                      {lang.nativeLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.line }]} />

          <View style={styles.selectorBlock}>
            <View style={styles.selectorHeader}>
              <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name="contrast-outline" size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuTitle, { color: colors.text }]}>{t("settings.themeTitle")}</Text>
                <Text style={[styles.menuSub, { color: colors.textMuted }]}>{t("settings.themeSub")}</Text>
              </View>
            </View>
            <View style={styles.optionRow}>
              {themeOptions.map((opt) => {
                const active = themeMode === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setThemeMode(opt.key)}
                    style={[
                      styles.optionPill,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        borderColor: active ? colors.primary : colors.line
                      }
                    ]}
                  >
                    <Ionicons
                      name={opt.icon}
                      size={14}
                      color={active ? colors.white : colors.textMuted}
                    />
                    <Text
                      style={[
                        styles.optionPillText,
                        { color: active ? colors.white : colors.text }
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Card>
      </View>

      {/* ACCOUNT & PREFERENCES */}
      <View style={styles.section}>
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          {t("settings.accountControls")}
        </Text>
        <Card style={styles.menuCard}>
          <Pressable
            style={styles.menuRow}
            onPress={() => navigation.navigate("EditProfile")}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="person-outline" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuTitle, { color: colors.text }]}>{t("settings.editProfile")}</Text>
              <Text style={[styles.menuSub, { color: colors.textMuted }]}>{t("settings.editProfileSub")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.line }]} />

          <Pressable
            style={styles.menuRow}
            onPress={() => navigation.navigate("Notifications")}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="notifications-outline" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuTitle, { color: colors.text }]}>{t("settings.notificationCenter")}</Text>
              <Text style={[styles.menuSub, { color: colors.textMuted }]}>{t("settings.notificationCenterSub")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </Pressable>
        </Card>
      </View>

      {/* SUPPORT & LEGAL */}
      <View style={styles.section}>
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          {t("settings.supportLegal")}
        </Text>
        <Card style={styles.menuCard}>
          <Pressable
            style={styles.menuRow}
            onPress={() => navigation.navigate("Support")}
          >
            <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="headset-outline" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuTitle, { color: colors.text }]}>{t("settings.supportTitle")}</Text>
              <Text style={[styles.menuSub, { color: colors.textMuted }]}>{t("settings.supportSub")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.line }]} />

          <View style={styles.menuRowStatic}>
            <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuTitle, { color: colors.text }]}>{t("settings.privacyTitle")}</Text>
              <Text style={[styles.menuSub, { color: colors.textMuted }]}>
                {t("settings.privacySub")}
              </Text>
            </View>
          </View>
        </Card>
      </View>

      {/* SIGN OUT */}
      <Button
        title={t("common.signOut")}
        secondary
        icon={<Ionicons name="log-out-outline" size={16} color={colors.primary} />}
        onPress={signOut}
        style={{ marginTop: 8 }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 8
  },
  sectionLabel: {
    color: defaultColors.textMuted,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginLeft: 4
  },
  menuCard: {
    padding: 6,
    gap: 0
  },
  selectorBlock: {
    padding: 12,
    gap: 10
  },
  selectorHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  optionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  optionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1
  },
  optionPillText: {
    fontSize: 13,
    fontWeight: "700"
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    gap: 12
  },
  menuRowStatic: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 12,
    gap: 12
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: defaultColors.primarySoft,
    alignItems: "center",
    justifyContent: "center"
  },
  menuTitle: {
    color: defaultColors.text,
    fontSize: 15,
    fontWeight: "600"
  },
  menuSub: {
    color: defaultColors.textMuted,
    fontSize: 12,
    marginTop: 1
  },
  divider: {
    height: 1,
    backgroundColor: defaultColors.line,
    marginHorizontal: 12
  }
});
