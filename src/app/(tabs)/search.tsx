import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { useInfiniteSearch } from '@/shared/services/metadata/hooks';
import { dedupeMedia, type SortField, type SortOrder, sortItems } from '@/shared/services/metadata/metadata.utils';
import { CatalogList, usePosterGrid } from '@/shared/ui/catalog-list';
import { Button, Notice, SearchField, SegmentedControl } from '@/shared/ui/controls';
import { FilterSortBar, type ViewMode } from '@/shared/ui/filter-sort-bar';
import { Screen } from '@/shared/ui/screen';
import { PosterGridSkeleton } from '@/shared/ui/skeleton/poster-skeletons';

import { ExtensionResults, useExtensionSearch } from './_components/extension-results';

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
  const [sortBy, setSortBy] = useState<SortField>('default');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const search = useInfiniteSearch(query);
  const extensions = useExtensionSearch(query, filter);
  const { columns, itemWidth } = usePosterGrid();

  const found = dedupeMedia(search.data?.pages.flat() ?? []).filter((i) => filter === 'all' || i.media_type === filter);
  const items = sortItems(found, sortBy, sortOrder);
  const extensionRows = <ExtensionResults groups={extensions} />;

  return (
    <Screen title="Search" back={false}>
      <View className="gap-3 px-4 pb-2 pt-3">
        <SearchField value={text} onChangeText={setText} placeholder="Search movies and shows" accessibilityLabel="Search" />
        <SegmentedControl options={FILTERS} value={filter} onChange={setFilter} />
      </View>
      {query && items.length > 0 ? (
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
          ) : (
            <Text className="font-t3-regular text-sm text-foreground-muted">{`No results found for "${query}".`}</Text>
          )}
          {extensionRows}
        </ScrollView>
      )}
    </Screen>
  );
}
