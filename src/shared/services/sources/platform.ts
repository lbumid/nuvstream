import engine from '@engine';

import { getPluginManager } from '@/shared/services/plugins/platform';
import type { InstalledPlugin } from '@/shared/services/plugins/types';
import { TmdbClient } from '@/shared/services/metadata/tmdb-client';
import { getPluginSettings, getTmdbApiKey } from './plugin-settings';
import type { SourceResolverRuntime } from './source-resolver';
import type {
  CloudstreamHomeResponse,
  CloudstreamLinksResponse,
  CloudstreamLoadResponse,
  CloudstreamSearchResponse,
} from './types';

export async function cloudstreamHome(
  plugin: InstalledPlugin,
  page = 1,
): Promise<CloudstreamHomeResponse> {
  const json = await engine.cloudstreamHome(plugin.activePath, page);
  return JSON.parse(json) as CloudstreamHomeResponse;
}

export async function cloudstreamSearch(
  plugin: InstalledPlugin,
  query: string,
  page = 1,
): Promise<CloudstreamSearchResponse> {
  const json = await engine.cloudstreamSearch(plugin.activePath, query, page);
  return JSON.parse(json) as CloudstreamSearchResponse;
}

export async function cloudstreamLoad(
  plugin: InstalledPlugin,
  url: string,
): Promise<CloudstreamLoadResponse> {
  const json = await engine.cloudstreamLoad(plugin.activePath, url);
  return JSON.parse(json) as CloudstreamLoadResponse;
}

export async function cloudstreamLoadLinks(
  plugin: InstalledPlugin,
  data: string,
): Promise<CloudstreamLinksResponse> {
  const json = await engine.cloudstreamLoadLinks(plugin.activePath, data);
  return JSON.parse(json) as CloudstreamLinksResponse;
}

export async function createSourceResolverRuntime(): Promise<SourceResolverRuntime> {
  const manager = await getPluginManager();
  const tmdbKey = getTmdbApiKey(manager.store);
  const tmdbClient = tmdbKey ? new TmdbClient({ apiKey: tmdbKey }) : null;

  return {
    async runNuvio(plugin, tmdbId, mediaType, season, episode, settingsJson) {
      const code = await manager.fileStore.readText(plugin.activePath);
      return engine.getNuvioStreams(code, tmdbId, mediaType, season, episode, settingsJson, {
        scraperId: plugin.internalName,
        tmdbApiKey: tmdbKey ?? '',
      });
    },
    searchCloudstream: (plugin, query) => cloudstreamSearch(plugin, query),
    loadCloudstream: (plugin, url) => cloudstreamLoad(plugin, url),
    loadCloudstreamLinks(plugin, data) {
      return cloudstreamLoadLinks(plugin, data);
    },
    getPluginSettings(pluginId) {
      return getPluginSettings(manager.store, pluginId);
    },
    getCatalogMetadata(pluginId) {
      return manager.store.getCatalogPlugin(pluginId);
    },
    resolveImdbId: tmdbClient ? (imdbId) => tmdbClient.findByImdbId(imdbId) : undefined,
  };
}

export type PluginSettingField = {
  type: 'header' | 'info' | 'text' | 'select' | 'toggle';
  key?: string;
  label?: string;
  description?: string;
  placeholder?: string;
  defaultValue?: string | boolean;
  options?: { label: string; value: string }[];
};

/** The settings form a Nuvio plugin describes with `onSettings()`; empty when it has none. */
export async function getNuvioSettingFields(plugin: InstalledPlugin): Promise<PluginSettingField[]> {
  const manager = await getPluginManager();
  const code = await manager.fileStore.readText(plugin.activePath);
  const layout: unknown = JSON.parse(await engine.getNuvioSettings(code));
  return Array.isArray(layout) ? (layout as PluginSettingField[]) : [];
}
