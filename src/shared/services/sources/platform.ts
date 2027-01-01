import engine from '@engine';

import { fetchAddonJson, fillAddonManifests } from '@/shared/services/addons/load';
import { listAddons } from '@/shared/services/addons/store';
import { adultAllowed, getContentPreferences } from '@/shared/services/plugins/content-preferences';
import { recordErrorReport } from '@/shared/services/errorReports/platform';
import { getPluginManager } from '@/shared/services/plugins/platform';
import type { InstalledPlugin } from '@/shared/services/plugins/types';
import { getBdixPreferences } from '@/shared/services/providers/bdix';
import { autoDisableIfBotVerification, type BotVerificationTarget } from '@/shared/services/providers/bot-verification';
import { TmdbClient } from '@/shared/services/metadata/tmdb-client';
import { toast } from '@/shared/ui/toast';
import { getPluginSettings, getTmdbApiKey } from './plugin-settings';
import type { SourceResolverRuntime } from './source-resolver';
import type {
  CloudstreamHomeResponse,
  CloudstreamLinksResponse,
  CloudstreamLoadResponse,
  CloudstreamSearchResponse,
} from './types';

const handlingVerification = new Set<string>();

function handleBotVerificationError(target: BotVerificationTarget, err: unknown): void {
  const key = `${target.pluginId}:${target.engineName ?? ''}`;
  if (handlingVerification.has(key)) return;
  handlingVerification.add(key);
  void getPluginManager()
    .then((manager) => autoDisableIfBotVerification(manager, target, err))
    .then((disabled) => {
      if (disabled) toast(`${target.provider} disabled (verification required)`);
    })
    .catch(() => undefined)
    .finally(() => handlingVerification.delete(key));
}

function captureProviderError(
  plugin: InstalledPlugin,
  operation: string,
  err: unknown,
  extra?: Record<string, string | number | boolean | null>,
  knownSecrets: readonly string[] = [],
  provider: string | null = null,
): never {
  handleBotVerificationError(
    {
      pluginId: plugin.id,
      provider: provider ?? plugin.name,
      origin: plugin.origin,
      engineName: provider,
    },
    err,
  );
  recordErrorReport({
    category: 'provider_error',
    error: err,
    knownSecrets,
    context: {
      operation,
      pluginId: plugin.id,
      pluginName: plugin.name,
      pluginOrigin: plugin.origin,
      pluginVersion: plugin.version,
      extra,
    },
  });
  throw err;
}

export async function cloudstreamHome(
  plugin: InstalledPlugin,
  page = 1,
  provider: string | null = null,
): Promise<CloudstreamHomeResponse> {
  try {
    const json = await engine.cloudstreamHome(plugin.activePath, page, provider);
    return JSON.parse(json) as CloudstreamHomeResponse;
  } catch (err) {
    captureProviderError(plugin, 'cloudstreamHome', err, { page, provider }, [], provider);
  }
}

export async function cloudstreamSearch(
  plugin: InstalledPlugin,
  query: string,
  page = 1,
  provider: string | null = null,
): Promise<CloudstreamSearchResponse> {
  try {
    const json = await engine.cloudstreamSearch(plugin.activePath, query, page, provider);
    return JSON.parse(json) as CloudstreamSearchResponse;
  } catch (err) {
    captureProviderError(plugin, 'cloudstreamSearch', err, { query, page, provider }, [], provider);
  }
}

export async function cloudstreamLoad(
  plugin: InstalledPlugin,
  url: string,
  provider: string | null = null,
): Promise<CloudstreamLoadResponse> {
  try {
    const json = await engine.cloudstreamLoad(plugin.activePath, url, provider);
    return JSON.parse(json) as CloudstreamLoadResponse;
  } catch (err) {
    captureProviderError(plugin, 'cloudstreamLoad', err, { url, provider }, [], provider);
  }
}

export async function cloudstreamLoadLinks(
  plugin: InstalledPlugin,
  data: string,
  provider: string | null = null,
): Promise<CloudstreamLinksResponse> {
  try {
    const json = await engine.cloudstreamLoadLinks(plugin.activePath, data, provider);
    return JSON.parse(json) as CloudstreamLinksResponse;
  } catch (err) {
    captureProviderError(plugin, 'cloudstreamLoadLinks', err, { provider }, [], provider);
  }
}

export async function createSourceResolverRuntime(): Promise<SourceResolverRuntime> {
  const manager = await getPluginManager();
  const tmdbKey = getTmdbApiKey(manager.store);
  const tmdbClient = tmdbKey ? new TmdbClient({ apiKey: tmdbKey }) : null;
  const secrets = tmdbKey ? [tmdbKey] : [];
  // For add-ons moved from the subtitle settings. Ready by the next search at the latest.
  void fillAddonManifests(manager.store).catch(() => undefined);

  return {
    async runNuvio(plugin, tmdbId, mediaType, season, episode, settingsJson) {
      try {
        const code = await manager.fileStore.readText(plugin.activePath);
        return await engine.getNuvioStreams(code, tmdbId, mediaType, season, episode, settingsJson, {
          scraperId: plugin.internalName,
          tmdbApiKey: tmdbKey ?? '',
        });
      } catch (err) {
        captureProviderError(
          plugin,
          'runNuvio',
          err,
          { tmdbId, mediaType, season, episode },
          secrets,
        );
      }
    },
    searchCloudstream: (plugin, query, provider) => cloudstreamSearch(plugin, query, 1, provider),
    loadCloudstream: (plugin, url, provider) => cloudstreamLoad(plugin, url, provider),
    loadCloudstreamLinks(plugin, data, provider) {
      return cloudstreamLoadLinks(plugin, data, provider);
    },
    getPluginSettings(pluginId) {
      return getPluginSettings(manager.store, pluginId);
    },
    getCatalogMetadata(pluginId) {
      return manager.store.getCatalogPlugin(pluginId);
    },
    resolveImdbId: tmdbClient ? (imdbId) => tmdbClient.findByImdbId(imdbId) : undefined,
    listAddons: () => listAddons(manager.store),
    allows: (provider) => {
      const catalog = manager.store.getCatalogPlugin(provider.pluginId);
      const types = [...provider.types, ...(catalog?.tvTypes ?? []), ...(catalog?.types ?? [])];
      return adultAllowed(types, getContentPreferences(manager.store));
    },
    loadAddon: (url) => fetchAddonJson(url),
    getImdbId: tmdbClient ? async (id, type) => (await tmdbClient.getDetails(id, type)).imdbId : undefined,
    onProviderError: (target, err) => handleBotVerificationError(target, err),
    getBdixPriority: () => getBdixPreferences(manager.store).ids,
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
