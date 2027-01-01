import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { routes } from '@/shared/navigation/routes';
import type { MediaType } from '@/shared/services/metadata/catalog.types';
import { useCompany, useInfiniteCompanyTitles } from '@/shared/services/metadata/hooks';
import { dedupeMedia, type SortField, type SortOrder, sortItems } from '@/shared/services/metadata/metadata.utils';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { CatalogList, usePosterGrid } from '@/shared/ui/catalog-list';
import { Button, Notice, SegmentedControl } from '@/shared/ui/controls';
import { FilterSortBar, type ViewMode, ViewModeToggle } from '@/shared/ui/filter-sort-bar';
import { Screen } from '@/shared/ui/screen';
import { PosterGridSkeleton } from '@/shared/ui/skeleton/poster-skeletons';
import { Pressable } from '@/shared/ui/pressable';

const TYPE_OPTIONS: [MediaType, string][] = [
  ['movie', 'Movies'],
  ['tv', 'TV Series'],
];

/** Production studio details page: logo, info, parent company, homepage, and browsable Movies/TV catalog. */
export default function CompanyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const companyId = Number(id);
  const [mediaType, setMediaType] = useState<MediaType>('movie');
  const [sortBy, setSortBy] = useState<SortField>('default');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const insets = useSafeAreaInsets();
  const { columns, itemWidth } = usePosterGrid();

  const company = useCompany(companyId);
  const titles = useInfiniteCompanyTitles(companyId, mediaType);
  const items = sortItems(dedupeMedia(titles.data?.pages.flat() ?? []), sortBy, sortOrder);
  const info = company.data;
  const logo = tmdbImageUrl(info?.logo_path, 'w300');
  const metaParts = [info?.headquarters, info?.origin_country].filter((p): p is string => Boolean(p?.trim()));

  return (
    <Screen title={info?.name ?? 'Production'}>
      <View className="flex-1">
        <View className="gap-3 px-4 pb-3 pt-4">
          {company.isError ? (
            <Notice text={company.error.message} />
          ) : (
            <View className="flex-row items-center gap-4">
              <View className="h-[68px] w-[112px] items-center justify-center rounded-2xl border border-border bg-white/95 p-2.5">
                {logo ? (
                  <Image source={logo} contentFit="contain" style={{ width: '100%', height: '100%' }} />
                ) : (
                  <Text numberOfLines={2} className="text-center font-t3-bold text-xs text-zinc-900">
                    {info?.name ?? 'Studio'}
                  </Text>
                )}
              </View>
              <View className="flex-1 gap-1">
                <Text className="font-t3-bold text-lg text-foreground" numberOfLines={2}>
                  {info?.name ?? 'Loading…'}
                </Text>
                {metaParts.length > 0 ? (
                  <Text className="font-t3-regular text-xs text-foreground-muted">{metaParts.join(' · ')}</Text>
                ) : null}
                {info?.parent_company ? (
                  <Pressable
                    onPress={() => router.push(routes.company(info.parent_company!.id))}
                    className="self-start active:opacity-70"
                  >
                    <Text className="font-t3-medium text-xs text-primary-text">
                      {`Part of ${info.parent_company.name}`}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          )}

          {info?.description ? (
            <Text className="font-t3-regular text-sm leading-5 text-foreground-muted">{info.description}</Text>
          ) : null}

          {info?.homepage ? (
            <View className="self-start">
              <Button
                label="Visit website"
                variant="secondary"
                onPress={() => void WebBrowser.openBrowserAsync(info.homepage!)}
              />
            </View>
          ) : null}

          <SegmentedControl options={TYPE_OPTIONS} value={mediaType} onChange={setMediaType} />
        </View>

        {titles.isLoading ? (
          <PosterGridSkeleton itemWidth={itemWidth} count={columns * 3} />
        ) : titles.isError && items.length === 0 ? (
          <View className="gap-3 p-4">
            <Notice text={titles.error.message} />
            <Button label="Try again" variant="secondary" onPress={() => void titles.refetch()} />
          </View>
        ) : items.length === 0 ? (
          <Text className="p-6 text-center font-t3-regular text-sm text-foreground-muted">
            {`No ${mediaType === 'tv' ? 'TV series' : 'movies'} found for this studio.`}
          </Text>
        ) : (
          <>
            <FilterSortBar
                toggle
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSortChange={(field, order) => {
                  setSortBy(field);
                  setSortOrder(order);
                }}
                totalCount={items.length}
                trailing={<ViewModeToggle value={viewMode} onChange={setViewMode} />}
              />
              <CatalogList
                items={items}
                mediaType={mediaType}
                viewMode={viewMode}
                loadingMore={titles.isFetchingNextPage}
                onEndReached={() => titles.hasNextPage && !titles.isFetchingNextPage && void titles.fetchNextPage()}
                bottomInset={insets.bottom}
              />
          </>
        )}
      </View>
    </Screen>
  );
}
