import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { routes } from '@/shared/navigation/routes';
import { PosterCard } from '@/shared/ui/poster-card';
import { Screen } from '@/shared/ui/screen';
import { Button, Input } from '@/shared/ui/controls';
import { useColors } from '@/shared/theme/index';
import { adultAllowed, getContentPreferences } from '@/shared/services/plugins/content-preferences';
import { getPluginManager } from '@/shared/services/plugins/platform';
import type { InstalledPlugin } from '@/shared/services/plugins/types';
import { type Provider, providerNamed } from '@/shared/services/providers/providers';
import { cloudstreamHome, cloudstreamSearch } from '@/shared/services/sources/platform';
import type { CloudstreamHomeSection } from '@/shared/services/sources/types';

export default function BrowseScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { pluginId, provider } = useLocalSearchParams<{ pluginId: string; provider?: string }>();
  const [selected, setSelected] = useState<{ plugin: InstalledPlugin; provider: Provider } | null>(null);
  const [sections, setSections] = useState<CloudstreamHomeSection[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const loadHome = useCallback(async (plugin: InstalledPlugin, target: Provider) => {
    setSelected({ plugin, provider: target });
    setLoading(true);
    setError(null);
    try {
      const home = await cloudstreamHome(plugin, 1, target.engineName);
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
        if (!plugin) return setError('This extension is not installed.');
        const target = providerNamed(plugin, provider);
        const types = [...target.types, ...(manager.store.getCatalogPlugin(plugin.id)?.tvTypes ?? [])];
        if (!adultAllowed(types, getContentPreferences(manager.store))) {
          return setError('This is an 18+ extension. Enable NSFW extensions in Settings, under General.');
        }
        void loadHome(plugin, target);
      })
      .catch((err) => setError(String(err)));
  }, [pluginId, provider, loadHome]);

  const runExtensionSearch = async () => {
    if (!selected || !query.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await cloudstreamSearch(selected.plugin, query.trim(), 1, selected.provider.engineName);
      setSections([{ name: `Search: ${query.trim()}`, items: res.items }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen title={selected?.provider.name ?? 'Browse'}>
          {selected ? (
            <View className="flex-row items-center gap-2 border-b border-border px-4 py-2.5">
              <Input
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={() => void runExtensionSearch()}
                placeholder={`Search ${selected.provider.name}`}
                returnKeyType="search"
                className="flex-1"
              />
              <Button label="Search" onPress={() => void runExtensionSearch()} />
              <Button label="Home" variant="plain" onPress={() => void loadHome(selected.plugin, selected.provider)} />
            </View>
          ) : null}

          <ScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 32 + insets.bottom }}>
            {loading ? (
              <View className="items-center py-16">
                <ActivityIndicator size="large" color={colors.primary} />
                <Text className="font-t3-regular mt-3 text-sm text-foreground-muted">Loading {selected?.provider.name}…</Text>
              </View>
            ) : error ? (
              <View className="m-4 rounded-2xl border border-danger-border bg-danger p-4">
                <Text className="font-t3-regular text-sm text-danger-foreground">{error}</Text>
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
                          router.push(
                            routes.extensionDetails(selected?.plugin.id ?? '', item.url, item.name, selected?.provider.engineName),
                          )
                        }
                      />
                    )}
                  />
                </View>
              ))
            )}
          </ScrollView>
    </Screen>
  );
}
