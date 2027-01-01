import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { genreName, titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { STAR } from '@/shared/theme/index';
import { StarIcon } from '@/shared/ui/icons';
import { menuTitle, openTitleMenu, type ViewRef } from '@/shared/ui/title-menu';
import { Pressable } from '@/shared/ui/pressable';

export type MosaicVariant = 'wide' | 'tall' | 'compact';

export type MosaicRow =
  | { kind: 'wide'; key: string; item: CatalogItem }
  | { kind: 'pair'; key: string; items: [CatalogItem, CatalogItem] }
  | { kind: 'split-left' | 'split-right'; key: string; tall: CatalogItem; stacked: [CatalogItem, CatalogItem] };

const FALLBACK_GRADIENTS: [string, string][] = [
  ['#1e3a5f', '#0d1424'],
  ['#14532d', '#091914'],
  ['#3f4b18', '#14170a'],
  ['#3b1c5a', '#130b1d'],
  ['#5c2818', '#1a0e0b'],
  ['#154c54', '#0b181c'],
];

const PATTERN = ['wide', 'split-left', 'wide', 'split-right'] as const;

/** Groups a flat list of catalog items into balanced asymmetric mosaic rows. */
export function groupMosaicRows(items: CatalogItem[], getKey: (item: CatalogItem) => string): MosaicRow[] {
  const rows: MosaicRow[] = [];
  let cursor = 0;
  let step = 0;

  while (cursor < items.length) {
    const slot = PATTERN[step % PATTERN.length];
    step += 1;
    const remaining = items.length - cursor;

    if (slot === 'wide' || remaining === 1) {
      const item = items[cursor]!;
      rows.push({ kind: 'wide', key: `wide-${getKey(item)}`, item });
      cursor += 1;
    } else if (remaining === 2) {
      const first = items[cursor]!;
      const second = items[cursor + 1]!;
      rows.push({ kind: 'pair', key: `pair-${getKey(first)}-${getKey(second)}`, items: [first, second] });
      cursor += 2;
    } else {
      const a = items[cursor]!;
      const b = items[cursor + 1]!;
      const c = items[cursor + 2]!;
      rows.push({
        kind: slot,
        key: `${slot}-${getKey(a)}-${getKey(b)}-${getKey(c)}`,
        tall: a,
        stacked: [b, c],
      });
      cursor += 3;
    }
  }

  return rows;
}

function fallbackGradient(seed: number): [string, string] {
  return FALLBACK_GRADIENTS[Math.abs(seed) % FALLBACK_GRADIENTS.length]!;
}

/** Asymmetric mosaic card with full-bleed artwork, gradient scrim, type/year pills, title, and rating. */
export function MosaicCard({
  item,
  mediaType,
  variant,
  height,
  onPress,
}: {
  item: CatalogItem;
  mediaType: MediaType;
  variant: MosaicVariant;
  height?: number;
  onPress: () => void;
}) {
  const title = titleOf(item);
  const year = yearOf(item);
  const card = useRef<ViewRef>(null);
  const genre = genreName(item);
  const rating = item.vote_average && item.vote_average > 0 ? item.vote_average.toFixed(1) : null;
  const isWide = variant === 'wide';
  const isCompact = variant === 'compact';
  const imagePath = variant === 'tall' ? item.poster_path || item.backdrop_path : item.backdrop_path || item.poster_path;
  const imageUrl = tmdbImageUrl(imagePath, isWide ? 'w780' : 'w500');
  const [gradTop, gradBottom] = fallbackGradient(item.id);
  const typeLabel = mediaType === 'tv' ? 'SERIES' : 'MOVIE';

  return (
    <Pressable
      ref={card}
      onPress={onPress}
      onLongPress={() => openTitleMenu(menuTitle(item, mediaType), card.current)}
      accessibilityRole="button"
      accessibilityLabel={year ? `${title}, ${year}` : title}
      style={[
        height ? { height } : { flex: 1 },
        { overflow: 'hidden' },
      ]}
      className="w-full rounded-[18px] border border-border bg-grouped-card active:opacity-85"
    >
      {imageUrl ? (
        <Image source={imageUrl} contentFit="cover" transition={200} style={StyleSheet.absoluteFill} />
      ) : (
        <View style={StyleSheet.absoluteFill} className="items-center justify-center">
          <LinearGradient colors={[gradTop, gradBottom]} style={StyleSheet.absoluteFill} />
          <Text
            numberOfLines={variant === 'tall' ? 3 : 2}
            className={`px-3 text-center font-t3-bold uppercase tracking-wider text-white/15 ${isWide ? 'text-3xl' : isCompact ? 'text-base' : 'text-xl'}`}
          >
            {title}
          </Text>
        </View>
      )}

      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0.34)', 'rgba(0,0,0,0.08)', 'rgba(8,8,14,0.88)']}
        locations={[0, 0.42, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View className="absolute left-2.5 right-2.5 top-2.5 flex-row items-center justify-between gap-1.5">
        <View className="flex-row items-center gap-1.5">
          <View
            className={`rounded-full border px-2 py-0.5 ${
              mediaType === 'tv' ? 'border-sky-400/35 bg-slate-950/75' : 'border-emerald-400/35 bg-slate-950/75'
            }`}
          >
            <Text
              className={`font-t3-bold text-[10px] tracking-wide ${
                mediaType === 'tv' ? 'text-sky-300' : 'text-emerald-300'
              }`}
            >
              {typeLabel}
            </Text>
          </View>
          {year && !isCompact ? (
            <View className="rounded-full bg-black/55 px-2 py-0.5">
              <Text className="font-t3-bold text-[10px] text-white/90">{year}</Text>
            </View>
          ) : null}
        </View>

        {year && isCompact ? (
          <View className="rounded-full bg-black/55 px-2 py-0.5">
            <Text className="font-t3-bold text-[10px] text-white/90">{year}</Text>
          </View>
        ) : rating && isWide ? (
          <View className="flex-row items-center gap-1 rounded-full bg-black/60 px-2 py-0.5">
            <StarIcon size={10} color={STAR} fill={STAR} />
            <Text className="font-t3-bold text-[10px] text-white">{rating}</Text>
          </View>
        ) : null}
      </View>

      <View className={`absolute bottom-2.5 left-3 right-3 ${isWide ? 'bottom-3 left-3.5 right-3.5' : ''}`}>
        <Text
          numberOfLines={2}
          className={`font-t3-bold text-white ${isWide ? 'text-[18px] leading-[22px]' : isCompact ? 'text-[14px] leading-[17px]' : 'text-[16px] leading-[20px]'}`}
        >
          {title}
        </Text>
        {(rating && !isWide) || (genre && !isCompact) ? (
          <View className="mt-1 flex-row items-center gap-1.5">
            {rating && !isWide ? (
              <View className="flex-row items-center gap-1">
                <StarIcon size={10} color={STAR} fill={STAR} />
                <Text className="font-t3-bold text-[11px] text-white/90">{rating}</Text>
              </View>
            ) : null}
            {rating && !isWide && genre && !isCompact ? <View className="h-0.5 w-0.5 rounded-full bg-white/50" /> : null}
            {genre && !isCompact ? (
              <Text numberOfLines={1} className="flex-shrink font-t3-regular text-[11px] text-white/80">
                {genre}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
