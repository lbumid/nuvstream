import { LegendList } from '@legendapp/list/react-native';
import { router, type Href } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { ChevronRightIcon } from '@/shared/ui/icons';
import { routes } from '@/shared/navigation/routes';
import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { dedupeMedia, titleOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';

import { PosterCard } from './poster-card';
import { menuTitle } from './title-menu';
import { useColors } from '@/shared/theme/index';

type Props = {
  title: string;
  items: CatalogItem[];
  /** Used for items that do not carry their own type. */
  mediaType: MediaType;
  seeAll?: Href;
};

/** A titled horizontal row of posters; the title opens the full list. */
export function ContentRow({ title, items, mediaType, seeAll }: Props) {
  const colors = useColors();
  return (
    <View className="my-2.5">
      <Pressable
        onPress={() => seeAll && router.push(seeAll)}
        disabled={!seeAll}
        accessibilityRole="button"
        className="mb-3 flex-row items-center justify-between px-4 active:opacity-70"
      >
        <Text className="flex-1 font-t3-bold text-xl text-foreground" numberOfLines={1}>
          {title}
        </Text>
        {seeAll ? (
          <View className="h-[30px] w-[30px] items-center justify-center rounded-full bg-grouped-card">
            <ChevronRightIcon size={18} color={colors.foreground} />
          </View>
        ) : null}
      </Pressable>
      <LegendList
        horizontal
        recycleItems={false}
        data={dedupeMedia(items)}
        keyExtractor={(item: CatalogItem) => `${item.media_type ?? mediaType}-${item.id}`}
        estimatedItemSize={126}
        showsHorizontalScrollIndicator={false}
        style={{ height: 196 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
        renderItem={({ item }: { item: CatalogItem }) => {
          const type = item.media_type === 'movie' || item.media_type === 'tv' ? item.media_type : mediaType;
          return (
            <PosterCard
              title={titleOf(item)}
              posterUrl={tmdbImageUrl(item.poster_path)}
              menu={menuTitle(item, type)}
              onPress={() => router.push(routes.details(type, item.id))}
            />
          );
        }}
      />
    </View>
  );
}
