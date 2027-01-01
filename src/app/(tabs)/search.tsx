import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { useInfiniteSearch } from '@/shared/services/metadata/hooks';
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
import { addRecentSearch } from '@/shared/state/use-recent-searches';
import { CatalogList, usePosterGrid } from '@/shared/ui/catalog-list';
import { Button, Notice, SearchField, SegmentedControl } from '@/shared/ui/controls';
import { FilterSheet, FilterSortBar, type ViewMode, ViewModeToggle } from '@/shared/ui/filter-sort-bar';
import { useNavBarInset, useNavBarScroll } from '@/shared/ui/nav-bar-state';
import { Screen } from '@/shared/ui/screen';
import { PosterGridSkeleton } from '@/shared/ui/skeleton/poster-skeletons';

import { ExtensionResults, useExtensionSearch } from '@/features/home/extension-results';
import { BrowseGenres, SearchIdle } from '@/features/search/search-idle';

type Filter = 'all' | 'movie' | 'tv';

const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['movie', 'Movies'],
  ['tv', 'TV Series'],
];

function useDebounced(value: string, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export default function SearchScreen() {
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), 350);
  const [filter, setFilter] = useState<Filter>('all');
  const [filters, setFilters] = useState<CatalogFilters>(EMPTY_CATALOG_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortBy, setSortBy] = useState<SortField>('default');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const search = useInfiniteSearch(query);
  const extensions = useExtensionSearch(query, filter);
  const { columns, itemWidth } = usePosterGrid();
  const navInset = useNavBarInset();
  const navScroll = useNavBarScroll();

  const found = dedupeMedia(search.data?.pages.flat() ?? []).filter((i) => filter === 'all' || i.media_type === filter);
  const filterOptions = availableFilterOptions(found);
  const items = sortItems(filterItems(found, filters), sortBy, sortOrder);
  const filterCount = activeFilterCount(filters);
  // A search is remembered on leaving the page with it, such as to open a result.
  // Through a ref: an effect that depended on the query would also save each pause in typing.
  const latestQuery = useRef(query);
  useEffect(() => {
    latestQuery.current = query;
  }, [query]);
  useFocusEffect(useCallback(() => () => addRecentSearch(latestQuery.current), []));
  const extensionRows = <ExtensionResults groups={extensions} />;

  return (
    <Screen title="Search" back={false}>
      {/* Above the search field while nothing is typed. Kept in its slot so the field is not remounted (and the keyboard dropped) when results replace it. */}
      {!query ? <BrowseGenres /> : null}
      <View className="gap-3 px-4 pb-2 pt-3">
        <SearchField value={text} onChangeText={setText} onClear={() => setText('')} placeholder="Search movies and shows" accessibilityLabel="Search" autoFocus
          onSubmitEditing={() => addRecentSearch(text)} />
        <SegmentedControl options={FILTERS} value={filter} onChange={setFilter} />
      </View>
      {query ? (
        <FilterSortBar
          toggle
          trailing={<ViewModeToggle value={viewMode} onChange={setViewMode} />}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={(field, order) => {
            setSortBy(field);
            setSortOrder(order);
          }}
          totalCount={search.isLoading ? undefined : items.length}
          filterCount={filterCount}
          onOpenFilters={found.length > 0 ? () => setFiltersOpen(true) : undefined}
        />
      ) : null}

      {!query ? (
        <SearchIdle onPick={setText} bottomInset={navInset} onScroll={navScroll} />
      ) : search.isLoading ? (
        <PosterGridSkeleton itemWidth={itemWidth} count={columns * 3} />
      ) : items.length > 0 ? (
        <CatalogList
          items={items}
          mediaType="movie"
          viewMode={viewMode}
          loadingMore={search.isFetchingNextPage}
          onEndReached={() => search.hasNextPage && !search.isFetchingNextPage && void search.fetchNextPage()}
          footer={extensionRows}
          bottomInset={navInset}
          onScroll={navScroll}
        />
      ) : (
        <ScrollView onScroll={navScroll} contentContainerStyle={{ padding: 16, paddingBottom: 16 + navInset, gap: 16 }} keyboardShouldPersistTaps="handled">
          {search.isError ? (
            <>
              <Notice text={search.error.message} />
              <Button label="Try again" variant="secondary" onPress={() => void search.refetch()} />
            </>
          ) : found.length > 0 && filterCount > 0 ? (
            <View className="items-start gap-3">
              <Text className="font-t3-regular text-sm text-foreground-muted">No results match your active filters.</Text>
              <Button label="Reset filters" variant="secondary" onPress={() => setFilters(EMPTY_CATALOG_FILTERS)} />
            </View>
          ) : extensions.length === 0 ? (
            <Text className="font-t3-regular text-sm text-foreground-muted">{`No results found for "${query}".`}</Text>
          ) : null}
          {extensionRows}
        </ScrollView>
      )}

      {filtersOpen ? (
        <FilterSheet
          filters={filters}
          options={filterOptions}
          resultCount={items.length}
          onChange={setFilters}
          onClose={() => setFiltersOpen(false)}
        />
      ) : null}
    </Screen>
  );
}
