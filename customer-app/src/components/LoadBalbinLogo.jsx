import React from "react";
import { Image, View, StyleSheet } from "react-native";

export default function LoadBalbinLogo({
  style,
  imageStyle,
  width = 48,
  height = 44,
  resizeMode = "contain",
  centered = false
}) {
  const borderRadius = Math.max(8, Math.round(Math.min(width, height) * 0.22));

  return (
    <View style={[styles.container, centered && styles.centeredContainer, style]}>
      <Image
        source={require("../../assets/loadbalbin-logo-trimmed.png")}
        style={[
          styles.logo,
          { width, height, borderRadius },
          centered && styles.centeredLogo,
          imageStyle
        ]}
        resizeMode={resizeMode}
        accessibilityLabel="Load Balbin - For Driver & Transporter"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "flex-start",
    justifyContent: "center",
    backgroundColor: "transparent"
  },
  centeredContainer: {
    alignItems: "center"
  },
  logo: {
    alignSelf: "flex-start",
    overflow: "hidden",
    backgroundColor: "transparent"
  },
  centeredLogo: {
    alignSelf: "center"
  }
});
