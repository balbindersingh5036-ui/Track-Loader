import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const THEME_STORAGE_KEY = "loadbalbin.driver.themeMode";
export const VALID_THEME_MODES = new Set(["light", "dark", "system"]);

export const LIGHT_COLORS = {
  ink: "#0F172A",
  text: "#0F172A",
  muted: "#64748B",
  textMuted: "#64748B",
  textSecondary: "#475569",
  border: "#E2E8F0",
  borderSubtle: "#F1F5F9",
  bg: "#F8FAFC",
  background: "#F8FAFC",
  surface: "#FFFFFF",
  surfaceAlt: "#F1F5F9",
  card: "#FFFFFF",
  card2: "#F1F5F9",
  navy: "#0B192C",
  primary: "#0D47A1",
  primaryDark: "#0B3A84",
  primarySoft: "#EFF6FF",
  primaryBorder: "#BFDBFE",
  skyBlue: "#0EA5E9",
  accent: "#0EA5E9",
  teal: "#0284C7",
  green: "#16A34A",
  warning: "#D97706",
  danger: "#DC2626",
  white: "#FFFFFF"
};

export const DARK_COLORS = {
  ink: "#F8FAFC",
  text: "#F8FAFC",
  muted: "#94A3B8",
  textMuted: "#94A3B8",
  textSecondary: "#CBD5E1",
  border: "#24324A",
  borderSubtle: "#1E293B",
  bg: "#0B1220",
  background: "#0B1220",
  surface: "#111A2E",
  surfaceAlt: "#1D2B44",
  card: "#162238",
  card2: "#1D2B44",
  navy: "#E2E8F0",
  primary: "#3B82F6",
  primaryDark: "#2563EB",
  primarySoft: "rgba(59, 130, 246, 0.16)",
  primaryBorder: "rgba(59, 130, 246, 0.38)",
  skyBlue: "#38BDF8",
  accent: "#38BDF8",
  teal: "#38BDF8",
  green: "#22C55E",
  warning: "#F59E0B",
  danger: "#EF4444",
  white: "#FFFFFF"
};

export const resolveThemeMode = (themeMode, systemScheme) => {
  if (themeMode === "dark") return "dark";
  if (themeMode === "light") return "light";
  return systemScheme === "dark" ? "dark" : "light";
};

const ThemeContext = createContext({
  themeMode: "light",
  resolvedTheme: "light",
  isDark: false,
  colors: LIGHT_COLORS,
  statusBarStyle: "dark-content",
  setThemeMode: async () => {}
});

export function ThemeProvider({ children }) {
  const systemScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState("light");

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (mounted && saved && VALID_THEME_MODES.has(saved)) {
          setThemeModeState(saved);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const setThemeMode = useCallback(async (nextMode) => {
    const normalized = VALID_THEME_MODES.has(nextMode) ? nextMode : "light";
    setThemeModeState(normalized);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch (_) {}
  }, []);

  const resolvedTheme = resolveThemeMode(themeMode, systemScheme);
  const isDark = resolvedTheme === "dark";
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;
  const statusBarStyle = isDark ? "light-content" : "dark-content";

  const value = useMemo(
    () => ({
      themeMode,
      resolvedTheme,
      isDark,
      colors,
      statusBarStyle,
      setThemeMode
    }),
    [themeMode, resolvedTheme, isDark, colors, statusBarStyle, setThemeMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useAppTheme = () => useContext(ThemeContext);
