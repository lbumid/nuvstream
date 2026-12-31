import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { type ListWithItems, useListsStore } from '@/shared/state/use-lists-store';
import { useColors } from '@/shared/theme/index';
import { LayersIcon } from '@/shared/ui/icons';
import { PosterRow } from '@/shared/ui/poster-row';
import { SectionHeader } from '@/shared/ui/section-header';

function CollectionCover({ list }: { list: ListWithItems }) {
  const colors = useColors();
  const posters = list.items
    .map((item) => tmdbImageUrl(item.posterPath, 'w342'))
    .filter((url): url is string => Boolean(url))
    .slice(0, 4);

  if (posters.length === 0) {
    return (
      <View className="h-[104px] w-full items-center justify-center bg-grouped-card">
        <LayersIcon size={24} color={colors.muted} />
      </View>
    );
  }

  if (posters.length === 1) {
    return (
      <View className="h-[104px] w-full overflow-hidden bg-grouped-card">
        <Image source={posters[0]} transition={200} style={{ width: '100%', height: '100%' }} contentFit="cover" />
      </View>
    );
  }

  if (posters.length < 4) {
    return (
      <View className="h-[104px] w-full flex-row gap-[2px] overflow-hidden bg-grouped-card">
        {posters.map((url, idx) => (
          <Image key={`${list.id}-${idx}`} source={url} transition={200} style={{ flex: 1, height: '100%' }} contentFit="cover" />
        ))}
      </View>
    );
  }

  return (
    <View className="h-[104px] w-full gap-[2px] overflow-hidden bg-grouped-card">
      <View className="flex-1 flex-row gap-[2px]">
        <Image source={posters[0]} transition={200} style={{ flex: 1, height: '100%' }} contentFit="cover" />
        <Image source={posters[1]} transition={200} style={{ flex: 1, height: '100%' }} contentFit="cover" />
      </View>
      <View className="flex-1 flex-row gap-[2px]">
        <Image source={posters[2]} transition={200} style={{ flex: 1, height: '100%' }} contentFit="cover" />
        <Image source={posters[3]} transition={200} style={{ flex: 1, height: '100%' }} contentFit="cover" />
      </View>
    </View>
  );
}

/** Favorites and custom lists shown as a single horizontal row of named collections. Empty lists are left out. */
export function SavedListsSection() {
  const { lists, load } = useListsStore();
  useFocusEffect(useCallback(() => void load(), [load]));

  const visible = lists.filter((list) => list.items.length > 0);
  if (visible.length === 0) return null;

  return (
    <View className="mb-2 mt-3">
      <View className="px-4">
        <SectionHeader title="Collections" className="mb-3" />
      </View>
      <PosterRow padded>
        {visible.map((list) => {
          const count = list.items.length;
          return (
            <Pressable
              key={list.id}
              onPress={() => router.push(routes.list(list.id, list.name))}
              accessibilityRole="button"
              accessibilityLabel={`${list.name}, ${count} ${count === 1 ? 'title' : 'titles'}`}
              className="w-[152px] overflow-hidden rounded-[14px] border border-border bg-card active:opacity-85"
            >
              <CollectionCover list={list} />
              <View className="px-3 py-2.5">
                <Text numberOfLines={1} className="font-t3-bold text-[14px] text-foreground">
                  {list.name}
                </Text>
                <Text numberOfLines={1} className="mt-0.5 font-t3-regular text-[11px] text-foreground-muted">
                  {count} {count === 1 ? 'title' : 'titles'}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </PosterRow>
    </View>
  );
}
