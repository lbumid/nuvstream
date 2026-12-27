import { Button, Host } from '@expo/ui';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, Text, View } from 'react-native';

import { MediaCard } from '@/components/MediaCard';
import { getPluginManager } from '@/features/plugins/platform';
import { getTmdbApiKey } from '@/features/sources/pluginSettings';
import { TmdbClient } from '@/features/tmdb/tmdbClient';
import type { TmdbSummary } from '@/features/tmdb/types';

export default function DiscoverScreen() {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [movies, setMovies] = useState<TmdbSummary[]>([]);
  const [shows, setShows] = useState<TmdbSummary[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const manager = await getPluginManager();
      const apiKey = getTmdbApiKey(manager.store);
      if (!apiKey) {
        setHasKey(false);
        setMovies([]);
        setShows([]);
        return;
      }
      setHasKey(true);
      const client = new TmdbClient({ apiKey });
      const [movieList, tvList] = await Promise.all([
        client.trending('movie'),
        client.trending('tv'),
      ]);
      setMovies(movieList);
      setShows(tvList);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const openTmdb = (item: TmdbSummary) => {
    router.push({
      pathname: '/details',
      params: { kind: 'tmdb', id: String(item.id), type: item.mediaType, title: item.title },
    });
  };

  return (
    <ScrollView className="flex-1 bg-white" contentContainerStyle={{ paddingBottom: 32 }}>
      <View className="flex-row items-center justify-between border-b border-slate-200 px-4 py-3">
        <Text className="text-sm text-slate-600">Browse trending titles or search extensions</Text>
        <Host matchContents>
          <Button label="Search" variant="outlined" onPress={() => router.push('/(tabs)/search')} />
        </Host>
      </View>

      {loading ? (
        <View className="items-center justify-center py-16">
          <ActivityIndicator size="large" color="#0f172a" />
          <Text className="mt-3 text-sm text-slate-600">Loading Discover…</Text>
        </View>
      ) : hasKey === false ? (
        <View className="m-4 rounded-xl border border-slate-200 bg-slate-50 p-5">
          <Text className="text-base font-semibold text-slate-900">Add a TMDB API key</Text>
          <Text className="mt-2 text-sm leading-5 text-slate-600">
            TMDB powers Discover, search, and episode lists. You can still browse CloudStream
            extensions without a key.
          </Text>
          <View className="mt-4 flex-row gap-3">
            <Host matchContents>
              <Button label="Open Settings" onPress={() => router.push('/(tabs)/settings')} />
            </Host>
            <Host matchContents>
              <Button
                label="Browse Extensions"
                variant="outlined"
                onPress={() => router.push('/(tabs)/extensions')}
              />
            </Host>
          </View>
        </View>
      ) : error ? (
        <View className="m-4 rounded-xl border border-red-200 bg-red-50 p-4">
          <Text className="text-sm font-medium text-red-800">{error}</Text>
          <View className="mt-3 self-start">
            <Host matchContents>
              <Button label="Retry" variant="outlined" onPress={load} />
            </Host>
          </View>
        </View>
      ) : movies.length === 0 && shows.length === 0 ? (
        <View className="items-center py-16">
          <Text className="text-sm text-slate-600">No trending titles returned.</Text>
        </View>
      ) : (
        <>
          {movies.length > 0 ? (
            <View className="mt-5">
              <Text className="mb-3 px-4 text-lg font-bold text-slate-900">Trending Movies</Text>
              <FlatList
                horizontal
                showsHorizontalScrollIndicator={false}
                data={movies}
                keyExtractor={(item) => `m-${item.id}`}
                contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
                renderItem={({ item }) => (
                  <MediaCard
                    title={item.title}
                    subtitle={item.year ? String(item.year) : 'Movie'}
                    posterUrl={item.posterUrl}
                    onPress={() => openTmdb(item)}
                  />
                )}
              />
            </View>
          ) : null}

          {shows.length > 0 ? (
            <View className="mt-6">
              <Text className="mb-3 px-4 text-lg font-bold text-slate-900">Trending TV Shows</Text>
              <FlatList
                horizontal
                showsHorizontalScrollIndicator={false}
                data={shows}
                keyExtractor={(item) => `t-${item.id}`}
                contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
                renderItem={({ item }) => (
                  <MediaCard
                    title={item.title}
                    subtitle={item.year ? String(item.year) : 'TV'}
                    posterUrl={item.posterUrl}
                    onPress={() => openTmdb(item)}
                  />
                )}
              />
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
