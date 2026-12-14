import React, { useEffect, useState, useRef, useMemo, useCallback } from "react";
import {
  View,
  StyleSheet,
  Pressable,
  Image,
  FlatList,
  ActivityIndicator,
  Platform,
  Dimensions,
  AppState
} from "react-native";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import api from "../services/api";
import { colors } from "../theme/theme";
import { getOptimizedImageUrl } from "../utils/imageOptimizer";

const AUTOPLAY_INTERVAL_MS = 3500;
const TRANSITION_DURATION_MS = 500;

export default function BannerCarousel({ audience = "customer" }) {
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const [banners, setBanners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [realIndex, setRealIndex] = useState(0);
  const [layoutWidth, setLayoutWidth] = useState(
    Math.max(280, Dimensions.get("window").width - 32)
  );
  const [webActiveIndex, setWebActiveIndex] = useState(1);
  const [isWebAnimating, setIsWebAnimating] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);

  const flatListRef = useRef(null);
  const currentIndexRef = useRef(1);
  const timerRef = useRef(null);
  const webTimeoutRef = useRef(null);
  const nativeTimeoutRef = useRef(null);
  const initTimeoutRef = useRef(null);
  const isDraggingRef = useRef(false);
  const webTouchStartXRef = useRef(null);

  const bannerHeight = useMemo(() => {
    if (layoutWidth >= 768) return 170;
    if (layoutWidth <= 340) return 144;
    return 156;
  }, [layoutWidth]);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (webTimeoutRef.current) {
      clearTimeout(webTimeoutRef.current);
      webTimeoutRef.current = null;
    }
    if (nativeTimeoutRef.current) {
      clearTimeout(nativeTimeoutRef.current);
      nativeTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      setAppState(nextAppState);
    });
    return () => {
      subscription?.remove?.();
    };
  }, []);

  const fetchBanners = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get(`/banners?audience=${audience}`, {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate"
        }
      });
      if (res.data?.success) {
        const fetchedBanners = Array.isArray(res.data.data) ? res.data.data : [];
        const validBanners = fetchedBanners
          .filter((b) => typeof b?.imageUrl === "string" && b.imageUrl.trim().length > 0)
          .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
        setBanners(validBanners);
      }
    } catch (err) {
      console.warn("Failed to fetch banners", err);
    } finally {
      setLoading(false);
    }
  }, [audience]);

  useEffect(() => {
    fetchBanners();
    return () => {
      clearTimer();
      if (initTimeoutRef.current) {
        clearTimeout(initTimeoutRef.current);
        initTimeoutRef.current = null;
      }
    };
  }, [fetchBanners, clearTimer]);

  const extendedBanners = useMemo(() => {
    if (banners.length <= 1) {
      return banners.map((b, i) => ({
        ...b,
        uniqueKey: b._id || i.toString()
      }));
    }
    return [
      { ...banners[banners.length - 1], uniqueKey: "clone-last-" + banners[banners.length - 1]._id },
      ...banners.map((b) => ({ ...b, uniqueKey: b._id })),
      { ...banners[0], uniqueKey: "clone-first-" + banners[0]._id }
    ];
  }, [banners]);

  const scrollToIndexNative = useCallback(
    (index, animated) => {
      if (!flatListRef.current || layoutWidth <= 0) return;
      const offset = index * layoutWidth;
      try {
        flatListRef.current.scrollToOffset({ offset, animated });
      } catch (e) {
        console.warn("[BannerCarousel] scroll error:", e);
      }
    },
    [layoutWidth]
  );

  useEffect(() => {
    if (extendedBanners.length > 1 && layoutWidth > 0) {
      currentIndexRef.current = 1;
      setRealIndex(0);
      setIsWebAnimating(false);
      setWebActiveIndex(1);
      if (Platform.OS !== "web") {
        if (initTimeoutRef.current) clearTimeout(initTimeoutRef.current);
        initTimeoutRef.current = setTimeout(() => scrollToIndexNative(1, false), 80);
      }
    } else if (extendedBanners.length === 1) {
      currentIndexRef.current = 0;
      setRealIndex(0);
      setWebActiveIndex(0);
    }
  }, [extendedBanners, layoutWidth, scrollToIndexNative]);

  const goToSlide = useCallback(
    (nextIndex, animated = true) => {
      const N = banners.length;
      if (N <= 1) return;

      if (Platform.OS === "web") {
        setIsWebAnimating(animated);
        setWebActiveIndex(nextIndex);
        currentIndexRef.current = nextIndex;

        if (nextIndex === N + 1) {
          setRealIndex(0);
          if (webTimeoutRef.current) clearTimeout(webTimeoutRef.current);
          webTimeoutRef.current = setTimeout(() => {
            setIsWebAnimating(false);
            setWebActiveIndex(1);
            currentIndexRef.current = 1;
            setRealIndex(0);
          }, TRANSITION_DURATION_MS);
        } else if (nextIndex === 0) {
          setRealIndex(N - 1);
          if (webTimeoutRef.current) clearTimeout(webTimeoutRef.current);
          webTimeoutRef.current = setTimeout(() => {
            setIsWebAnimating(false);
            setWebActiveIndex(N);
            currentIndexRef.current = N;
            setRealIndex(N - 1);
          }, TRANSITION_DURATION_MS);
        } else {
          setRealIndex(nextIndex - 1);
        }
      } else {
        scrollToIndexNative(nextIndex, animated);
        if (nextIndex === N + 1) {
          setRealIndex(0);
          if (nativeTimeoutRef.current) clearTimeout(nativeTimeoutRef.current);
          nativeTimeoutRef.current = setTimeout(() => {
            if (flatListRef.current && !isDraggingRef.current) {
              scrollToIndexNative(1, false);
              currentIndexRef.current = 1;
              setRealIndex(0);
            }
          }, TRANSITION_DURATION_MS);
        } else {
          currentIndexRef.current = nextIndex;
          setRealIndex(nextIndex - 1);
        }
      }
    },
    [banners.length, scrollToIndexNative]
  );

  const startAutoSlide = useCallback(() => {
    clearTimer();
    if (
      banners.length <= 1 ||
      layoutWidth <= 0 ||
      !isFocused ||
      appState !== "active" ||
      isDraggingRef.current
    ) {
      return;
    }

    timerRef.current = setInterval(() => {
      if (isDraggingRef.current) return;
      goToSlide(currentIndexRef.current + 1, true);
    }, AUTOPLAY_INTERVAL_MS);
  }, [banners.length, layoutWidth, isFocused, appState, clearTimer, goToSlide]);

  useEffect(() => {
    startAutoSlide();
    return () => clearTimer();
  }, [startAutoSlide, clearTimer]);

  const handleScrollBeginDrag = () => {
    isDraggingRef.current = true;
    clearTimer();
  };

  const handleScrollEndDrag = () => {
    isDraggingRef.current = false;
    startAutoSlide();
  };

  const handleMomentumScrollEnd = (event) => {
    isDraggingRef.current = false;
    if (layoutWidth <= 0) return;
    const offsetX = event.nativeEvent.contentOffset.x;
    const index = Math.round(offsetX / layoutWidth);
    const N = banners.length;

    if (N > 1) {
      if (index <= 0) {
        scrollToIndexNative(N, false);
        currentIndexRef.current = N;
        setRealIndex(N - 1);
      } else if (index >= N + 1) {
        scrollToIndexNative(1, false);
        currentIndexRef.current = 1;
        setRealIndex(0);
      } else {
        currentIndexRef.current = index;
        setRealIndex(index - 1);
      }
    }
    startAutoSlide();
  };

  const handleDotPress = (index) => {
    clearTimer();
    const targetIndex = index + 1;
    goToSlide(targetIndex, true);
    startAutoSlide();
  };

  const handleWebTouchStart = (e) => {
    const touch = e.nativeEvent?.touches?.[0] || e.nativeEvent;
    webTouchStartXRef.current = touch?.pageX ?? touch?.clientX ?? null;
    clearTimer();
  };

  const handleWebTouchEnd = (e) => {
    const startX = webTouchStartXRef.current;
    webTouchStartXRef.current = null;
    if (startX == null || banners.length <= 1) {
      startAutoSlide();
      return;
    }
    const touch = e.nativeEvent?.changedTouches?.[0] || e.nativeEvent;
    const endX = touch?.pageX ?? touch?.clientX ?? startX;
    const diff = startX - endX;
    if (Math.abs(diff) > 36) {
      if (diff > 0) {
        goToSlide(currentIndexRef.current + 1, true);
      } else {
        goToSlide(currentIndexRef.current - 1, true);
      }
    }
    startAutoSlide();
  };

  const handlePress = (action) => {
    if (!action) return;
    try {
      navigation.navigate(action);
    } catch (err) {
      console.warn("Nav failed:", action);
    }
  };

  if (loading) {
    return (
      <View style={[styles.skeletonContainer, { height: bannerHeight }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (banners.length === 0) return null;

  const renderSlide = (item, index, isWeb) => {
    const isOffscreenWeb = isWeb && banners.length > 1 && index !== webActiveIndex;
    const imageNode = (
      <View style={[styles.bannerCard, { height: bannerHeight }]}>
        <Image
          source={{ uri: getOptimizedImageUrl(item.imageUrl, { width: 800 }) }}
          style={[styles.bannerImage, { pointerEvents: "none" }]}
          resizeMode="cover"
        />
      </View>
    );

    const slideStyle = [
      styles.bannerWrapper,
      { width: layoutWidth, height: bannerHeight },
      isOffscreenWeb ? { pointerEvents: "none" } : null
    ];

    if (item.ctaAction) {
      return (
        <Pressable
          key={item.uniqueKey + index}
          style={slideStyle}
          onPress={() => handlePress(item.ctaAction)}
        >
          {imageNode}
        </Pressable>
      );
    }

    return (
      <View key={item.uniqueKey + index} style={slideStyle}>
        {imageNode}
      </View>
    );
  };

  return (
    <View
      style={styles.container}
      onLayout={(e) => {
        const newWidth = Math.round(e.nativeEvent.layout.width);
        if (newWidth > 0 && Math.abs(newWidth - layoutWidth) > 1) {
          setLayoutWidth(newWidth);
        }
      }}
    >
      {Platform.OS === "web" ? (
        <View
          style={{ width: layoutWidth, height: bannerHeight, overflow: "hidden", alignSelf: "center" }}
          onTouchStart={handleWebTouchStart}
          onTouchEnd={handleWebTouchEnd}
        >
          <View
            style={{
              flexDirection: "row",
              width: layoutWidth * extendedBanners.length,
              height: bannerHeight,
              transform: [{ translateX: -webActiveIndex * layoutWidth }],
              transitionProperty: "transform",
              transitionDuration: isWebAnimating ? `${TRANSITION_DURATION_MS}ms` : "0ms",
              transitionTimingFunction: "ease-in-out"
            }}
          >
            {extendedBanners.map((item, index) => renderSlide(item, index, true))}
          </View>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          style={{ width: layoutWidth, height: bannerHeight, flexGrow: 0 }}
          data={extendedBanners}
          keyExtractor={(item, idx) => item.uniqueKey + idx}
          horizontal
          pagingEnabled
          nestedScrollEnabled={true}
          directionalLockEnabled={true}
          showsHorizontalScrollIndicator={false}
          bounces={false}
          onScrollBeginDrag={handleScrollBeginDrag}
          onScrollEndDrag={handleScrollEndDrag}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          scrollEventThrottle={16}
          getItemLayout={(_, index) => ({
            length: layoutWidth,
            offset: layoutWidth * index,
            index
          })}
          renderItem={({ item, index }) => renderSlide(item, index, false)}
        />
      )}

      {banners.length > 1 && (
        <View style={styles.pagination}>
          {banners.map((_, index) => (
            <Pressable
              key={index}
              onPress={() => handleDotPress(index)}
              style={styles.dotContainer}
              accessibilityLabel={`Go to banner slide ${index + 1}`}
            >
              <View style={[styles.dot, realIndex === index && styles.activeDot]} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 2,
    width: "100%",
    alignSelf: "center",
    overflow: "hidden"
  },
  skeletonContainer: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    marginVertical: 2,
    alignItems: "center",
    justifyContent: "center",
    borderColor: colors.line,
    borderWidth: 1
  },
  bannerWrapper: {
    alignItems: "center",
    justifyContent: "center"
  },
  bannerCard: {
    width: "100%",
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.line
  },
  bannerImage: {
    width: "100%",
    height: "100%",
    borderRadius: 16
  },
  pagination: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 8
  },
  dotContainer: {
    paddingVertical: 3,
    paddingHorizontal: 4
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.textLight || "#94A3B8",
    opacity: 0.45
  },
  activeDot: {
    width: 18,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary || "#0D47A1",
    opacity: 1
  }
});
