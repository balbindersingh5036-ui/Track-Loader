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
import api from "../services/api";
import colors from "../constants/colors";
import { resolveBannerResizeMode, calculateBannerHeight } from "../utils/bannerHelper.mjs";

export default function BannerCarousel({ audience = "driver", fallback = null }) {
  const [banners, setBanners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [realIndex, setRealIndex] = useState(0);
  const [layoutWidth, setLayoutWidth] = useState(Dimensions.get("window").width);
  const [webActiveIndex, setWebActiveIndex] = useState(1);
  const [isWebAnimating, setIsWebAnimating] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);

  const flatListRef = useRef(null);
  const currentIndexRef = useRef(1);
  const timerRef = useRef(null);
  const isDraggingRef = useRef(false);

  // Refs for timeout cleanup
  const webTimeoutRef = useRef(null);
  const nativeTimeoutRef = useRef(null);
  const initTimeoutRef = useRef(null);

  const bannerHeight = useMemo(() => calculateBannerHeight(layoutWidth), [layoutWidth]);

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

  useEffect(() => {
    fetchBanners();
    return () => {
      clearTimer();
      if (initTimeoutRef.current) {
        clearTimeout(initTimeoutRef.current);
        initTimeoutRef.current = null;
      }
    };
  }, [audience, clearTimer]);

  const fetchBanners = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/banners?audience=${audience}`, {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate'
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
      console.warn('Failed to fetch banners', err);
    } finally {
      setLoading(false);
    }
  };

  const extendedBanners = useMemo(() => {
    if (banners.length <= 1) return banners.map((b, i) => ({ ...b, uniqueKey: b._id || i.toString() }));
    return [
      { ...banners[banners.length - 1], uniqueKey: 'clone-last-' + banners[banners.length - 1]._id },
      ...banners.map((b) => ({ ...b, uniqueKey: b._id })),
      { ...banners[0], uniqueKey: 'clone-first-' + banners[0]._id }
    ];
  }, [banners]);

  const scrollToIndexNative = useCallback((index, animated) => {
    if (!flatListRef.current || layoutWidth <= 0) return;
    const offset = index * layoutWidth;
    try {
      flatListRef.current.scrollToOffset({ offset, animated });
    } catch (e) {
      console.warn("[BannerCarousel] scroll error:", e);
    }
  }, [layoutWidth]);

  useEffect(() => {
    if (extendedBanners.length > 1 && layoutWidth > 0) {
      currentIndexRef.current = 1;
      setRealIndex(0);
      setWebActiveIndex(1);
      if (Platform.OS !== 'web') {
        if (initTimeoutRef.current) clearTimeout(initTimeoutRef.current);
        initTimeoutRef.current = setTimeout(() => scrollToIndexNative(1, false), 100);
      }
    } else if (extendedBanners.length === 1) {
      currentIndexRef.current = 0;
      setRealIndex(0);
      setWebActiveIndex(0);
    }
  }, [extendedBanners, layoutWidth, scrollToIndexNative]);

  const startAutoSlide = useCallback(() => {
    clearTimer();
    if (banners.length <= 1 || layoutWidth <= 0 || appState !== 'active' || isDraggingRef.current) return;

    timerRef.current = setInterval(() => {
      if (isDraggingRef.current) return;
      const N = banners.length;
      let nextIndex = currentIndexRef.current + 1;
      
      if (Platform.OS === 'web') {
        setIsWebAnimating(true);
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
          }, 500);
        } else {
          setRealIndex(nextIndex - 1);
        }
      } else {
        scrollToIndexNative(nextIndex, true);
        if (nextIndex === N + 1) {
          setRealIndex(0);
          if (nativeTimeoutRef.current) clearTimeout(nativeTimeoutRef.current);
          nativeTimeoutRef.current = setTimeout(() => {
            if (flatListRef.current && !isDraggingRef.current) {
              scrollToIndexNative(1, false);
              currentIndexRef.current = 1;
              setRealIndex(0);
            }
          }, 500);
        } else {
          currentIndexRef.current = nextIndex;
          setRealIndex(nextIndex - 1);
        }
      }
    }, 3500);
  }, [banners.length, layoutWidth, appState, scrollToIndexNative, clearTimer]);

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
      if (index === 0) {
        scrollToIndexNative(N, false);
        currentIndexRef.current = N;
        setRealIndex(N - 1);
      } else if (index === N + 1) {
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
    if (Platform.OS === 'web') {
      setIsWebAnimating(true);
      setWebActiveIndex(targetIndex);
    } else {
      scrollToIndexNative(targetIndex, true);
    }
    currentIndexRef.current = targetIndex;
    setRealIndex(index);
    startAutoSlide();
  };

  const handlePress = (action) => {
    if (!action) return;
    try {
      console.log("Banner action pressed:", action);
      // navigation.navigate(action); // Disabled for driver app since it does not use react-navigation
    } catch (err) {
      console.warn("Action failed:", action);
    }
  };

  if (loading) {
    return (
      <View style={styles.skeletonContainer}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (banners.length === 0) return fallback;

  const renderBannerSlide = (item, index, isWeb) => {
    const isOffscreenWeb = isWeb && index !== webActiveIndex;
    const slideContent = (
      <View style={[styles.bannerCard, { height: bannerHeight }]}>
        <Image
          source={{ uri: item.imageUrl }}
          style={[styles.bannerImage, { pointerEvents: "none" }]}
          resizeMode={resolveBannerResizeMode(item)}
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
          {slideContent}
        </Pressable>
      );
    }

    return (
      <View key={item.uniqueKey + index} style={slideStyle}>
        {slideContent}
      </View>
    );
  };

  return (
    <View 
      style={styles.container} 
      onLayout={(e) => {
        const newWidth = e.nativeEvent.layout.width;
        if (newWidth > 0 && newWidth !== layoutWidth) {
           setLayoutWidth(newWidth);
        }
      }}
    >
      {Platform.OS === 'web' ? (
        <View style={{ width: layoutWidth, height: bannerHeight, overflow: 'hidden', alignSelf: 'center' }}>
          <View 
            style={{ 
              flexDirection: 'row', 
              width: layoutWidth * extendedBanners.length,
              height: bannerHeight,
              transform: [{ translateX: -webActiveIndex * layoutWidth }],
              transitionProperty: 'transform',
              transitionDuration: isWebAnimating ? '500ms' : '0ms',
              transitionTimingFunction: 'ease-in-out'
            }}
          >
            {extendedBanners.map((item, index) => renderBannerSlide(item, index, true))}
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
            index,
          })}
          renderItem={({ item, index }) => renderBannerSlide(item, index, false)}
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
              <View
                style={[
                  styles.dot,
                  realIndex === index && styles.activeDot
                ]}
              />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 0,
    marginBottom: 2,
    width: "100%",
    alignSelf: "center",
    overflow: "hidden"
  },
  skeletonContainer: {
    height: 160,
    backgroundColor: colors.surface,
    borderRadius: 14,
    marginVertical: 4,
    alignItems: "center",
    justifyContent: "center",
    borderColor: colors.line,
    borderWidth: 1
  },
  bannerWrapper: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center"
  },
  bannerCard: {
    width: "100%",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: colors.surface || "#0F1B29",
    borderWidth: 1,
    borderColor: colors.line || colors.border || "#1E293B",
    alignItems: "center",
    justifyContent: "center"
  },
  bannerImage: {
    width: "100%",
    height: "100%",
    borderRadius: 14
  },
  pagination: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 6,
    marginBottom: 0
  },
  dotContainer: {
    paddingVertical: 2,
    paddingHorizontal: 3
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255, 255, 255, 0.35)"
  },
  activeDot: {
    width: 16,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary || "#08A9F5",
    opacity: 1
  }
});
