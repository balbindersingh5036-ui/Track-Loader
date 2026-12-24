import React, { useCallback, useState } from "react";
import { Image, Text, View, StyleSheet, Pressable } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import userService from "../../services/userService";
import { useAuth } from "../../store/AuthContext";
import { getErrorMessage } from "../../utils/errorMessage";
import { Button, Card, Heading, Loading, Notice, Screen } from "../../components/Phase12UI";
import { colors, shadows } from "../../theme/theme";
import { useAppTheme } from "../../store/ThemeContext";
import { useLanguage } from "../../store/LanguageContext";
import { getOptimizedImageUrl } from "../../utils/imageOptimizer";

export default function ProfileScreen({ navigation }) {
  const { signOut } = useAuth();
  const { colors } = useAppTheme();
  const { t } = useLanguage();
  const [profile, setProfile] = useState(null);
  const [bookingSummary, setBookingSummary] = useState(null);
  const [summaryError, setSummaryError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [profileResult, summaryResult] = await Promise.allSettled([
        userService.getProfile(),
        userService.getBookingsSummary()
      ]);
      if (profileResult.status === "rejected") throw profileResult.reason;
      setProfile(profileResult.value);
      if (summaryResult.status === "fulfilled") {
        setBookingSummary(summaryResult.value);
        setSummaryError("");
      } else {
        setSummaryError(getErrorMessage(summaryResult.reason));
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (loading) {
    return (
      <Screen>
        <Loading label={t("profile.loadingProfile")} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Heading title={t("profile.title")} subtitle={t("profile.subtitle")} />

      {error ? <Notice message={error} /> : null}

      {/* USER CARD */}
      {profile ? (
        <Card style={styles.userCard}>
          <View style={styles.userRow}>
            {profile.profileImage ? (
              <Image source={{ uri: getOptimizedImageUrl(profile.profileImage, { width: 200, height: 200, crop: "fill" }) }} style={[styles.avatarImg, { backgroundColor: colors.surfaceAlt }]} />
            ) : (
              <View style={[styles.avatarPlaceholder, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="person" size={32} color={colors.primary} />
              </View>
            )}

            <View style={{ flex: 1 }}>
              <Text style={[styles.userName, { color: colors.text }]}>{profile.name}</Text>
              <Text style={[styles.userPhone, { color: colors.textMuted }]}>{profile.phone}</Text>
              <Text style={[styles.userEmail, { color: colors.textLight }]}>{profile.email || t("profile.noEmail")}</Text>
            </View>

            <Pressable
              style={[styles.editIconBtn, { backgroundColor: colors.primarySoft }]}
              onPress={() => navigation.navigate("EditProfile", { profile })}
            >
              <Ionicons name="create-outline" size={18} color={colors.primary} />
            </Pressable>
          </View>
        </Card>
      ) : null}

      {/* BOOKINGS SUMMARY STATS GRID */}
      {bookingSummary ? (
        <Card>
          <Text style={[styles.cardHeaderTitle, { color: colors.text }]}>{t("profile.activitySummary")}</Text>
          <View style={styles.statsGrid}>
            <View style={[styles.statBox, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.statNumber, { color: colors.text }]}>{bookingSummary.totalBookings || 0}</Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>{t("profile.totalTrips")}</Text>
            </View>

            <View style={[styles.statBox, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.statNumber, { color: colors.warningText }]}>
                {bookingSummary.pendingBookings || 0}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>{t("profile.pending")}</Text>
            </View>

            <View style={[styles.statBox, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.statNumber, { color: colors.infoText }]}>
                {bookingSummary.acceptedBookings || 0}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>{t("profile.accepted")}</Text>
            </View>

            <View style={[styles.statBox, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.statNumber, { color: colors.primary }]}>
                {bookingSummary.inProgressBookings || 0}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>{t("profile.ongoing")}</Text>
            </View>

            <View style={[styles.statBox, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.statNumber, { color: colors.successText }]}>
                {bookingSummary.completedBookings || 0}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>{t("profile.completed")}</Text>
            </View>

            <View style={[styles.statBox, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.statNumber, { color: colors.dangerText }]}>
                {bookingSummary.cancelledBookings || 0}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>{t("profile.cancelled")}</Text>
            </View>
          </View>
        </Card>
      ) : summaryError ? (
        <Notice message={summaryError} />
      ) : null}

      {/* ACCOUNT QUICK ACTIONS */}
      <Card style={styles.menuCard}>
        <Pressable
          style={styles.menuRow}
          onPress={() => navigation.navigate("EditProfile", { profile })}
        >
          <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="person-outline" size={18} color={colors.primary} />
          </View>
          <Text style={[styles.menuTitle, { color: colors.text }]}>{t("settings.editProfile")}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>

        <View style={[styles.divider, { backgroundColor: colors.line }]} />

        <Pressable
          style={styles.menuRow}
          onPress={() => navigation.navigate("Support")}
        >
          <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="headset-outline" size={18} color={colors.primary} />
          </View>
          <Text style={[styles.menuTitle, { color: colors.text }]}>{t("settings.supportTitle")}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>

        <View style={[styles.divider, { backgroundColor: colors.line }]} />

        <Pressable
          style={styles.menuRow}
          onPress={() => navigation.navigate("Settings")}
        >
          <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="settings-outline" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.menuTitle, { color: colors.text }]}>{t("profile.settingsTitle")}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>{t("profile.settingsSub")}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </Pressable>
      </Card>

      <Button
        title={t("common.signOut")}
        secondary
        icon={<Ionicons name="log-out-outline" size={16} color={colors.primary} />}
        onPress={signOut}
        style={{ marginTop: 4 }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  userCard: {
    padding: 16
  },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14
  },
  avatarImg: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.surfaceAlt
  },
  avatarPlaceholder: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center"
  },
  userName: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "800"
  },
  userPhone: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "500",
    marginTop: 2
  },
  userEmail: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 1
  },
  editIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center"
  },
  cardHeaderTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 4
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10
  },
  statBox: {
    flex: 1,
    minWidth: "30%",
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
    gap: 2
  },
  statNumber: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800"
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "600"
  },
  menuCard: {
    padding: 6,
    gap: 0
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    gap: 12
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center"
  },
  menuTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  divider: {
    height: 1,
    backgroundColor: colors.lineLight,
    marginLeft: 56
  }
});
