import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { Carousel, type CarouselRef } from 'react-native-reanimated-carousel';

import { routes } from '@/shared/navigation/routes';
import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { useTitleImages } from '@/shared/services/metadata/hooks';
import { genreName, titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { STAR, useColors } from '@/shared/theme/index';
import { StarIcon } from '@/shared/ui/icons';

// Parallax and sizing constants matching NuvioMobile's HomeHeroSection.kt.
const HERO_BACKGROUND_PARALLAX = 0.055;
const HERO_BACKGROUND_SCALE = 1.14;
const HERO_CONTENT_PARALLAX = 0.18;
const HERO_AUTO_SCROLL_MS = 8000;

export function useHeroHeight() {
  const { width, height } = useWindowDimensions();
  return Math.round(Math.min(760, Math.max(360, Math.min(height * 0.68, width * 1.16))));
}

function HeroSlide({
  item,
  mediaType,
  width,
  height,
  relativeProgress,
  screenColor,
}: {
  item: CatalogItem;
  mediaType: MediaType;
  width: number;
  height: number;
  relativeProgress: SharedValue<number>;
  screenColor: string;
}) {
  const { data } = useTitleImages(item.id, mediaType);
  const [logoFailed, setLogoFailed] = useState(false);
  const logo = data?.logos?.[0];
  const logoUri = !logoFailed ? tmdbImageUrl(logo?.file_path, 'w500') : null;
  const logoWidth = Math.min(width * 0.68, 300);
  const year = yearOf(item);
  const genre = genreName(item);
  const metaParts = [mediaType === 'tv' ? 'Series' : 'Movie', genre, year].filter(Boolean);
  const screen = (alpha: string) => `${screenColor}${alpha}`;

  // Background poster cross-fades and drifts with subtle parallax on swipe.
  const backdropStyle = useAnimatedStyle(() => {
    const offset = relativeProgress.value;
    const visibility = interpolate(Math.abs(offset), [0, 1], [1, 0], Extrapolation.CLAMP);
    return {
      opacity: visibility,
      transform: [
        { translateX: -offset * width * HERO_BACKGROUND_PARALLAX },
        { scale: HERO_BACKGROUND_SCALE },
      ],
    };
  });

  // Logo and metadata travel slightly faster and cross-fade in sync with the poster.
  const contentStyle = useAnimatedStyle(() => {
    const offset = relativeProgress.value;
    const visibility = interpolate(Math.abs(offset), [0, 1], [1, 0], Extrapolation.CLAMP);
    return {
      opacity: visibility,
      transform: [{ translateX: -offset * width * HERO_CONTENT_PARALLAX }],
    };
  });

  return (
    <Pressable
      onPress={() => router.push(routes.details(mediaType, item.id))}
      accessibilityRole="button"
      accessibilityLabel={`Open ${titleOf(item)}`}
      style={{ width, height }}
      className="overflow-hidden"
    >
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        <Image
          source={tmdbImageUrl(item.backdrop_path ?? item.poster_path, 'w1280')}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          priority="high"
        />
      </Animated.View>

      {/* Bottom fade sits between backdrop and logo/metadata so artwork blends smoothly without dimming the logo. */}
      <LinearGradient
        pointerEvents="none"
        colors={[screen('00'), screen('55'), screen('cc'), screen('ff')]}
        locations={[0, 0.42, 0.78, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 260 }}
      />

      <Animated.View
        pointerEvents="none"
        style={[
          { position: 'absolute', left: 24, right: 24, bottom: 44, alignItems: 'center' },
          contentStyle,
        ]}
      >
        {logoUri ? (
          <Image
            source={logoUri}
            contentFit="contain"
            onError={() => setLogoFailed(true)}
            style={{
              width: logoWidth,
              height: Math.min(logoWidth / (logo?.aspect_ratio || 2.5), 110),
              marginBottom: 12,
            }}
          />
        ) : (
          <Text
            className="mb-3 text-center font-t3-bold text-[34px] leading-tight text-foreground"
            numberOfLines={2}
          >
            {titleOf(item)}
          </Text>
        )}
        <View className="flex-row flex-wrap items-center justify-center gap-x-2.5 gap-y-1">
          {metaParts.map((part, idx) => (
            <View key={part} className="flex-row items-center gap-2.5">
              {idx > 0 ? <Text className="text-xs text-foreground-muted">•</Text> : null}
              <Text className="font-t3-medium text-sm text-foreground">{part}</Text>
            </View>
          ))}
          {item.vote_average && item.vote_average > 0 ? (
            <View className="flex-row items-center gap-1 rounded-full bg-black/45 px-2 py-0.5">
              <StarIcon size={11} color={STAR} fill={STAR} />
              <Text className="font-t3-bold text-xs text-white">{item.vote_average.toFixed(1)}</Text>
            </View>
          ) : null}
        </View>
      </Animated.View>
    </Pressable>
  );
}

function HeroPaginationDot({
  index,
  count,
  progress,
  label,
  onPress,
}: {
  index: number;
  count: number;
  progress: SharedValue<number>;
  label: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const dotStyle = useAnimatedStyle(() => {
    const raw = ((progress.value % count) + count) % count;
    const direct = Math.abs(raw - index);
    const wrapped = Math.min(direct, count - direct);
    const activeFraction = interpolate(wrapped, [0, 1], [1, 0], Extrapolation.CLAMP);
    return {
      width: 8 + 24 * activeFraction,
      opacity: 0.35 + 0.57 * activeFraction,
    };
  });

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
    >
      <Animated.View
        style={[
          { height: 8, borderRadius: 4, backgroundColor: colors.foreground },
          dotStyle,
        ]}
      />
    </Pressable>
  );
}

/** Home hero carousel modeled after NuvioMobile: poster, logo and dots transition smoothly together on swipe. */
export function HeroCarousel({ items, mediaType }: { items: CatalogItem[]; mediaType: MediaType }) {
  const { width } = useWindowDimensions();
  const height = useHeroHeight();
  const colors = useColors();
  const carousel = useRef<CarouselRef>(null);
  const progress = useSharedValue(0);
  const slides = items.slice(0, 8);
  if (slides.length === 0) return null;
  const canLoop = slides.length > 1;
  const screen = (alpha: string) => `${colors.screen}${alpha}`;

  return (
    <View style={{ width, height }} className="overflow-hidden rounded-b-[28px] bg-screen">
      <Carousel
        ref={carousel}
        style={{ width, height }}
        itemSize={width}
        data={slides}
        loop={canLoop}
        autoplay={canLoop}
        autoplayInterval={HERO_AUTO_SCROLL_MS}
        progress={progress}
        animation={{ type: 'timing', duration: 600, easing: Easing.out(Easing.cubic) }}
        // Keep slides stacked in place while inner layers drive parallax and opacity.
        itemAnimation={(value: number) => {
          'worklet';
          const distance = Math.abs(value);
          return {
            opacity: distance >= 1 ? 0 : 1,
            zIndex: Math.round(interpolate(distance, [0, 1], [10, 0], Extrapolation.CLAMP)),
            transform: [{ translateX: 0 }],
          };
        }}
        renderItem={({ item, relativeProgress }) => (
          <HeroSlide
            item={item}
            mediaType={mediaType}
            width={width}
            height={height}
            relativeProgress={relativeProgress}
            screenColor={colors.screen}
          />
        )}
      />

      {/* Top gradient keeps the round profile avatar legible over bright posters. */}
      <LinearGradient
        pointerEvents="none"
        colors={[screen('88'), screen('00')]}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 110 }}
      />

      {canLoop ? (
        <View
          pointerEvents="box-none"
          className="absolute bottom-4 left-0 right-0 flex-row items-center justify-center"
          style={{ gap: 8 }}
        >
          {slides.map((item, index) => (
            <HeroPaginationDot
              key={item.id}
              index={index}
              count={slides.length}
              progress={progress}
              label={`Show ${titleOf(item)}`}
              onPress={() => carousel.current?.scrollTo({ index, animated: true })}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
