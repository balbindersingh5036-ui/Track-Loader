import React from "react";
import { View, StyleSheet, Platform } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import HomeScreen from "../screens/home/HomeScreen";
import VehicleListScreen from "../screens/home/VehicleListScreen";
import MyBookingsScreen from "../screens/bookings/MyBookingsScreen";
import NotificationsScreen from "../screens/settings/NotificationScreen";
import ProfileScreen from "../screens/profile/ProfileScreen";
import LocationScreen from "../screens/booking/LocationScreen";
import { useAppTheme } from "../store/ThemeContext";
import { useLanguage } from "../store/LanguageContext";

const Tab = createBottomTabNavigator();

export default function BottomNavigator() {
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { t } = useLanguage();
  // Ensure a minimum padding if there's no safe area (like older Androids)
  const bottomPadding = Math.max(insets.bottom, 12);
  const navHeight = 64 + bottomPadding;

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textLight,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          borderTopWidth: 1,
          height: navHeight,
          paddingBottom: bottomPadding,
          paddingTop: 8,
          elevation: 8,
          shadowColor: "#0F172A",
          shadowOffset: { width: 0, height: -3 },
          shadowOpacity: 0.06,
          shadowRadius: 8
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          marginTop: 2
        }
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          tabBarLabel: t("tabs.home"),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "home" : "home-outline"}
              size={22}
              color={color}
            />
          )
        }}
      />
      <Tab.Screen
        name="Bookings"
        component={MyBookingsScreen}
        options={{
          tabBarLabel: t("tabs.bookings"),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "receipt" : "receipt-outline"}
              size={21}
              color={color}
            />
          )
        }}
      />
      <Tab.Screen
        name="Book"
        component={LocationScreen}
        options={{
          tabBarLabel: t("tabs.book"),
          tabBarIcon: ({ color }) => (
            <View style={{
              backgroundColor: colors.primary,
              width: 50,
              height: 50,
              borderRadius: 25,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: Platform.OS === "ios" ? 0 : 20, // push up slightly on android to prevent clipping
              shadowColor: colors.primary,
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.3,
              shadowRadius: 6,
              elevation: 5,
              top: Platform.OS === "ios" ? -8 : 0 // visually center on iOS
            }}>
              <MaterialCommunityIcons name="truck-fast" size={24} color={colors.white} />
            </View>
          )
        }}
      />
      <Tab.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{
          tabBarLabel: t("tabs.notifications"),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "notifications" : "notifications-outline"}
              size={22}
              color={color}
            />
          )
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: t("tabs.profile"),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "person" : "person-outline"}
              size={21}
              color={color}
            />
          )
        }}
      />
    </Tab.Navigator>
  );
}
