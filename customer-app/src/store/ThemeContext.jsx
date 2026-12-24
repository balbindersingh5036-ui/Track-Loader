import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { colors as lightColors } from "../theme/theme";

export const THEME_STORAGE_KEY = "loadbalbin.customer.themeMode";
export const VALID_THEME_MODES = new Set(["light", "dark", "system"]);

export const LIGHT_COLORS = {
  ...lightColors
};

export const DARK_COLORS = {
  ...lightColors,
  primary: "#3B82F6",
  primaryDark: "#2563EB",
  primaryHover: "#60A5FA",
  primaryBright: "#38BDF8",
  navy: "#E2E8F0",
  skyBlue: "#38BDF8",
  secondary: "#38BDF8",
  accent: "#3B82F6",
  accentHover: "#60A5FA",

  background: "#0B1220",
  surface: "#111A2E",
  surfaceAlt: "#1B263B",
  primarySoft: "rgba(59, 130, 246, 0.16)",

  text: "#F8FAFC",
  textMuted: "#94A3B8",
  textLight: "#64748B",
  textHighlight: "#60A5FA",

  line: "#24324A",
  lineLight: "#1E293B",
  lineFocus: "#3B82F6",

  success: "#22C55E",
  successBg: "rgba(34, 197, 94, 0.14)",
  successBorder: "rgba(34, 197, 94, 0.35)",
  successText: "#4ADE80",

  warning: "#F59E0B",
  warningBg: "rgba(245, 158, 11, 0.14)",
  warningBorder: "rgba(245, 158, 11, 0.35)",
  warningText: "#FBBF24",

  danger: "#EF4444",
  dangerBg: "rgba(239, 68, 68, 0.14)",
  dangerBorder: "rgba(239, 68, 68, 0.35)",
  dangerText: "#F87171",

  info: "#38BDF8",
  infoBg: "rgba(56, 189, 248, 0.14)",
  infoBorder: "rgba(56, 189, 248, 0.35)",
  infoText: "#7DD3FC"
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
  const activeColors = isDark ? DARK_COLORS : LIGHT_COLORS;
  const statusBarStyle = isDark ? "light-content" : "dark-content";

  const value = useMemo(
    () => ({
      themeMode,
      resolvedTheme,
      isDark,
      colors: activeColors,
      statusBarStyle,
      setThemeMode
    }),
    [themeMode, resolvedTheme, isDark, activeColors, statusBarStyle, setThemeMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useAppTheme = () => useContext(ThemeContext);
