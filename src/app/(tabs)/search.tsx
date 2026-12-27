import { Button, Host } from '@expo/ui';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, Text, TextInput, View } from 'react-native';

import { MediaCard } from '@/components/MediaCard';
import { getPluginManager } from '@/features/plugins/platform';
import {
  SearchCoordinator,
  type SearchGroup,
  type SearchProviderTask,
} from '@/features/search/searchCoordinator';
import { cloudstreamSearch } from '@/features/sources/platform';
import { getTmdbApiKey } from '@/features/sources/pluginSettings';
import { TmdbClient } from '@/features/tmdb/tmdbClient';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const coordinatorRef = useRef<SearchCoordinator | null>(null);
  if (!coordinatorRef.current) {
    coordinatorRef.current = new SearchCoordinator((snapshot) => {
      setGroups(snapshot.groups);
    });
  }

  useEffect(() => () => coordinatorRef.current?.cancel(), []);

  const runSearch = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      coordinatorRef.current?.cancel();
      setHasSearched(false);
      setGroups([]);
      return;
    }
    setHasSearched(true);
    const manager = await getPluginManager();
    const apiKey = getTmdbApiKey(manager.store);
    const tasks: SearchProviderTask[] = [];

    if (apiKey) {
      const client = new TmdbClient({ apiKey });
      tasks.push({
        id: 'tmdb',
        label: 'TMDB',
        origin: 'tmdb',
        run: async (q) => ({ tmdbItems: await client.searchMulti(q) }),
      });
    }

    const csPlugins = manager
      .listInstalledPlugins()
      .filter((p) => p.origin === 'cloudstream' && p.enabled);

    for (const plugin of csPlugins) {
      tasks.push({
        id: plugin.id,
        label: plugin.name,
        origin: 'cloudstream',
        pluginId: plugin.id,
        run: async (q) => {
          const res = await cloudstreamSearch(plugin, q, 1);
          return { csItems: res.items };
        },
      });
    }

    if (tasks.length === 0) {
      setGroups([]);
      return;
    }
    await coordinatorRef.current!.search(trimmed, tasks);
  }, []);

  return (
    <View className="flex-1 bg-white">
      <View className="flex-row items-center gap-2 border-b border-slate-200 px-4 py-3">
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => void runSearch(query)}
          placeholder="Search movies, shows, or extensions"
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Search query"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900"
        />
        <Host matchContents>
          <Button label="Go" onPress={() => void runSearch(query)} />
        </Host>
      </View>

      <ScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 32 }}>
        {!hasSearched ? (
          <View className="items-center px-6 py-16">
            <Text className="text-center text-sm text-slate-600">
              Results from TMDB and enabled CloudStream extensions appear in separate groups as each
              provider responds.
            </Text>
          </View>
        ) : groups.length === 0 ? (
          <View className="items-center px-6 py-16">
            <Text className="text-center text-sm text-slate-600">
              No search providers are configured. Add a TMDB key in Settings or enable a CloudStream
              extension in Plugins.
            </Text>
          </View>
        ) : (
          groups.map((group) => (
            <View key={group.id} className="mt-5">
              <View className="mb-2 flex-row items-center justify-between px-4">
                <Text className="text-base font-bold text-slate-900">
                  {group.label}
                  <Text className="text-xs font-normal text-slate-500">
                    {` · ${group.origin}`}
                  </Text>
                </Text>
                {group.status === 'loading' ? (
                  <ActivityIndicator size="small" color="#0f172a" />
                ) : group.status === 'empty' ? (
                  <Text className="text-xs text-slate-500">No matches</Text>
                ) : group.status === 'error' ? (
                  <Text className="text-xs text-red-600">Failed</Text>
                ) : (
                  <Text className="text-xs text-slate-600">
                    {group.tmdbItems.length + group.csItems.length} found
                  </Text>
                )}
              </View>

              {group.status === 'error' && group.error ? (
                <Text className="px-4 text-xs text-red-700">{group.error}</Text>
              ) : null}

              {group.tmdbItems.length > 0 ? (
                <FlatList
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  data={group.tmdbItems}
                  keyExtractor={(item) => `${group.id}-t-${item.id}`}
                  contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
                  renderItem={({ item }) => (
                    <MediaCard
                      title={item.title}
                      subtitle={item.year ? `${item.mediaType} · ${item.year}` : item.mediaType}
                      posterUrl={item.posterUrl}
                      onPress={() =>
                        router.push({
                          pathname: '/details',
                          params: {
                            kind: 'tmdb',
                            id: String(item.id),
                            type: item.mediaType,
                            title: item.title,
                          },
                        })
                      }
                    />
                  )}
                />
              ) : null}

              {group.csItems.length > 0 ? (
                <FlatList
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  data={group.csItems}
                  keyExtractor={(item, idx) => `${group.id}-c-${idx}-${item.url}`}
                  contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
                  renderItem={({ item }) => (
                    <MediaCard
                      title={item.name}
                      subtitle={item.type ?? item.apiName}
                      posterUrl={item.posterUrl}
                      onPress={() =>
                        router.push({
                          pathname: '/details',
                          params: {
                            kind: 'cloudstream',
                            pluginId: group.pluginId ?? '',
                            url: item.url,
                            title: item.name,
                          },
                        })
                      }
                    />
                  )}
                />
              ) : null}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}
