import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import { catalogTitle, createLimit, loadCatalog, searchCatalogs } from '@/shared/services/addons/catalog';
import { fetchAddonJson } from '@/shared/services/addons/load';
import { listAddons } from '@/shared/services/addons/store';
import { normalizeCloudstreamType } from '@/shared/services/matching/matcher';
import { adultAllowed, getContentPreferences, languageAllowed } from '@/shared/services/plugins/content-preferences';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { isAnimeOnly, listProviders } from '@/shared/services/providers/providers';
import { SearchCoordinator, type SearchGroup } from '@/shared/services/search/search-coordinator';
import { cloudstreamSearch } from '@/shared/services/sources/platform';
import { PosterCard } from '@/shared/ui/poster-card';
import { PosterRow } from '@/shared/ui/poster-row';

const addonLimit = createLimit(4);
const providerLimit = createLimit(6);
const MAX_PER_GROUP = 30;

/** What CloudStream extensions and add-ons find, which includes titles TMDB does not list. */
export function useExtensionSearch(query: string, filter: 'all' | 'movie' | 'tv') {
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const coordinator = useRef<SearchCoordinator | null>(null);
  coordinator.current ??= new SearchCoordinator((snapshot) => setGroups(snapshot.groups));

  useEffect(() => {
    const search = coordinator.current!;
    const timer = setTimeout(async () => {
      const manager = await getPluginManager();
      const plugins = manager.listInstalledPlugins().filter((p) => p.origin === 'cloudstream');
      const preferences = getContentPreferences(manager.store);
      const catalog = new Map(manager.listCatalogPlugins().map((p) => [p.id, p]));
      await search.search(query, [
        ...listProviders(plugins, [], (id) => catalog.get(id) ?? null)
          .filter(
            (provider) =>
              provider.enabled &&
              // Movie and series searches leave out anime-only providers.
              (filter === 'all' || !isAnimeOnly(provider)) &&
              adultAllowed(provider.types, preferences) &&
              languageAllowed(provider.language, preferences),
          )
          .map((provider) => {
            const plugin = plugins.find((p) => p.id === provider.pluginId)!;
            return {
              id: provider.id,
              label: provider.name,
              origin: 'cloudstream' as const,
              pluginId: plugin.id,
              providerName: provider.engineName,
              run: async (text: string, signal: AbortSignal) => {
                const found = await providerLimit(() => cloudstreamSearch(plugin, text, 1, provider.engineName), signal);
                return { csItems: found.items };
              },
            };
          }),
        ...searchCatalogs(listAddons(manager.store)).map(({ addon, catalog }) => ({
          id: `${addon.id}:${catalog.type}:${catalog.id}`,
          label: `${addon.name} · ${catalogTitle(catalog)}`,
          origin: 'addon' as const,
          pluginId: addon.id,
          run: async (text: string, signal: AbortSignal) => {
            const found = await addonLimit(() => loadCatalog(addon, catalog, [['search', text]], fetchAddonJson), signal);
            return {
              csItems: found.items.slice(0, MAX_PER_GROUP).map((item) => ({
                name: item.name,
                url: item.id,
                apiName: addon.name,
                type: item.type,
                posterUrl: item.poster,
                year: null,
              })),
            };
          },
        })),
      ]);
    }, 250);
    return () => {
      clearTimeout(timer);
      search.cancel();
    };
  }, [query, filter]);

  return groups
    .map((group) => ({
      ...group,
      csItems: group.csItems.filter((item) => {
        // Some sites answer with entries that have no name.
        if (!item.name.trim()) return false;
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
            onPress={() =>
              router.push(
                group.origin === 'addon'
                  ? routes.addonTitle(group.pluginId!, item.type!, item.url, item.name)
                  : routes.extensionDetails(group.pluginId!, item.url, item.name, group.providerName),
              )
            }
          />
        ))}
      </PosterRow>
    </View>
  ));
}
