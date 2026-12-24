import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import BottomNavigator from "./BottomNavigator";
import VehicleDetailsScreen from "../screens/home/VehicleDetailsScreen";
import VehicleTypeScreen from "../screens/home/VehicleTypeScreen";
import VehicleListScreen from "../screens/home/VehicleListScreen";
import LocationScreen from "../screens/booking/LocationScreen";
import GoodsDetailsScreen from "../screens/booking/GoodsDetailsScreen";
import VehicleSelectionScreen from "../screens/booking/VehicleSelectionScreen";
import FareScreen from "../screens/booking/FareScreen";
import BookingConfirmScreen from "../screens/booking/BookingConfirmScreen";
import BookingSuccessScreen from "../screens/booking/BookingSuccessScreen";
import BookingDetailsScreen from "../screens/bookings/BookingDetailsScreen";
import BookingReceiptScreen from "../screens/bookings/BookingReceiptScreen";
import EditProfileScreen from "../screens/profile/EditProfileScreen";
import SettingsScreen from "../screens/settings/SettingsScreen";
import NotificationScreen from "../screens/settings/NotificationScreen";
import RatingScreen from "../screens/rating/RatingScreen";
import FeedbackScreen from "../screens/rating/FeedbackScreen";
import SupportScreen from "../screens/settings/SupportScreen";
import { useAppTheme } from "../store/ThemeContext";
import { useLanguage } from "../store/LanguageContext";

const Stack = createNativeStackNavigator();

export default function AppNavigator() {
  const { colors } = useAppTheme();
  const { t } = useLanguage();

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.surface
        },
        headerTintColor: colors.text,
        headerTitleStyle: {
          fontWeight: "700",
          fontSize: 17,
          color: colors.text
        },
        headerShadowVisible: false,
        headerBackTitleVisible: false,
        contentStyle: {
          backgroundColor: colors.background
        }
      }}
    >
      <Stack.Screen
        name="MainTabs"
        component={BottomNavigator}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="VehicleType"
        component={VehicleTypeScreen}
        options={{ title: t("headers.vehicleTypes") }}
      />
      <Stack.Screen
        name="VehicleList"
        component={VehicleListScreen}
        options={{ title: t("headers.availableVehicles") }}
      />
      <Stack.Screen
        name="VehicleDetails"
        component={VehicleDetailsScreen}
        options={{ title: t("headers.vehicleDetails") }}
      />
      <Stack.Screen
        name="BookingLocation"
        component={LocationScreen}
        options={{ title: t("headers.pickupDropLocation") }}
      />
      <Stack.Screen
        name="BookingGoods"
        component={GoodsDetailsScreen}
        options={{ title: t("headers.goodsInformation") }}
      />
      <Stack.Screen
        name="BookingVehicle"
        component={VehicleSelectionScreen}
        options={{ title: t("headers.selectVehicle") }}
      />
      <Stack.Screen
        name="FareScreen"
        component={FareScreen}
        options={{ title: t("headers.fareEstimate") }}
      />
      <Stack.Screen
        name="BookingConfirm"
        component={BookingConfirmScreen}
        options={{ title: t("headers.reviewBooking") }}
      />
      <Stack.Screen
        name="BookingSuccess"
        component={BookingSuccessScreen}
        options={{ title: t("headers.bookingConfirmed"), headerBackVisible: false }}
      />
      <Stack.Screen
        name="BookingDetails"
        component={BookingDetailsScreen}
        options={{ title: t("headers.bookingDetails") }}
      />
      <Stack.Screen
        name="BookingReceipt"
        component={BookingReceiptScreen}
        options={{ title: t("headers.bookingReceipt") }}
      />
      <Stack.Screen
        name="EditProfile"
        component={EditProfileScreen}
        options={{ title: t("headers.editProfile") }}
      />
      <Stack.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: t("headers.settings") }}
      />
      <Stack.Screen
        name="Notifications"
        component={NotificationScreen}
        options={{ title: t("headers.notifications") }}
      />
      <Stack.Screen
        name="Rating"
        component={RatingScreen}
        options={{ title: t("headers.rateTrip") }}
      />
      <Stack.Screen
        name="Feedback"
        component={FeedbackScreen}
        options={{ title: t("headers.feedback") }}
      />
      <Stack.Screen
        name="Support"
        component={SupportScreen}
        options={{ title: t("headers.support") }}
      />
    </Stack.Navigator>
  );
}
