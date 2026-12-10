import { Platform } from "react-native";

export const colors = {
  // Brand Colors (Premium Light Travel & Logistics Design System)
  primary: "#0D47A1",      // Primary Blue
  primaryDark: "#0B3A84",  // Deep Pressed Blue
  primaryHover: "#0A3375", // Accessible Hover/Pressed Blue
  primaryBright: "#0EA5E9", // Sky Blue
  navy: "#0B192C",         // Navy
  skyBlue: "#0EA5E9",      // Sky Blue
  secondary: "#0EA5E9",    // Accent Sky Blue
  accent: "#0D47A1",       // Primary Action Blue
  accentHover: "#0B3A84",

  // Backgrounds & Surfaces
  background: "#F8FAFC",   // App Background
  surface: "#FFFFFF",      // Card Background
  surfaceAlt: "#F1F5F9",   // Subtle Secondary Surface
  primarySoft: "#EFF6FF",  // Soft Blue Tint for Icons/Badges

  // Text
  text: "#0F172A",         // Primary Text
  textMuted: "#64748B",    // Secondary Text
  textLight: "#94A3B8",    // Muted / Placeholder Text
  textHighlight: "#0D47A1", // Price / Highlight Blue

  // Borders & Lines
  line: "#E2E8F0",         // Card Border
  lineLight: "#F1F5F9",
  lineFocus: "#0D47A1",

  // Status & Feedback Colors
  success: "#16A34A",
  successBg: "#F0FDF4",
  successBorder: "#BBF7D0",
  successText: "#15803D",

  warning: "#D97706",
  warningBg: "#FFFBEB",
  warningBorder: "#FDE68A",
  warningText: "#B45309",

  danger: "#DC2626",
  dangerBg: "#FEF2F2",
  dangerBorder: "#FECACA",
  dangerText: "#B91C1C",

  info: "#0EA5E9",
  infoBg: "#EFF6FF",
  infoBorder: "#BFDBFE",
  infoText: "#1D4ED8",

  white: "#FFFFFF",
  black: "#000000"
};

export const typography = {
  h1: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.5
  },
  h2: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.text,
    letterSpacing: -0.3
  },
  h3: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.text
  },
  h4: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.text
  },
  body: {
    fontSize: 14,
    fontWeight: "400",
    color: colors.textMuted,
    lineHeight: 20
  },
  bodyBold: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.text
  },
  caption: {
    fontSize: 12,
    fontWeight: "500",
    color: colors.textMuted
  },
  captionBold: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted
  },
  number: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.text
  }
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32
};

export const radius = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 9999
};

export const shadows = {
  soft: Platform.select({
    web: {
      boxShadow: "0 2px 8px rgba(15, 23, 42, 0.06)"
    },
    default: {
      shadowColor: "#0F172A",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 8,
      elevation: 2
    }
  }),
  card: Platform.select({
    web: {
      boxShadow: "0 6px 16px rgba(15, 23, 42, 0.08)"
    },
    default: {
      shadowColor: "#0F172A",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 12,
      elevation: 4
    }
  }),
  elevated: Platform.select({
    web: {
      boxShadow: "0 12px 24px rgba(15, 23, 42, 0.12)"
    },
    default: {
      shadowColor: "#0F172A",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.12,
      shadowRadius: 16,
      elevation: 6
    }
  })
};

export const theme = {
  colors,
  typography,
  spacing,
  radius,
  shadows
};

export default theme;
