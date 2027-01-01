import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddonCatalogScreen } from '@/features/home/addon-catalog.screen';
import { routes } from '@/shared/navigation/routes';
import { FAVORITES_ID, WATCH_LATER_ID } from '@/shared/services/library/lists.repository';
import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { BROWSE_GENRES } from '@/shared/services/metadata/genres';
import { type SectionId, useInfiniteGenre, useInfiniteSection } from '@/shared/services/metadata/hooks';
import {
  activeFilterCount,
  availableFilterOptions,
  type CatalogFilters,
  dedupeMedia,
  EMPTY_CATALOG_FILTERS,
  filterItems,
  type SortField,
  type SortOrder,
  sortItems,
} from '@/shared/services/metadata/metadata.utils';
import { useListsStore } from '@/shared/state/use-lists-store';
import { useColors } from '@/shared/theme/index';
import { CatalogList, usePosterGrid } from '@/shared/ui/catalog-list';
import { Button, Notice } from '@/shared/ui/controls';
import { FilterSheet, FilterSortBar, type ViewMode, ViewModeToggle } from '@/shared/ui/filter-sort-bar';
import { ArrowUpDownIcon } from '@/shared/ui/icons';
import { Screen } from '@/shared/ui/screen';
import { PosterGridSkeleton } from '@/shared/ui/skeleton/poster-skeletons';
import { SwipeableListItem } from '@/shared/ui/swipeable-list-item';
import { Pressable } from '@/shared/ui/pressable';

/** "See all" of a Home row (`movie` or `tv`) or of an add-on's catalog (`addon`), a genre from Search (`genre`), or a saved list (`list`). */
export default function CatalogRoute() {
  const { type, id, title, catalogType, catalogId } = useLocalSearchParams<{
    type: string;
    id: string;
    title?: string;
    catalogType?: string;
    catalogId?: string;
  }>();
  if (type === 'addon') {
    return <AddonCatalogScreen addonId={id} type={catalogType ?? ''} catalogId={catalogId ?? ''} title={title ?? 'Catalog'} />;
  }
  if (type === 'list') return <SavedList listId={id} title={title ?? 'List'} />;
  if (type === 'genre') return <Genre id={id} />;
  const section: SectionId = id === 'trending' || id === 'topRated' ? id : 'popular';
  return <Section section={section} mediaType={type === 'tv' ? 'tv' : 'movie'} title={title ?? 'Browse'} />;
}

function Section({ section, mediaType, title }: { section: SectionId; mediaType: MediaType; title: string }) {
  const query = useInfiniteSection(section, mediaType);
  const { itemWidth } = usePosterGrid();
  const items = dedupeMedia(query.data?.pages.flat() ?? []);
  return (
    <Page title={title} items={items} mediaType={mediaType}
      loading={query.isLoading} loadingMore={query.isFetchingNextPage}
      onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
      skeleton={<PosterGridSkeleton itemWidth={itemWidth} count={12} />}
      error={
        query.isError && items.length === 0 ? (
          <View className="gap-3 p-4">
            <Notice text={query.error.message} />
            <Button label="Try again" variant="secondary" onPress={() => void query.refetch()} />
          </View>
        ) : null
      }
    />
  );
}

function Genre({ id }: { id: string }) {
  const genre = BROWSE_GENRES.find((g) => g.id === id) ?? BROWSE_GENRES[0];
  const query = useInfiniteGenre(genre);
  const { itemWidth } = usePosterGrid();
  const items = dedupeMedia(query.data?.pages.flat() ?? []);
  return (
    <Page title={genre.label} items={items} mediaType="movie"
      showMediaTypeFilter={!!genre.tv}
      loading={query.isLoading} loadingMore={query.isFetchingNextPage}
      onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
      skeleton={<PosterGridSkeleton itemWidth={itemWidth} count={12} />}
      error={
        query.isError && items.length === 0 ? (
          <View className="gap-3 p-4">
            <Notice text={query.error.message} />
            <Button label="Try again" variant="secondary" onPress={() => void query.refetch()} />
          </View>
        ) : null
      }
    />
  );
}

type SavedListFilter = 'all' | 'tv' | 'movie';
type SavedListSort = 'recent' | 'oldest' | 'title';

const LIST_FILTERS: [SavedListFilter, string][] = [
  ['all', 'All'],
  ['tv', 'Shows'],
  ['movie', 'Movies'],
];
const LIST_SORT_LABELS: Record<SavedListSort, string> = {
  recent: 'Recent',
  oldest: 'Oldest',
  title: 'Title',
};
const LIST_SORT_ORDER: SavedListSort[] = ['recent', 'oldest', 'title'];

function SavedList({ listId, title }: { listId: string; title: string }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { lists, load, setMember } = useListsStore();
  const [filter, setFilter] = useState<SavedListFilter>('all');
  const [sort, setSort] = useState<SavedListSort>('recent');
  const [hintDismissed, setHintDismissed] = useState(false);

  useFocusEffect(useCallback(() => void load(), [load]));

  const currentList = lists.find((l) => l.id === listId);
  const shown = useMemo(() => {
    const raw = currentList?.items ?? [];
    const filtered = raw.filter((item) => filter === 'all' || item.mediaType === filter);
    const ordered = [...filtered];
    if (sort === 'oldest') ordered.reverse();
    else if (sort === 'title') ordered.sort((a, b) => a.title.localeCompare(b.title));
    return ordered;
  }, [currentList, filter, sort]);

  const cycleSort = () => {
    const next = LIST_SORT_ORDER[(LIST_SORT_ORDER.indexOf(sort) + 1) % LIST_SORT_ORDER.length]!;
    setSort(next);
  };

  return (
    <Screen title={currentList?.name ?? title}>
      <View className="flex-1">
        <View className="flex-row items-center gap-2 px-4 pt-3">
          <View className="rounded-md bg-grouped-card px-2 py-0.5">
            <Text className="font-t3-bold text-[10px] tracking-wide text-foreground-muted">
              {listId === WATCH_LATER_ID ? 'DEFAULT' : listId === FAVORITES_ID ? 'FAVORITES' : 'CUSTOM'}
            </Text>
          </View>
          <View className="rounded-md bg-update px-2 py-0.5">
            <Text className="font-t3-bold text-[10px] tracking-wide text-primary-text">NUMBERED</Text>
          </View>
        </View>

        <View className="flex-row items-center justify-between gap-2 px-4 py-3">
          <View className="flex-row items-center gap-2">
            {LIST_FILTERS.map(([key, label]) => {
              const active = filter === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setFilter(key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={active ? { backgroundColor: colors.primary } : undefined}
                  className={`rounded-full px-3.5 py-1.5 active:opacity-80 ${active ? '' : 'border border-border bg-grouped-card'}`}
                >
                  <Text
                    className="font-t3-bold text-xs"
                    style={{ color: active ? colors.primaryForeground : colors.foreground }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={cycleSort}
            accessibilityRole="button"
            accessibilityLabel={`Sort items, currently ${LIST_SORT_LABELS[sort]}`}
            className="flex-row items-center gap-1.5 rounded-full border border-border bg-grouped-card px-3 py-1.5 active:opacity-80"
          >
            <ArrowUpDownIcon size={12} color={colors.foreground} />
            <Text className="font-t3-medium text-xs text-foreground">{LIST_SORT_LABELS[sort]}</Text>
          </Pressable>
        </View>

        {(currentList?.items.length ?? 0) === 0 ? (
          <Text className="p-6 text-center font-t3-regular text-sm text-foreground-muted">Nothing in this list yet.</Text>
        ) : shown.length === 0 ? (
          <View className="items-center gap-3 p-6">
            <Text className="text-center font-t3-regular text-sm text-foreground-muted">
              No titles match this filter.
            </Text>
            <Button label="Show all" variant="secondary" onPress={() => setFilter('all')} />
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 88 + insets.bottom, gap: 10 }}
            showsVerticalScrollIndicator={false}
          >
            {shown.map((item, idx) => (
              <SwipeableListItem
                key={`${item.mediaType}-${item.titleId}`}
                item={item}
                rank={idx + 1}
                onPress={() => router.push(routes.details(item.mediaType, item.titleId))}
                onRemove={() => void setMember(listId, item, false)}
              />
            ))}
          </ScrollView>
        )}

        {shown.length > 0 && !hintDismissed ? (
          <Pressable
            onPress={() => setHintDismissed(true)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss swipe hint"
            style={{ position: 'absolute', left: 16, right: 16, bottom: 16 + insets.bottom }}
            className="rounded-2xl border border-border bg-card px-4 py-3 active:opacity-85"
          >
            <Text className="text-center font-t3-medium text-xs text-foreground">Swipe left on a title to remove it</Text>
          </Pressable>
        ) : null}
      </View>
    </Screen>
  );
}

type PageProps = {
  title: string;
  items: CatalogItem[];
  mediaType: MediaType;
  showMediaTypeFilter?: boolean;
  loading?: boolean;
  loadingMore?: boolean;
  onEndReached?: () => void;
  skeleton?: React.ReactElement;
  error?: React.ReactElement | null;
};

function Page({
  title,
  items,
  mediaType,
  showMediaTypeFilter = false,
  loading,
  loadingMore,
  onEndReached,
  skeleton,
  error,
}: PageProps) {
  const [sortBy, setSortBy] = useState<SortField>('default');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [filters, setFilters] = useState<CatalogFilters>(
    showMediaTypeFilter ? { ...EMPTY_CATALOG_FILTERS, mediaType: 'all' } : EMPTY_CATALOG_FILTERS,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const insets = useSafeAreaInsets();

  const filterOptions = availableFilterOptions(items);
  const filterCount = activeFilterCount(filters, showMediaTypeFilter);
  const shown = sortItems(filterItems(items, filters), sortBy, sortOrder);
  const resetFilters = () =>
    setFilters(showMediaTypeFilter ? { ...EMPTY_CATALOG_FILTERS, mediaType: 'all' } : EMPTY_CATALOG_FILTERS);

  return (
    <Screen title={title}>
      <FilterSortBar
        toggle
        trailing={<ViewModeToggle value={viewMode} onChange={setViewMode} />}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(field, order) => {
          setSortBy(field);
          setSortOrder(order);
        }}
        totalCount={shown.length}
        filterCount={filterCount}
        onOpenFilters={() => setFiltersOpen(true)}
      />
      {loading ? (
        skeleton
      ) : error ? (
        error
      ) : items.length === 0 ? (
        <Text className="p-6 text-center font-t3-regular text-sm text-foreground-muted">Nothing here yet.</Text>
      ) : shown.length === 0 ? (
        <View className="items-center gap-3 p-6">
          <Text className="text-center font-t3-regular text-sm text-foreground-muted">
            No titles match your active filters.
          </Text>
          <Button label="Reset filters" variant="secondary" onPress={resetFilters} />
        </View>
      ) : (
        <CatalogList
          items={shown}
          mediaType={mediaType}
          viewMode={viewMode}
          onEndReached={onEndReached}
          loadingMore={loadingMore}
          bottomInset={insets.bottom}
        />
      )}
      {filtersOpen ? (
        <FilterSheet
          filters={filters}
          options={filterOptions}
          resultCount={shown.length}
          showMediaType={showMediaTypeFilter}
          onChange={setFilters}
          onClose={() => setFiltersOpen(false)}
        />
      ) : null}
    </Screen>
  );
}
