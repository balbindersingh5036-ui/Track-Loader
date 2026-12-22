import React, { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../theme/theme";

export default function HorizontalSwipeRow({
  children,
  contentContainerStyle,
  style,
  showOverflowHint = true,
  hintText = "Swipe for more"
}) {
  const scrollRef = useRef(null);
  const scrollOffsetRef = useRef(0);
  const dragStateRef = useRef({ active: false, startX: 0, startOffset: 0, moved: false });
  const [containerWidth, setContainerWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollCue = (offsetX, cWidth, totalWidth) => {
    if (!cWidth || !totalWidth) {
      setCanScrollRight(false);
      return;
    }
    setCanScrollRight(totalWidth - (offsetX + cWidth) > 8);
  };

  useEffect(() => {
    if (Platform.OS !== "web") return undefined;
    const node = scrollRef.current?.getScrollableNode?.() || scrollRef.current;
    if (!node || typeof node.addEventListener !== "function") return undefined;

    const handleMouseDown = (e) => {
      if (e.button !== 0) return;
      dragStateRef.current = {
        active: true,
        startX: e.clientX,
        startOffset: node.scrollLeft || 0,
        moved: false
      };
    };

    const handleMouseMove = (e) => {
      if (!dragStateRef.current.active) return;
      const deltaX = e.clientX - dragStateRef.current.startX;
      if (Math.abs(deltaX) > 6) {
        dragStateRef.current.moved = true;
      }
      node.scrollLeft = Math.max(0, dragStateRef.current.startOffset - deltaX);
    };

    const handleMouseUp = () => {
      dragStateRef.current.active = false;
    };

    const handleClickCapture = (e) => {
      if (dragStateRef.current.moved) {
        e.preventDefault();
        e.stopPropagation();
        dragStateRef.current.moved = false;
      }
    };

    node.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    node.addEventListener("click", handleClickCapture, true);

    return () => {
      node.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      node.removeEventListener("click", handleClickCapture, true);
    };
  }, []);

  return (
    <View style={styles.wrapper}>
      <ScrollView
        ref={scrollRef}
        horizontal
        scrollEnabled
        nestedScrollEnabled
        directionalLockEnabled
        showsHorizontalScrollIndicator
        scrollEventThrottle={16}
        onLayout={(e) => {
          const w = e.nativeEvent?.layout?.width || 0;
          setContainerWidth(w);
          updateScrollCue(scrollOffsetRef.current, w, contentWidth);
        }}
        onContentSizeChange={(w) => {
          setContentWidth(w || 0);
          updateScrollCue(scrollOffsetRef.current, containerWidth, w || 0);
        }}
        onScroll={(e) => {
          const x = e.nativeEvent?.contentOffset?.x || 0;
          scrollOffsetRef.current = x;
          updateScrollCue(x, containerWidth, contentWidth);
        }}
        style={[
          styles.scrollView,
          Platform.OS === "web" ? styles.webScrollView : null,
          style
        ]}
        contentContainerStyle={[styles.contentContainer, contentContainerStyle]}
      >
        {children}
      </ScrollView>

      {showOverflowHint && canScrollRight ? (
        <View pointerEvents="none" style={styles.hintRow}>
          <Text style={styles.hintText}>{hintText}</Text>
          <Ionicons name="chevron-forward" size={12} color={colors.primary} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: "100%",
    minWidth: 0
  },
  scrollView: {
    width: "100%",
    flexGrow: 0
  },
  webScrollView: {
    touchAction: "pan-x pan-y",
    overflowX: "auto",
    overflowY: "hidden",
    WebkitOverflowScrolling: "touch",
    cursor: "grab"
  },
  contentContainer: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "nowrap",
    flexGrow: 0
  },
  hintRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 2,
    marginTop: 4
  },
  hintText: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.primary
  }
});
