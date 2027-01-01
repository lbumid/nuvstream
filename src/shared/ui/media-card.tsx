import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { StarIcon } from '@/shared/ui/icons';
import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';

import { STAR } from '@/shared/theme/index';
import { menuTitle, openTitleMenu, type ViewRef } from '@/shared/ui/title-menu';
import { Pressable } from '@/shared/ui/pressable';

/** The wide card of the list view: a full backdrop with rating, type and a short overview over it. */
export function MediaCard({ item, mediaType, onPress }: { item: CatalogItem; mediaType: MediaType; onPress: () => void }) {
  const image = tmdbImageUrl(item.backdrop_path || item.poster_path, 'w780');
  const year = yearOf(item);
  const card = useRef<ViewRef>(null);
  return (
    <Pressable
      ref={card}
      onPress={onPress}
      onLongPress={() => openTitleMenu(menuTitle(item, mediaType), card.current)}
      accessibilityRole="button"
      accessibilityLabel={titleOf(item)}
      className="h-60 overflow-hidden rounded-2xl border border-border bg-grouped-card active:opacity-80"
    >
      {image ? <Image source={image} contentFit="cover" transition={200} style={StyleSheet.absoluteFill} /> : null}
      {/* Darkens the lower part, so the details read over any picture. */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.92)']}
        locations={[0.25, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />
      {item.vote_average ? (
        <View className="absolute right-3 top-3 flex-row items-center gap-1 rounded-full bg-black/70 px-2 py-1">
          <StarIcon size={12} color={STAR} fill={STAR} />
          <Text className="font-t3-bold text-xs text-white">{item.vote_average.toFixed(1)}</Text>
        </View>
      ) : null}
      <View className="absolute left-3 top-3 rounded-md bg-primary px-2 py-0.5">
        <Text className="font-t3-bold text-[10px] uppercase text-primary-foreground">{mediaType}</Text>
      </View>
      <View className="absolute bottom-0 left-0 right-0 gap-1.5 p-3.5">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="flex-1 font-t3-bold text-base text-white" numberOfLines={1}>
            {titleOf(item)}
          </Text>
          {year ? <Text className="font-t3-medium text-xs text-white/80">{year}</Text> : null}
        </View>
        {item.overview ? (
          <Text className="font-t3-regular text-xs text-white/75" numberOfLines={2}>
            {item.overview}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
