import { LegendList } from '@legendapp/list/react-native';
import { router, type Href } from 'expo-router';
import { Text, View } from 'react-native';

import { ChevronRightIcon } from '@/shared/ui/icons';
import { useLayoutStore } from '@/shared/state/use-layout-store';
import { routes } from '@/shared/navigation/routes';
import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { dedupeMedia, titleOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';

import { PosterCard } from './poster-card';
import { menuTitle } from './title-menu';
import { useColors } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

type Props = {
  title: string;
  items: CatalogItem[];
  /** Used for items that do not carry their own type. */
  mediaType: MediaType;
  seeAll?: Href;
};

/** A titled horizontal row of posters; the title opens the full list. */
export function ContentRow({ title, items, mediaType, seeAll }: Props) {
  return (
    <PosterRail
      title={title}
      seeAll={seeAll}
      data={dedupeMedia(items)}
      keyOf={(item) => `${item.media_type ?? mediaType}-${item.id}`}
      renderCard={(item) => {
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
  );
}

type RailProps<T> = {
  title: string;
  seeAll?: Href;
  data: T[];
  keyOf: (item: T) => string;
  renderCard: (item: T) => React.ReactElement;
};

/** The heading and scroller of a row, for any kind of card. */
export function PosterRail<T>({ title, seeAll, data, keyOf, renderCard }: RailProps<T>) {
  const colors = useColors();
  const { posterWidth, hideLabels } = useLayoutStore();
  return (
    <View className="my-2.5">
      <Pressable
        onPress={() => seeAll && router.push(seeAll)}
        disabled={!seeAll}
        accessibilityRole="button"
        className="mb-3 flex-row items-center justify-between px-4 active:opacity-70"
      >
        <View className="mr-2.5 h-6 w-1 rounded-full bg-primary" />
        <Text className="flex-1 font-t3-bold text-xl text-foreground" numberOfLines={1}>
          {title}
        </Text>
        {seeAll ? (
          <View className="h-[30px] w-[30px] items-center justify-center rounded-full bg-update">
            <ChevronRightIcon size={18} color={colors.primary} />
          </View>
        ) : null}
      </Pressable>
      <LegendList
        horizontal
        recycleItems={false}
        data={data}
        keyExtractor={keyOf}
        estimatedItemSize={posterWidth + 12}
        showsHorizontalScrollIndicator={false}
        style={{ height: Math.round(posterWidth * 1.5) + (hideLabels ? 0 : 25) }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
        renderItem={({ item }: { item: T }) => renderCard(item)}
      />
    </View>
  );
}
