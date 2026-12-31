import { LegendList } from '@legendapp/list/react-native';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  useWindowDimensions,
  View,
} from 'react-native';

import { routes } from '@/shared/navigation/routes';
import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { titleOf, yearOf } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';

import type { ViewMode } from './filter-sort-bar';
import { groupMosaicRows, MosaicCard, type MosaicRow } from './mosaic-card';
import { PosterCard } from './poster-card';
import { menuTitle } from './title-menu';
import { useColors } from '@/shared/theme/index';

const GAP = 12;
const MOSAIC_WIDE_HEIGHT = 172;
const MOSAIC_SPLIT_HEIGHT = 312;
const MOSAIC_PAIR_HEIGHT = 176;

/** Poster columns that fit the screen, and the width of one. */
export function usePosterGrid(): { columns: number; itemWidth: number } {
  const { width } = useWindowDimensions();
  const columns = width >= 600 ? 5 : 3;
  return { columns, itemWidth: Math.floor((width - 32 - GAP * (columns - 1)) / columns) };
}

type Props = {
  items: CatalogItem[];
  mediaType: MediaType;
  viewMode: ViewMode;
  onEndReached?: () => void;
  loadingMore?: boolean;
  footer?: React.ReactElement | null;
  /** Scrolls above the first row, such as a page's photos and controls. */
  header?: React.ReactElement | null;
  /** The system bar to clear, where no tab bar covers it. */
  bottomInset?: number;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
};

/** The paged results of search and of a "see all" page, as a grid or mosaic. */
export function CatalogList({ items, mediaType, viewMode, onEndReached, loadingMore, footer, header, bottomInset = 0, onScroll }: Props) {
  const colors = useColors();
  const { columns, itemWidth } = usePosterGrid();
  const typeOf = (item: CatalogItem): MediaType =>
    item.media_type === 'movie' || item.media_type === 'tv' ? item.media_type : mediaType;
  const keyOf = (item: CatalogItem) => `${typeOf(item)}-${item.id}`;
  const openItem = (item: CatalogItem) => router.push(routes.details(typeOf(item), item.id));

  const listFooter = (
    <View className="gap-4">
      {loadingMore ? <ActivityIndicator color={colors.primary} className="py-4" /> : null}
      {footer}
    </View>
  );

  if (viewMode === 'mosaic') {
    const rows = groupMosaicRows(items, keyOf);
    return (
      <LegendList
        key="mosaic"
        data={rows}
        numColumns={1}
        recycleItems={false}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(row: MosaicRow) => row.key}
        estimatedItemSize={260}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 + bottomInset }}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        onEndReached={onEndReached}
        onEndReachedThreshold={2}
        ListHeaderComponent={header}
        ListFooterComponent={listFooter}
        renderItem={({ item: row }: { item: MosaicRow }) => {
          if (row.kind === 'wide') {
            return (
              <View className="pb-3">
                <MosaicCard
                  item={row.item}
                  mediaType={typeOf(row.item)}
                  variant="wide"
                  height={MOSAIC_WIDE_HEIGHT}
                  onPress={() => openItem(row.item)}
                />
              </View>
            );
          }

          if (row.kind === 'pair') {
            return (
              <View className="flex-row gap-3 pb-3">
                {row.items.map((entry) => (
                  <View key={keyOf(entry)} className="flex-1">
                    <MosaicCard
                      item={entry}
                      mediaType={typeOf(entry)}
                      variant="compact"
                      height={MOSAIC_PAIR_HEIGHT}
                      onPress={() => openItem(entry)}
                    />
                  </View>
                ))}
              </View>
            );
          }

          const tallCard = (
            <View className="flex-1">
              <MosaicCard
                item={row.tall}
                mediaType={typeOf(row.tall)}
                variant="tall"
                onPress={() => openItem(row.tall)}
              />
            </View>
          );
          const stackedCards = (
            <View className="flex-1 gap-3">
              {row.stacked.map((entry) => (
                <MosaicCard
                  key={keyOf(entry)}
                  item={entry}
                  mediaType={typeOf(entry)}
                  variant="compact"
                  onPress={() => openItem(entry)}
                />
              ))}
            </View>
          );

          return (
            <View className="flex-row gap-3 pb-3" style={{ height: MOSAIC_SPLIT_HEIGHT + 12 }}>
              {row.kind === 'split-left' ? (
                <>
                  {tallCard}
                  {stackedCards}
                </>
              ) : (
                <>
                  {stackedCards}
                  {tallCard}
                </>
              )}
            </View>
          );
        }}
      />
    );
  }

  return (
    <LegendList
      key={`grid-${columns}`}
      data={items}
      numColumns={columns}
      recycleItems={false}
      keyboardShouldPersistTaps="handled"
      keyExtractor={keyOf}
      estimatedItemSize={itemWidth * 1.5 + 60}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 + bottomInset }}
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      onEndReached={onEndReached}
      onEndReachedThreshold={2}
      ListHeaderComponent={header}
      ListFooterComponent={listFooter}
      renderItem={({ item, index }: { item: CatalogItem; index: number }) => {
        const type = typeOf(item);
        const open = () => router.push(routes.details(type, item.id));
        const column = index % columns;
        const spread = column === 0 ? 'items-start' : column === columns - 1 ? 'items-end' : 'items-center';
        return (
          <View className={`w-full pb-4 ${spread}`}>
            <PosterCard
              width={itemWidth}
              title={titleOf(item)}
              posterUrl={tmdbImageUrl(item.poster_path)}
              subtitle={yearOf(item)}
              rating={item.vote_average}
              menu={menuTitle(item, type)}
              onPress={open}
            />
          </View>
        );
      }}
    />
  );
}
