import { useEffect, useState } from 'react';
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
import { CatalogList, usePosterGrid } from '@/shared/ui/catalog-list';
import { Button, Notice, SearchField, SegmentedControl } from '@/shared/ui/controls';
import { FilterSheet, FilterSortBar, type ViewMode } from '@/shared/ui/filter-sort-bar';
import { Screen } from '@/shared/ui/screen';
import { PosterGridSkeleton } from '@/shared/ui/skeleton/poster-skeletons';

import { ExtensionResults, useExtensionSearch } from '@/features/home/extension-results';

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

  const found = dedupeMedia(search.data?.pages.flat() ?? []).filter((i) => filter === 'all' || i.media_type === filter);
  const filterOptions = availableFilterOptions(found);
  const items = sortItems(filterItems(found, filters), sortBy, sortOrder);
  const filterCount = activeFilterCount(filters);
  const extensionRows = <ExtensionResults groups={extensions} />;

  return (
    <Screen title="Search" back={false}>
      <View className="gap-3 px-4 pb-2 pt-3">
        <SearchField value={text} onChangeText={setText} placeholder="Search movies and shows" accessibilityLabel="Search" />
        <SegmentedControl options={FILTERS} value={filter} onChange={setFilter} />
      </View>
      {query && found.length > 0 ? (
        <FilterSortBar
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={(field, order) => {
            setSortBy(field);
            setSortOrder(order);
          }}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          totalCount={items.length}
          filterCount={filterCount}
          onOpenFilters={() => setFiltersOpen(true)}
        />
      ) : null}

      {!query ? null : search.isLoading ? (
        <PosterGridSkeleton itemWidth={itemWidth} count={columns * 3} />
      ) : items.length > 0 ? (
        <CatalogList
          items={items}
          mediaType="movie"
          viewMode={viewMode}
          loadingMore={search.isFetchingNextPage}
          onEndReached={() => search.hasNextPage && !search.isFetchingNextPage && void search.fetchNextPage()}
          footer={extensionRows}
        />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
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
          ) : (
            <Text className="font-t3-regular text-sm text-foreground-muted">{`No results found for "${query}".`}</Text>
          )}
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
