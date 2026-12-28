import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Text, useWindowDimensions, View } from 'react-native';

import { UpdateCard } from '@/components/AppUpdate';
import { MediaCard } from '@/components/MediaCard';
import { ProfileHeaderButton } from '@/components/ProfileButton';
import { Screen } from '@/components/Screen';
import { Button, Notice, SearchField, SegmentedControl } from '@/components/ui';
import { normalizeCloudstreamType } from '@/features/matching/matcher';
import { getPluginManager } from '@/features/plugins/platform';
import { SearchCoordinator, type SearchGroup } from '@/features/search/searchCoordinator';
import { cloudstreamSearch } from '@/features/sources/platform';
import { getTmdbApiKey } from '@/features/sources/pluginSettings';
import { TmdbClient } from '@/features/tmdb/tmdbClient';
import type { TmdbSummary } from '@/features/tmdb/types';
import { useColors } from '@/theme';

type Filter = 'all' | 'movie' | 'tv';

const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['movie', 'Movies'],
  ['tv', 'TV Series'],
];

export default function HomeScreen() {
  const colors = useColors();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<TmdbSummary[]>([]);
  const [extensionGroups, setExtensionGroups] = useState<SearchGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const page = useRef(1);
  const request = useRef(0);
  const coordinator = useRef<SearchCoordinator | null>(null);
  coordinator.current ??= new SearchCoordinator((snapshot) => setExtensionGroups(snapshot.groups));

  const { width } = useWindowDimensions();
  const columns = width >= 600 ? 5 : 3;
  const cardWidth = Math.floor((width - 16 * 2 - 10 * (columns - 1)) / columns);

  const load = useCallback(
    async (nextPage: number) => {
      const id = ++request.current;
      setLoading(true);
      setError(null);
      try {
        const manager = await getPluginManager();
        const apiKey = getTmdbApiKey(manager.store);
        if (!apiKey) throw new Error('Add a TMDB API key in Settings.');
        const client = new TmdbClient({ apiKey });
        const text = query.trim();
        const found = text ? await client.searchMulti(text, nextPage) : await client.trending(filter, nextPage);
        const results = filter === 'all' ? found : found.filter((i) => i.mediaType === filter);
        if (id !== request.current) return;
        page.current = nextPage;
        setItems((old) => {
          if (nextPage === 1) return results;
          const seen = new Set(old.map((i) => `${i.mediaType}:${i.id}`));
          return [...old, ...results.filter((i) => !seen.has(`${i.mediaType}:${i.id}`))];
        });
      } catch (err) {
        if (id === request.current) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [query, filter],
  );

  // Waits until typing pauses before searching.
  useEffect(() => {
    const timer = setTimeout(() => void load(1), query.trim() ? 400 : 0);
    return () => clearTimeout(timer);
  }, [load, query]);

  // CloudStream extensions have titles that TMDB does not list.
  useEffect(() => {
    const search = coordinator.current!;
    const timer = setTimeout(async () => {
      const manager = await getPluginManager();
      const plugins = manager.listInstalledPlugins().filter((p) => p.enabled && p.origin === 'cloudstream');
      await search.search(
        query,
        plugins.map((plugin) => ({
          id: plugin.id,
          label: plugin.name,
          origin: 'cloudstream',
          pluginId: plugin.id,
          run: async (text) => ({ csItems: (await cloudstreamSearch(plugin, text)).items }),
        })),
      );
    }, 600);
    return () => {
      clearTimeout(timer);
      search.cancel();
    };
  }, [query]);

  const extensionRows = extensionGroups
    .map((group) => ({
      ...group,
      csItems: group.csItems.filter((i) => {
        const type = normalizeCloudstreamType(i.type);
        return filter === 'all' || type === null || type === filter;
      }),
    }))
    .filter((group) => group.csItems.length > 0);

  return (
    <Screen title="Nuvstream" back={false}>
      <View className="gap-3 px-4 pb-3 pt-3">
        <View className="flex-row items-center gap-2">
          <View className="flex-1">
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder="Search movies and TV series"
              accessibilityLabel="Search"
            />
          </View>
          <ProfileHeaderButton />
        </View>
        <SegmentedControl options={FILTERS} value={filter} onChange={setFilter} />
        <UpdateCard />
      </View>

      <FlatList
        key={columns}
        data={items}
        numColumns={columns}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => `${item.mediaType}:${item.id}`}
        columnWrapperStyle={{ gap: 10 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 14 }}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (!loading && !error && items.length > 0 && page.current < 20) void load(page.current + 1);
        }}
        renderItem={({ item }) => (
          <MediaCard
            width={cardWidth}
            title={item.title}
            subtitle={[item.mediaType === 'tv' ? 'TV' : 'Movie', item.year].filter(Boolean).join(' · ')}
            posterUrl={item.posterUrl}
            onPress={() =>
              router.push({
                pathname: '/details',
                params: { kind: 'tmdb', id: String(item.id), type: item.mediaType, title: item.title },
              })
            }
          />
        )}
        ListHeaderComponent={
          error ? (
            <View className="gap-2">
              <Notice text={error} />
              <Button label="Retry" variant="secondary" onPress={() => void load(1)} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          !loading && !error ? <Text className="font-t3-regular py-8 text-center text-foreground-muted">No titles found.</Text> : undefined
        }
        ListFooterComponent={
          <View className="gap-4">
            {loading ? <ActivityIndicator size="large" color={colors.primary} className="py-6" /> : null}
            {extensionRows.map((group) => (
              <View key={group.id}>
                <Text className="mb-2 text-base font-t3-bold text-foreground">{`From ${group.label}`}</Text>
                <FlatList
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  data={group.csItems}
                  keyExtractor={(item, i) => `${i}:${item.url}`}
                  contentContainerStyle={{ gap: 10 }}
                  renderItem={({ item }) => (
                    <MediaCard
                      width={cardWidth}
                      title={item.name}
                      subtitle={item.type}
                      posterUrl={item.posterUrl}
                      onPress={() =>
                        router.push({
                          pathname: '/details',
                          params: { kind: 'cloudstream', pluginId: group.pluginId!, url: item.url, title: item.name },
                        })
                      }
                    />
                  )}
                />
              </View>
            ))}
          </View>
        }
      />
    </Screen>
  );
}
