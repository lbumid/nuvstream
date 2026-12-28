import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { CatalogItem, MediaType } from '@/shared/services/metadata/catalog.types';
import { type SectionId, useInfiniteSection } from '@/shared/services/metadata/hooks';
import { dedupeMedia, type SortField, type SortOrder, sortItems } from '@/shared/services/metadata/metadata.utils';
import { useListsStore } from '@/shared/state/use-lists-store';
import { CatalogList, usePosterGrid } from '@/shared/ui/catalog-list';
import { Button, Notice } from '@/shared/ui/controls';
import { FilterSortBar, type ViewMode } from '@/shared/ui/filter-sort-bar';
import { Screen } from '@/shared/ui/screen';
import { PosterGridSkeleton } from '@/shared/ui/skeleton/poster-skeletons';
import { useColors } from '@/shared/ui/theme';

/** "See all" of a Home row (`movie` or `tv`), or a saved list (`list`). */
export default function CatalogRoute() {
  const { type, id, title } = useLocalSearchParams<{ type: string; id: string; title?: string }>();
  if (type === 'list') return <SavedList listId={id} title={title ?? 'List'} />;
  const section: SectionId = id === 'trending' || id === 'topRated' ? id : 'popular';
  return <Section section={section} mediaType={type === 'tv' ? 'tv' : 'movie'} title={title ?? 'Browse'} />;
}

function Section({ section, mediaType, title }: { section: SectionId; mediaType: MediaType; title: string }) {
  const query = useInfiniteSection(section, mediaType);
  const { itemWidth } = usePosterGrid();
  const items = dedupeMedia(query.data?.pages.flat() ?? []);
  return (
    <Page title={title} subtitle="TMDB Catalog" items={items} mediaType={mediaType}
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

function SavedList({ listId, title }: { listId: string; title: string }) {
  const { lists, load } = useListsStore();
  useEffect(() => void load(), [load]);
  const items: CatalogItem[] = (lists.find((l) => l.id === listId)?.items ?? []).map((item) => ({
    id: item.titleId,
    media_type: item.mediaType,
    title: item.title,
    poster_path: item.posterPath,
    backdrop_path: null,
  }));
  return <Page title={title} subtitle="Saved list" items={items} mediaType="movie" />;
}

type PageProps = {
  title: string;
  subtitle: string;
  items: CatalogItem[];
  mediaType: MediaType;
  loading?: boolean;
  loadingMore?: boolean;
  onEndReached?: () => void;
  skeleton?: React.ReactElement;
  error?: React.ReactElement | null;
};

function Page({ title, subtitle, items, mediaType, loading, loadingMore, onEndReached, skeleton, error }: PageProps) {
  const colors = useColors();
  const [sortBy, setSortBy] = useState<SortField>('default');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  return (
    <Screen>
      <View className="px-4 pb-2 pt-2">
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          className="mb-3 h-10 w-10 items-center justify-center rounded-full bg-grouped-card active:opacity-80"
        >
          <ChevronLeft size={22} color={colors.foreground} />
        </Pressable>
        <Text className="font-t3-bold text-[30px] text-foreground">{title}</Text>
        <Text className="mt-0.5 font-t3-regular text-xs text-foreground-muted">{subtitle}</Text>
      </View>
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
      {loading ? (
        skeleton
      ) : error ? (
        error
      ) : items.length === 0 ? (
        <Text className="p-6 text-center font-t3-regular text-sm text-foreground-muted">Nothing here yet.</Text>
      ) : (
        <CatalogList
          items={sortItems(items, sortBy, sortOrder)}
          mediaType={mediaType}
          viewMode={viewMode}
          onEndReached={onEndReached}
          loadingMore={loadingMore}
        />
      )}
    </Screen>
  );
}
