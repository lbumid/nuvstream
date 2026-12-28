import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, Extrapolation, interpolate, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { Carousel, type CarouselRef } from 'react-native-reanimated-carousel';

import { routes } from '@/shared/navigation/routes';
import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { useTitleImages } from '@/shared/services/metadata/hooks';
import { genreName, titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';

import { useColors } from '@/shared/theme/index';

export function useHeroHeight() {
  return Math.round(Math.max(520, useWindowDimensions().height * 0.68));
}

/** The title's logo art and one line about it. All slides stay mounted and fade in place. */
function SlideTitle({ item, mediaType, active }: { item: CatalogItem; mediaType: MediaType; active: boolean }) {
  const { width } = useWindowDimensions();
  const { data } = useTitleImages(item.id, mediaType);
  const logo = data?.logos?.[0];
  const logoUri = tmdbImageUrl(logo?.file_path, 'w500');
  const logoWidth = Math.min(width - 64, 320);
  const year = yearOf(item);
  const meta = [mediaType === 'tv' ? 'Series' : 'Movie', genreName(item), year].filter(Boolean).join(' • ');
  const fade = useAnimatedStyle(
    () => ({ opacity: withTiming(active ? 1 : 0, { duration: active ? 220 : 140 }) }),
    [active],
  );

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }, fade]}>
      <View className="items-center">
        {logoUri ? (
          <Image
            source={logoUri}
            contentFit="contain"
            style={{ width: logoWidth, height: Math.min(logoWidth / (logo?.aspect_ratio || 2.5), 100), marginBottom: 8 }}
          />
        ) : (
          <Text className="mb-1.5 text-center font-t3-bold text-[34px] uppercase text-foreground" numberOfLines={2}>
            {titleOf(item)}
          </Text>
        )}
        <Text className="mb-4 text-center font-t3-medium text-sm text-foreground">{meta}</Text>
      </View>
    </Animated.View>
  );
}

export function HeroCarousel({ items, mediaType }: { items: CatalogItem[]; mediaType: MediaType }) {
  const { width } = useWindowDimensions();
  const height = useHeroHeight();
  const colors = useColors();
  const [activeIndex, setActiveIndex] = useState(0);
  const carousel = useRef<CarouselRef>(null);
  const slides = items.slice(0, 8);
  const current = slides[activeIndex] ?? slides[0];
  if (!current) return null;
  const canLoop = slides.length > 1;
  // Fades into the screen color, so the foreground text stays readable in both themes.
  const screen = (alpha: string) => `${colors.screen}${alpha}`;

  return (
    <View style={{ width, height }} className="overflow-hidden bg-screen">
      <Carousel
        ref={carousel}
        style={{ width, height }}
        itemSize={width}
        data={slides}
        loop={canLoop}
        autoplay={canLoop}
        autoplayInterval={6000}
        animation={{ type: 'timing', duration: 900, easing: Easing.out(Easing.cubic) }}
        onProgressChange={(progress: number) => {
          const next = ((Math.round(progress + 0.15) % slides.length) + slides.length) % slides.length;
          setActiveIndex((previous) => (previous === next ? previous : next));
        }}
        onSnapToItem={setActiveIndex}
        // The pictures cross-fade where they are instead of sliding.
        itemAnimation={(value: number) => {
          'worklet';
          const distance = Math.abs(value);
          return {
            opacity: interpolate(distance, [0, 0.5, 1], [1, 0.8, 0], Extrapolation.CLAMP),
            zIndex: Math.round(interpolate(distance, [0, 1], [10, 0], Extrapolation.CLAMP)),
            transform: [{ translateX: 0 }],
          };
        }}
        renderItem={({ item }: { item: CatalogItem }) => (
          <Image
            source={tmdbImageUrl(item.backdrop_path ?? item.poster_path, 'w1280')}
            style={{ width, height }}
            contentFit="cover"
            priority="high"
          />
        )}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[screen('99'), screen('00')]}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 120 }}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[screen('00'), screen('66'), screen('d9'), screen('ff')]}
        locations={[0, 0.4, 0.75, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 340 }}
      />
      <View pointerEvents="box-none" className="absolute bottom-[34px] left-4 right-4 items-center">
        <View pointerEvents="none" className="h-[140px] w-full">
          {slides.map((item, index) => (
            <SlideTitle key={item.id} item={item} mediaType={mediaType} active={index === activeIndex} />
          ))}
        </View>
        <Pressable
          onPress={() => router.push(routes.details(mediaType, current.id))}
          accessibilityRole="button"
          className="rounded-full bg-foreground px-8 py-3 active:opacity-85"
        >
          <Text className="font-t3-bold text-[15px] text-screen">View Details</Text>
        </Pressable>
      </View>
      {canLoop ? (
        <View pointerEvents="box-none" className="absolute bottom-3 left-0 right-0 flex-row items-center justify-center gap-1.5">
          {slides.map((item, index) => (
            <Pressable
              key={item.id}
              onPress={() => carousel.current?.scrollTo({ index, animated: true })}
              accessibilityRole="button"
              accessibilityLabel={`Show ${titleOf(item)}`}
              hitSlop={6}
              className={`h-[5px] rounded-full ${index === activeIndex ? 'w-6 bg-foreground' : 'w-[5px] bg-foreground-muted'}`}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
