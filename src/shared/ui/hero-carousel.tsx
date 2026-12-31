import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { routes } from '@/shared/navigation/routes';
import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { useTitleImages } from '@/shared/services/metadata/hooks';
import { genreName, titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { STAR, useColors } from '@/shared/theme/index';
import { StarIcon } from '@/shared/ui/icons';

// Exact constants from NuvioMobile's HomeHeroSection.kt.
const HERO_BACKGROUND_PARALLAX = 0.055;
const HERO_BACKGROUND_SCALE = 1.14;
const HERO_CONTENT_PARALLAX = 0.18;
const HERO_SCROLL_PARALLAX = 0.3;
const HERO_SCROLL_DOWN_SCALE_MULTIPLIER = 0.0001;
const HERO_SCROLL_UP_SCALE_MULTIPLIER = 0.002;
const HERO_SCROLL_MAX_SCALE = 1.3;
const HERO_SWIPE_THRESHOLD_FRACTION = 0.16;
const HERO_SWIPE_VELOCITY_THRESHOLD = 300;
const HERO_AUTO_SCROLL_INTERVAL_MS = 8000;
const MOBILE_HERO_VIEWPORT_RATIO = 0.82;
const MOBILE_HERO_MIN_HEIGHT_DP = 360;
const MOBILE_HERO_MAX_HEIGHT_DP = 760;

type HomeHeroLayout = {
  isTablet: boolean;
  heroHeight: number;
  contentMaxWidth: number;
  contentWidthFraction: number;
  contentHorizontalPadding: number;
  contentVerticalPadding: number;
  bottomFadeHeight: number;
  logoWidthFraction: number;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function homeHeroLayout(width: number, viewportHeight: number): HomeHeroLayout {
  if (width >= 1200) {
    return {
      isTablet: true,
      heroHeight: Math.round(clamp(width * 0.42, 360, 440)),
      contentMaxWidth: 640,
      contentWidthFraction: 0.56,
      contentHorizontalPadding: 56,
      contentVerticalPadding: 22,
      bottomFadeHeight: 190,
      logoWidthFraction: 0.58,
    };
  }
  if (width >= 840) {
    return {
      isTablet: true,
      heroHeight: Math.round(clamp(width * 0.46, 340, 420)),
      contentMaxWidth: 560,
      contentWidthFraction: 0.62,
      contentHorizontalPadding: 40,
      contentVerticalPadding: 20,
      bottomFadeHeight: 180,
      logoWidthFraction: 0.56,
    };
  }
  if (width >= 600) {
    return {
      isTablet: true,
      heroHeight: Math.round(clamp(width * 0.58, 320, 380)),
      contentMaxWidth: 520,
      contentWidthFraction: 0.72,
      contentHorizontalPadding: 32,
      contentVerticalPadding: 18,
      bottomFadeHeight: 170,
      logoWidthFraction: 0.54,
    };
  }
  const viewportDrivenHeight = viewportHeight > 0 ? viewportHeight * MOBILE_HERO_VIEWPORT_RATIO : width * 1.16;
  return {
    isTablet: false,
    heroHeight: Math.round(clamp(viewportDrivenHeight, MOBILE_HERO_MIN_HEIGHT_DP, MOBILE_HERO_MAX_HEIGHT_DP)),
    contentMaxWidth: 480,
    contentWidthFraction: 1,
    contentHorizontalPadding: 24,
    contentVerticalPadding: 18,
    bottomFadeHeight: 240,
    logoWidthFraction: 0.68,
  };
}

export function useHeroHeight() {
  const { width, height } = useWindowDimensions();
  return homeHeroLayout(width, height).heroHeight;
}

function wrapIndex(index: number, count: number): number {
  'worklet';
  return ((index % count) + count) % count;
}

function heroOffset(position: number, index: number, count: number): number {
  'worklet';
  if (count <= 1) return 0;
  const raw = wrapIndex(position, count);
  let offset = raw - index;
  if (offset > count / 2) offset -= count;
  if (offset < -count / 2) offset += count;
  return offset;
}

function heroPageForItem(currentPage: number, itemIndex: number, itemCount: number): number {
  const currentWrapped = wrapIndex(currentPage, itemCount);
  const base = currentPage - currentWrapped + itemIndex;
  const candidates = [base - itemCount, base, base + itemCount];
  return candidates.reduce((best, c) => (Math.abs(c - currentPage) < Math.abs(best - currentPage) ? c : best));
}

function HeroMetaDot() {
  return <View className="h-1 w-1 rounded-full bg-foreground opacity-70" />;
}

function HeroBackdropLayer({
  item,
  index,
  count,
  width,
  position,
  scrollY,
}: {
  item: CatalogItem;
  index: number;
  count: number;
  width: number;
  position: SharedValue<number>;
  scrollY?: SharedValue<number>;
}) {
  const backdropStyle = useAnimatedStyle(() => {
    const offset = heroOffset(position.value, index, count);
    const visibility = interpolate(Math.abs(offset), [0, 1], [1, 0], Extrapolation.CLAMP);
    const scrollOffset = scrollY ? scrollY.value : 0;
    const scaleIncrease =
      scrollOffset < 0
        ? Math.abs(scrollOffset) * HERO_SCROLL_UP_SCALE_MULTIPLIER
        : scrollOffset * HERO_SCROLL_DOWN_SCALE_MULTIPLIER;
    const scrollScale = Math.min(HERO_SCROLL_MAX_SCALE, 1 + scaleIncrease);
    const totalScale = HERO_BACKGROUND_SCALE * scrollScale;
    return {
      opacity: visibility,
      zIndex: Math.round(visibility * 100),
      transform: [
        { translateX: -offset * width * HERO_BACKGROUND_PARALLAX },
        { translateY: scrollOffset > 0 ? scrollOffset * HERO_SCROLL_PARALLAX : 0 },
        { scale: totalScale },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backdropStyle]}>
      <Image
        source={tmdbImageUrl(item.backdrop_path ?? item.poster_path, 'w1280')}
        style={{ width: '100%', height: '100%' }}
        contentFit="cover"
        priority="high"
      />
    </Animated.View>
  );
}

function HeroContentLayer({
  item,
  mediaType,
  index,
  count,
  width,
  layout,
  position,
  active,
  onOpen,
}: {
  item: CatalogItem;
  mediaType: MediaType;
  index: number;
  count: number;
  width: number;
  layout: HomeHeroLayout;
  position: SharedValue<number>;
  active: boolean;
  onOpen: () => void;
}) {
  const { data } = useTitleImages(item.id, mediaType);
  const [logoFailed, setLogoFailed] = useState(false);
  const logo = data?.logos?.[0];
  const logoUri = !logoFailed ? tmdbImageUrl(logo?.file_path, 'w500') : null;
  const availableContentWidth = Math.min(
    (width - layout.contentHorizontalPadding * 2) * layout.contentWidthFraction,
    layout.contentMaxWidth,
  );
  const logoWidth = availableContentWidth * layout.logoWidthFraction;
  const typeLabel = mediaType === 'tv' ? 'Series' : 'Movie';
  const genre = genreName(item);
  const year = yearOf(item);
  const rating = item.vote_average && item.vote_average > 0 ? item.vote_average.toFixed(1) : null;
  const metaParts = [typeLabel, genre, year].filter((part): part is string => Boolean(part));

  const contentStyle = useAnimatedStyle(() => {
    const offset = heroOffset(position.value, index, count);
    const visibility = interpolate(Math.abs(offset), [0, 1], [1, 0], Extrapolation.CLAMP);
    return {
      opacity: visibility,
      zIndex: Math.round(visibility * 100),
      transform: [{ translateX: -offset * width * HERO_CONTENT_PARALLAX }],
    };
  });

  return (
    <Animated.View
      pointerEvents={active ? 'box-none' : 'none'}
      style={[
        {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          alignItems: layout.isTablet ? 'flex-start' : 'center',
        },
        contentStyle,
      ]}
    >
      <Pressable
        onPress={onOpen}
        disabled={!active}
        accessibilityRole="button"
        accessibilityLabel={`Open ${titleOf(item)}`}
        style={{ alignItems: layout.isTablet ? 'flex-start' : 'center', width: '100%' }}
      >
        {logoUri ? (
          <Image
            source={logoUri}
            contentFit="contain"
            onError={() => setLogoFailed(true)}
            style={{
              width: logoWidth,
              height: Math.round(logoWidth / 2.6),
            }}
          />
        ) : (
          <Text
            numberOfLines={2}
            className={`w-full font-t3-bold text-[32px] leading-tight text-foreground ${layout.isTablet ? 'text-left' : 'text-center'}`}
          >
            {titleOf(item)}
          </Text>
        )}
      </Pressable>

      <View
        className={`mt-3 w-full flex-row flex-wrap items-center gap-x-2 gap-y-2 ${layout.isTablet ? 'justify-start' : 'justify-center'}`}
      >
        {metaParts.map((part, idx) => (
          <View key={part} className="flex-row items-center gap-2">
            {idx > 0 ? <HeroMetaDot /> : null}
            <Text className="font-t3-bold text-[13px] text-foreground" numberOfLines={1}>
              {part}
            </Text>
          </View>
        ))}
        {rating ? (
          <View className="flex-row items-center gap-2">
            {metaParts.length > 0 ? <HeroMetaDot /> : null}
            <View className="flex-row items-center gap-1">
              <StarIcon size={12} color={STAR} fill={STAR} />
              <Text className="font-t3-bold text-[13px] text-foreground">{rating}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

function HeroPaginationDot({
  index,
  count,
  position,
  label,
  onPress,
}: {
  index: number;
  count: number;
  position: SharedValue<number>;
  label: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const dotStyle = useAnimatedStyle(() => {
    const raw = wrapIndex(position.value, count);
    const direct = Math.abs(raw - index);
    const wrapped = Math.min(direct, count - direct);
    const activeFraction = interpolate(wrapped, [0, 1], [1, 0], Extrapolation.CLAMP);
    return {
      width: 8 + 24 * activeFraction,
      opacity: 0.35 + 0.57 * activeFraction,
    };
  });

  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}>
      <Animated.View style={[{ height: 8, borderRadius: 4, backgroundColor: colors.foreground }, dotStyle]} />
    </Pressable>
  );
}

/** Exact port of NuvioMobile's HomeHeroSection: parallax crossfade pager, View Details pill, scroll parallax and pill dots. */
export function HeroCarousel({
  items,
  mediaType,
  scrollY,
}: {
  items: CatalogItem[];
  mediaType: MediaType;
  scrollY?: SharedValue<number>;
}) {
  const { width, height: viewportHeight } = useWindowDimensions();
  const layout = homeHeroLayout(width, viewportHeight);
  const colors = useColors();
  const focused = useIsFocused();

  const slides = items.slice(0, 8);
  const count = slides.length;
  const canLoop = count > 1;

  const [activeIndex, setActiveIndex] = useState(0);
  const position = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const isDragging = useSharedValue(false);

  const safeActiveIndex = count > 0 ? wrapIndex(activeIndex, count) : 0;
  const currentItem = slides[safeActiveIndex];

  const snapToPage = useCallback(
    (targetPage: number) => {
      if (count <= 0) return;
      position.value = withTiming(targetPage, {
        duration: 420,
        easing: Easing.out(Easing.cubic),
      });
      setActiveIndex(wrapIndex(targetPage, count));
    },
    [count, position],
  );

  // Auto-advance every 8s like NuvioMobile, resetting on manual swipe and pausing when unfocused.
  useEffect(() => {
    if (!focused || !canLoop) return;
    const timer = setTimeout(() => {
      if (isDragging.value) return;
      const nextPage = Math.round(position.value) + 1;
      snapToPage(nextPage);
    }, HERO_AUTO_SCROLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [focused, canLoop, safeActiveIndex, isDragging, position, snapToPage]);

  const pan = usePanGesture({
    enabled: canLoop,
    activeOffsetX: [-10, 10],
    failOffsetY: [-10, 10],
    onBegin: () => {
      'worklet';
      cancelAnimation(position);
      dragStart.value = position.value;
      isDragging.value = true;
    },
    onUpdate: (event) => {
      'worklet';
      if (width <= 0) return;
      position.value = dragStart.value - event.translationX / width;
    },
    onDeactivate: (event) => {
      'worklet';
      const startPage = Math.round(dragStart.value);
      const totalDx = event.translationX;
      const velocityX = event.velocityX;
      const thresholdPassed =
        Math.abs(totalDx) > width * HERO_SWIPE_THRESHOLD_FRACTION ||
        Math.abs(velocityX) > HERO_SWIPE_VELOCITY_THRESHOLD;
      let targetPage = startPage;
      if (thresholdPassed) {
        if (totalDx > 0) targetPage = startPage - 1;
        else if (totalDx < 0) targetPage = startPage + 1;
      }
      position.value = withTiming(targetPage, {
        duration: 420,
        easing: Easing.out(Easing.cubic),
      });
      scheduleOnRN(setActiveIndex, wrapIndex(targetPage, count));
    },
    onFinalize: () => {
      'worklet';
      isDragging.value = false;
    },
  });

  if (!currentItem) return null;

  const screen = (alpha: string) => `${colors.screen}${alpha}`;
  const openItem = (item: CatalogItem) => router.push(routes.details(mediaType, item.id));

  return (
    <GestureDetector gesture={pan}>
      <View
        style={{ width, height: layout.heroHeight }}
        className="overflow-hidden rounded-b-[28px] bg-screen"
      >
        <View
          pointerEvents="none"
          collapsable={false}
          style={[StyleSheet.absoluteFill, { zIndex: 0, overflow: 'hidden' }]}
        >
          {slides.map((item, index) => (
            <HeroBackdropLayer
              key={item.id}
              item={item}
              index={index}
              count={count}
              width={width}
              position={position}
              scrollY={scrollY}
            />
          ))}
        </View>

        <View pointerEvents="none" collapsable={false} style={[StyleSheet.absoluteFill, { zIndex: 1 }]}>
          {/* Full-height subtle gradient tint matching NuvioMobile's HomeHeroSection.kt. */}
          <LinearGradient
            pointerEvents="none"
            colors={[screen('05'), screen('1f'), screen('57'), screen('c7')]}
            locations={[0, 0.33, 0.66, 1]}
            style={StyleSheet.absoluteFill}
          />

          {/* Top fade keeps the round profile avatar legible over bright posters. */}
          <LinearGradient
            pointerEvents="none"
            colors={[screen('88'), screen('00')]}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 110 }}
          />

          {/* Bottom fade into the screen background. */}
          <LinearGradient
            pointerEvents="none"
            colors={[screen('00'), screen('ff')]}
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: layout.bottomFadeHeight }}
          />
        </View>

        {/* Bottom content column: stacked crossfading hero content + stationary View Details pill + dots. */}
        <View
          pointerEvents="box-none"
          collapsable={false}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 2,
            paddingHorizontal: layout.contentHorizontalPadding,
            paddingVertical: layout.contentVerticalPadding,
            alignItems: layout.isTablet ? 'flex-start' : 'center',
          }}
        >
          <View
            pointerEvents="box-none"
            collapsable={false}
            style={{
              width: `${Math.round(layout.contentWidthFraction * 100)}%`,
              maxWidth: layout.contentMaxWidth,
              minHeight: 150,
              zIndex: 1,
            }}
          >
            {slides.map((item, index) => (
              <HeroContentLayer
                key={item.id}
                item={item}
                mediaType={mediaType}
                index={index}
                count={count}
                width={width}
                layout={layout}
                position={position}
                active={index === safeActiveIndex}
                onOpen={() => openItem(item)}
              />
            ))}
          </View>

          {!layout.isTablet ? (
            <Pressable
              onPress={() => openItem(currentItem)}
              accessibilityRole="button"
              accessibilityLabel={`View details for ${titleOf(currentItem)}`}
              style={{ backgroundColor: colors.foreground, zIndex: 2 }}
              className="mt-3.5 rounded-full px-7 py-3 active:opacity-85"
            >
              <Text className="font-t3-bold text-[15px]" style={{ color: colors.screen }}>
                View Details
              </Text>
            </Pressable>
          ) : null}

          {canLoop ? (
            <View
              pointerEvents="box-none"
              className="flex-row items-center justify-center"
              style={{ marginTop: layout.isTablet ? 14 : 12, gap: 8, zIndex: 2 }}
            >
              {slides.map((item, index) => (
                <HeroPaginationDot
                  key={item.id}
                  index={index}
                  count={count}
                  position={position}
                  label={`Show ${titleOf(item)}`}
                  onPress={() => {
                    const currentPage = Math.round(position.value);
                    snapToPage(heroPageForItem(currentPage, index, count));
                  }}
                />
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </GestureDetector>
  );
}
