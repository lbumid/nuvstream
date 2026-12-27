import { Button, Host } from '@expo/ui';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, Text, TextInput, View } from 'react-native';

import { MediaCard } from '@/components/MediaCard';
import { getPluginManager } from '@/features/plugins/platform';
import type { InstalledPlugin } from '@/features/plugins/types';
import { cloudstreamHome, cloudstreamSearch } from '@/features/sources/platform';
import type { CloudstreamHomeSection } from '@/features/sources/types';

export default function ExtensionsScreen() {
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([]);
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

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getPluginManager()
        .then((manager) => {
          if (!active) return;
          const list = manager
            .listInstalledPlugins()
            .filter((p) => p.origin === 'cloudstream' && p.enabled);
          setPlugins(list);
          if (!selected && list.length > 0) {
            void loadHome(list[0]!);
          }
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [selected, loadHome]),
  );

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
    <View className="flex-1 bg-white">
      {plugins.length === 0 ? (
        <View className="m-4 rounded-xl border border-slate-200 bg-slate-50 p-5">
          <Text className="text-base font-semibold text-slate-900">No CloudStream extensions</Text>
          <Text className="mt-2 text-sm text-slate-600">
            Install and enable a CloudStream extension from the Plugins tab to browse its catalog.
          </Text>
          <View className="mt-4 self-start">
            <Host matchContents>
              <Button label="Open Plugins" onPress={() => router.push('/(tabs)/plugins')} />
            </Host>
          </View>
        </View>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="max-h-14 border-b border-slate-200"
            contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 8, gap: 8 }}
          >
            {plugins.map((plugin) => (
              <Host key={plugin.id} matchContents>
                <Button
                  label={plugin.name}
                  variant={selected?.id === plugin.id ? 'filled' : 'outlined'}
                  onPress={() => void loadHome(plugin)}
                />
              </Host>
            ))}
          </ScrollView>

          {selected ? (
            <View className="flex-row items-center gap-2 border-b border-slate-200 px-4 py-2.5">
              <TextInput
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={() => void runExtensionSearch()}
                placeholder={`Search ${selected.name}`}
                returnKeyType="search"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              <Host matchContents>
                <Button label="Search" onPress={() => void runExtensionSearch()} />
              </Host>
              <Host matchContents>
                <Button label="Home" variant="text" onPress={() => void loadHome(selected)} />
              </Host>
            </View>
          ) : null}

          <ScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 32 }}>
            {loading ? (
              <View className="items-center py-16">
                <ActivityIndicator size="large" color="#0f172a" />
                <Text className="mt-3 text-sm text-slate-600">Loading {selected?.name}…</Text>
              </View>
            ) : error ? (
              <View className="m-4 rounded-xl border border-red-200 bg-red-50 p-4">
                <Text className="text-sm text-red-800">{error}</Text>
              </View>
            ) : sections.length === 0 ? (
              <View className="items-center py-16">
                <Text className="text-sm text-slate-600">No items returned.</Text>
              </View>
            ) : (
              sections.map((section, sIdx) => (
                <View key={`${section.name}-${sIdx}`} className="mt-5">
                  <Text className="mb-3 px-4 text-base font-bold text-slate-900">
                    {section.name}
                  </Text>
                  <FlatList
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    data={section.items}
                    keyExtractor={(item, idx) => `${sIdx}-${idx}-${item.url}`}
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
        </>
      )}
    </View>
  );
}
