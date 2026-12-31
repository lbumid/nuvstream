import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import { normalizeCloudstreamType } from '@/shared/services/matching/matcher';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { SearchCoordinator, type SearchGroup } from '@/shared/services/search/search-coordinator';
import { cloudstreamSearch } from '@/shared/services/sources/platform';
import { PosterCard } from '@/shared/ui/poster-card';
import { PosterRow } from '@/shared/ui/poster-row';

/** What CloudStream extensions find, which includes titles TMDB does not list. */
export function useExtensionSearch(query: string, filter: 'all' | 'movie' | 'tv') {
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const coordinator = useRef<SearchCoordinator | null>(null);
  coordinator.current ??= new SearchCoordinator((snapshot) => setGroups(snapshot.groups));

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
    }, 250);
    return () => {
      clearTimeout(timer);
      search.cancel();
    };
  }, [query]);

  return groups
    .map((group) => ({
      ...group,
      csItems: group.csItems.filter((item) => {
        const type = normalizeCloudstreamType(item.type);
        return filter === 'all' || type === null || type === filter;
      }),
    }))
    .filter((group) => group.csItems.length > 0);
}

export function ExtensionResults({ groups }: { groups: SearchGroup[] }) {
  return groups.map((group) => (
    <View key={group.id}>
      <Text className="mb-2 font-t3-bold text-base text-foreground">{`From ${group.label}`}</Text>
      <PosterRow>
        {group.csItems.map((item) => (
          <PosterCard
            key={item.url}
            title={item.name}
            subtitle={item.type}
            posterUrl={item.posterUrl}
            onPress={() => router.push(routes.extensionDetails(group.pluginId!, item.url, item.name))}
          />
        ))}
      </PosterRow>
    </View>
  ));
}
