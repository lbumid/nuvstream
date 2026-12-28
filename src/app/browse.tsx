import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, Text, View } from 'react-native';

import { PosterCard } from '@/shared/ui/poster-card';
import { Button, Input } from '@/shared/ui/controls';
import { useColors } from '@/shared/ui/theme';
import { getPluginManager } from '@/shared/services/plugins/platform';
import type { InstalledPlugin } from '@/shared/services/plugins/types';
import { cloudstreamHome, cloudstreamSearch } from '@/shared/services/sources/platform';
import type { CloudstreamHomeSection } from '@/shared/services/sources/types';

export default function BrowseScreen() {
  const colors = useColors();
  const { pluginId } = useLocalSearchParams<{ pluginId: string }>();
  const [selected, setSelected] = useState<InstalledPlugin | null>(null);
  const [sections, setSections] = useState<CloudstreamHomeSection[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const loadHome = useCallback(async (plugin: InstalledPlugin) => {
    setSelected(plugin);
    setLoading(true);
    setError(null);
    try {
      const home = await cloudstreamHome(plugin, 1);
      setSections(home.sections);
    } catch (err) {
      setSections([]);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    getPluginManager()
      .then((manager) => {
        const plugin = manager.listInstalledPlugins().find((p) => p.id === pluginId);
        if (plugin) void loadHome(plugin);
        else setError('This extension is not installed.');
      })
      .catch((err) => setError(String(err)));
  }, [pluginId, loadHome]);

  const runExtensionSearch = async () => {
    if (!selected || !query.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await cloudstreamSearch(selected, query.trim(), 1);
      setSections([{ name: `Search: ${query.trim()}`, items: res.items }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className="flex-1 bg-screen">
      <Stack.Screen options={{ headerTitle: selected?.name ?? 'Browse' }} />
          {selected ? (
            <View className="flex-row items-center gap-2 border-b border-border px-4 py-2.5">
              <Input
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={() => void runExtensionSearch()}
                placeholder={`Search ${selected.name}`}
                returnKeyType="search"
                className="flex-1"
              />
              <Button label="Search" onPress={() => void runExtensionSearch()} />
              <Button label="Home" variant="plain" onPress={() => void loadHome(selected)} />
            </View>
          ) : null}

          <ScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 32 }}>
            {loading ? (
              <View className="items-center py-16">
                <ActivityIndicator size="large" color={colors.primary} />
                <Text className="font-t3-regular mt-3 text-sm text-foreground-muted">Loading {selected?.name}…</Text>
              </View>
            ) : error ? (
              <View className="m-4 rounded-2xl border border-red-200 bg-red-50 p-4">
                <Text className="font-t3-regular text-sm text-red-800">{error}</Text>
              </View>
            ) : sections.length === 0 ? (
              <View className="items-center py-16">
                <Text className="font-t3-regular text-sm text-foreground-muted">This extension returned nothing here. Try searching it.</Text>
              </View>
            ) : (
              sections.map((section, sIdx) => (
                <View key={`${section.name}-${sIdx}`} className="mt-5">
                  <Text className="mb-3 px-4 text-base font-t3-bold text-foreground">
                    {section.name}
                  </Text>
                  <FlatList
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    data={section.items}
                    keyExtractor={(item, idx) => `${sIdx}-${idx}-${item.url}`}
                    contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
                    renderItem={({ item }) => (
                      <PosterCard
                        title={item.name}
                        subtitle={item.type ?? item.apiName}
                        posterUrl={item.posterUrl}
                        onPress={() =>
                          router.push({
                            pathname: '/details',
                            params: {
                              kind: 'cloudstream',
                              pluginId: selected?.id ?? '',
                              url: item.url,
                              title: item.name,
                            },
                          })
                        }
                      />
                    )}
                  />
                </View>
              ))
            )}
          </ScrollView>
    </View>
  );
}
