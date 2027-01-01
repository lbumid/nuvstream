import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import { type ListWithItems, useListsStore } from '@/shared/state/use-lists-store';
import { useColors } from '@/shared/theme/index';
import { LayersIcon } from '@/shared/ui/icons';
import { PosterRow } from '@/shared/ui/poster-row';
import { SectionHeader } from '@/shared/ui/section-header';
import { StackedPosters } from '@/shared/ui/stacked-posters';
import { Pressable } from '@/shared/ui/pressable';

/** The list's posters as the same stacked deck the list sheet uses; the seed keeps each list's fallback colours apart. */
function CollectionCover({ list, seed }: { list: ListWithItems; seed: number }) {
  const colors = useColors();
  if (list.items.length === 0) {
    return (
      <View className="h-[104px] w-full items-center justify-center">
        <LayersIcon size={24} color={colors.muted} />
      </View>
    );
  }

  return (
    <View className="h-[132px] w-full justify-center">
      <StackedPosters posters={list.items.map((item) => item.posterPath)} seed={seed} scale={1.5} />
    </View>
  );
}

/** Watch Later, Favorites and custom lists shown as a single horizontal row of named collections. Empty lists are left out. */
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
        {visible.map((list, index) => {
          const count = list.items.length;
          return (
            <Pressable
              key={list.id}
              onPress={() => router.push(routes.list(list.id, list.name))}
              accessibilityRole="button"
              accessibilityLabel={`${list.name}, ${count} ${count === 1 ? 'title' : 'titles'}`}
              className="w-[152px] active:opacity-85"
            >
              <CollectionCover list={list} seed={index} />
              <View className="mt-1.5">
                <Text numberOfLines={1} className="font-t3-medium text-[13px] text-foreground">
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
