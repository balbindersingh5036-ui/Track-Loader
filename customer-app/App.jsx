import React, { useEffect } from "react";
import { Platform, StatusBar } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { AuthProvider } from "./src/store/AuthContext";
import { LanguageProvider } from "./src/store/LanguageContext";
import { ThemeProvider, useAppTheme } from "./src/store/ThemeContext";
import RootNavigator from "./src/navigation/RootNavigator";

function CustomerAppShell() {
  const { colors, statusBarStyle } = useAppTheme();

  return (
    <>
      <StatusBar barStyle={statusBarStyle} backgroundColor={colors.surface} />
      <AuthProvider>
        <NavigationContainer>
          <RootNavigator />
        </NavigationContainer>
      </AuthProvider>
    </>
  );
}

export default function App() {
  useEffect(() => {
    if (Platform.OS === "web" && typeof MutationObserver !== "undefined") {
      // Prevent 'Blocked aria-hidden on an element because its descendant retained focus' warning
      const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (
            mutation.type === "attributes" &&
            mutation.attributeName === "aria-hidden" &&
            mutation.target instanceof HTMLElement &&
            mutation.target.getAttribute("aria-hidden") === "true"
          ) {
            const active = document.activeElement;
            if (active && mutation.target.contains(active) && typeof active.blur === "function") {
              active.blur();
            }
          }
        });
      });

      observer.observe(document.body, {
        attributes: true,
        subtree: true,
        attributeFilter: ["aria-hidden"]
      });

      return () => observer.disconnect();
    }
  }, []);

  return (
    <ThemeProvider>
      <LanguageProvider>
        <CustomerAppShell />
      </LanguageProvider>
    </ThemeProvider>
  );
}
