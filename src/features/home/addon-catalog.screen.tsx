import { LegendList } from '@legendapp/list/react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { routes } from '@/shared/navigation/routes';
import { type AddonCatalogRef, type CatalogEntry, hasExtra, loadCatalog } from '@/shared/services/addons/catalog';
import { fetchAddonJson } from '@/shared/services/addons/load';
import { useColors } from '@/shared/theme/index';
import { usePosterGrid } from '@/shared/ui/catalog-list';
import { Button, Notice } from '@/shared/ui/controls';
import { PosterCard } from '@/shared/ui/poster-card';
import { Screen } from '@/shared/ui/screen';
import { PosterGridSkeleton } from '@/shared/ui/skeleton/poster-skeletons';

import { useAddons } from './use-addons';

const keyOf = (item: CatalogEntry) => `${item.type}:${item.id}`;

/** "See all" of one add-on catalog. */
export function AddonCatalogScreen({ addonId, type, catalogId, title }: { addonId: string; type: string; catalogId: string; title: string }) {
  const addons = useAddons();
  const addon = addons?.find((a) => a.id === addonId && a.enabled);
  const catalog = addon?.manifest?.catalogs.find((c) => c.type === type && c.id === catalogId);
  return (
    <Screen title={title}>
      {addon && catalog ? (
        <Grid addon={addon} catalog={catalog} />
      ) : addons ? (
        <View className="p-4">
          <Notice text="This add-on is not installed or switched off." />
        </View>
      ) : null}
    </Screen>
  );
}

function Grid({ addon, catalog }: AddonCatalogRef) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { columns, itemWidth } = usePosterGrid();
  const query = useInfiniteQuery({
    queryKey: ['addon-catalog-pages', addon.id, catalog.type, catalog.id],
    queryFn: ({ pageParam }) => loadCatalog(addon, catalog, pageParam ? [['skip', pageParam]] : [], fetchAddonJson),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      if (!hasExtra(catalog, 'skip') || last.count === 0) return undefined;
      // An add-on that ignores `skip` sends the same page again.
      const seen = new Set(pages.slice(0, -1).flatMap((page) => page.items.map(keyOf)));
      if (last.items.every((item) => seen.has(keyOf(item)))) return undefined;
      return pages.reduce((total, page) => total + page.count, 0);
    },
    retry: false,
  });
  const items = [...new Map(query.data?.pages.flatMap((page) => page.items).map((item) => [keyOf(item), item])).values()];

  if (query.isLoading) return <PosterGridSkeleton itemWidth={itemWidth} count={columns * 3} />;
  if (query.isError && items.length === 0) {
    return (
      <View className="gap-3 p-4">
        <Notice text={query.error.message} />
        <Button label="Try again" variant="secondary" onPress={() => void query.refetch()} />
      </View>
    );
  }
  return (
    <LegendList
      key={`grid-${columns}`}
      data={items}
      numColumns={columns}
      recycleItems={false}
      keyExtractor={keyOf}
      estimatedItemSize={itemWidth * 1.5 + 60}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 + insets.bottom }}
      showsVerticalScrollIndicator={false}
      onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
      onEndReachedThreshold={2}
      ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator color={colors.primary} className="py-4" /> : null}
      renderItem={({ item, index }: { item: CatalogEntry; index: number }) => {
        const column = index % columns;
        const spread = column === 0 ? 'items-start' : column === columns - 1 ? 'items-end' : 'items-center';
        return (
          <View className={`w-full pb-4 ${spread}`}>
            <PosterCard
              width={itemWidth}
              title={item.name}
              posterUrl={item.poster}
              subtitle={item.year}
              onPress={() => router.push(routes.addonTitle(addon.id, item.type, item.id, item.name))}
            />
          </View>
        );
      }}
    />
  );
}
