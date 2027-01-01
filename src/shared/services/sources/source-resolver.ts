import { redactSecrets } from '../../utils/redact.ts';
import { AddonError } from '../addons/load.ts';
import { addonAccepts, addonOffers, addonVideoId } from '../addons/manifest.ts';
import { embeddedStreams } from '../addons/meta.ts';
import type { Addon } from '../addons/store.ts';
import { parseAddonStreams } from '../addons/streams.ts';
import { resourceUrl } from '../addons/url.ts';
import type { CatalogPlugin, InstalledPlugin } from '../plugins/types.ts';
import { sortByBdixPriority } from '../providers/bdix.ts';
import { type Provider, pluginProviders, providerNamed } from '../providers/providers.ts';
import { isBotVerificationError } from '../providers/bot-verification.ts';
import type { ResolvedTmdbRef } from '../metadata/types.ts';
import {
  normalizeCloudstreamLinks,
  normalizeNuvioStreams,
  sourceDedupeKey,
} from './normalize.ts';
import { type CloudstreamTarget, linkData, rankCandidates } from '../matching/cloudstream-match.ts';
import type {
  CloudstreamLinksResponse,
  CloudstreamLoadResponse,
  CloudstreamSearchResponse,
  MediaRef,
  ProviderState,
  SourceEvent,
  SourceOrigin,
  StreamSource,
} from './types.ts';

export type ProviderErrorTarget = {
  pluginId: string;
  providerId: string;
  provider: string;
  origin: SourceOrigin;
  engineName?: string | null;
};

export type SourceResolverRuntime = {
  runNuvio(
    plugin: InstalledPlugin,
    tmdbId: string,
    mediaType: string,
    season: number | null,
    episode: number | null,
    settingsJson: string,
  ): Promise<string>;
  /** `provider` names one of the extension's providers; without it the first is used. */
  loadCloudstreamLinks(plugin: InstalledPlugin, data: string, provider?: string | null): Promise<CloudstreamLinksResponse>;
  getPluginSettings(pluginId: string): Record<string, unknown>;
  searchCloudstream?(plugin: InstalledPlugin, query: string, provider?: string | null): Promise<CloudstreamSearchResponse>;
  loadCloudstream?(plugin: InstalledPlugin, url: string, provider?: string | null): Promise<CloudstreamLoadResponse>;
  getCatalogMetadata?(pluginId: string): CatalogPlugin | null;
  resolveImdbId?(imdbId: string): Promise<ResolvedTmdbRef | null>;
  listAddons?(): Addon[];
  /** False for a provider the user has chosen to leave out. */
  allows?(provider: Provider): boolean;
  loadAddon?(url: string): Promise<unknown>;
  getImdbId?(tmdbId: number, mediaType: 'movie' | 'tv'): Promise<string | null>;
  /** Called with the raw error whenever a provider fails (e.g., to auto-disable bot-gated providers). */
  onProviderError?(target: ProviderErrorTarget, error: unknown): void;
  /** Ordered provider/plugin IDs marked as BDIX so they are fetched first. */
  getBdixPriority?(): readonly string[];
};

export type ResolveOptions = {
  plugins: InstalledPlugin[];
  runtime: SourceResolverRuntime;
  onEvent: (event: SourceEvent) => void;
  timeoutMs?: number;
  signal?: AbortSignal;
  knownSecrets?: readonly string[];
  /** Asks only these plugin providers. A title that names its own provider ignores it. */
  only?: (provider: Provider) => boolean;
};

export type ResolveResult = {
  sources: StreamSource[];
  providers: ProviderState[];
};

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'TimeoutError' ||
    err.message.toLowerCase().includes('timed out') ||
    err.message.toLowerCase().includes('timeout')
  );
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Cancelled'));
      return;
    }
    const timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${timeoutMs}ms`);
      err.name = 'TimeoutError';
      reject(err);
    }, timeoutMs);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Cancelled'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (value) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

function resolveNuvioMediaType(
  refType: 'movie' | 'tv',
  catalog: CatalogPlugin | null | undefined,
): string {
  if (refType === 'movie') return 'movie';
  const types = (catalog?.types ?? []).map((t) => t.toLowerCase());
  if (types.includes('series') && !types.includes('tv')) {
    return 'series';
  }
  return 'tv';
}

function supportsMediaType(
  refType: 'movie' | 'tv',
  catalog: CatalogPlugin | null | undefined,
): boolean {
  const types = (catalog?.types ?? []).map((t) => t.toLowerCase());
  if (types.length === 0) return true;
  if (refType === 'movie') return types.includes('movie');
  return types.includes('tv') || types.includes('series');
}

/**
 * Resolves streams from enabled plugins and add-ons in parallel, emitting provider status and
 * deduplicated `StreamSource` events as each provider finishes (SR-1..SR-6, DS-4, NF-2, SEC-5).
 */
export async function resolveSources(
  ref: MediaRef,
  options: ResolveOptions,
): Promise<ResolveResult> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const knownSecrets = options.knownSecrets ?? [];
  const seenKeys = new Set<string>();
  const allSources: StreamSource[] = [];
  const providerStates: ProviderState[] = [];

  const emitProvider = (state: ProviderState) => {
    const idx = providerStates.findIndex((p) => p.providerId === state.providerId);
    if (idx >= 0) providerStates[idx] = state;
    else providerStates.push(state);
    options.onEvent({ kind: 'provider', state });
  };

  const emitSources = (sources: StreamSource[]): number => {
    let added = 0;
    for (const source of sources) {
      const key = sourceDedupeKey(source);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      allSources.push(source);
      added++;
      options.onEvent({ kind: 'source', source });
    }
    return added;
  };

  const bdixIds = options.runtime.getBdixPriority?.() ?? [];
  const enabledAddons = () =>
    sortByBdixPriority(
      (options.runtime.listAddons?.() ?? []).flatMap((a) => (a.enabled && a.manifest ? [{ ...a, manifest: a.manifest }] : [])),
      bdixIds,
      (a) => ({ id: a.id, pluginId: a.id }),
    );

  /** One add-on's state, from everything it is asked for. One request failing keeps what another found. */
  const askAddon = async (addon: Addon, requests: (() => Promise<StreamSource[]>)[]) => {
    if (requests.length === 0 || options.signal?.aborted) return;
    const state = { pluginId: addon.id, providerId: addon.id, provider: addon.name, origin: 'addon' as const };
    emitProvider({ ...state, status: 'searching', count: 0 });
    let count = 0;
    const results = await Promise.allSettled(
      requests.map(async (request) => {
        count += emitSources(await withTimeout(request(), timeoutMs, addon.name, options.signal));
      }),
    );
    if (options.signal?.aborted) return;
    const failed = results.find((r) => r.status === 'rejected');
    if (count > 0 || !failed) return emitProvider({ ...state, status: count > 0 ? 'found' : 'empty', count });
    // Other errors may name the address, so their text is not passed on.
    const err: unknown = failed.reason;
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    const requiresVerification = isBotVerificationError(err);
    const error = timedOut ? 'Timed out' : err instanceof AddonError ? err.message : 'The add-on failed.';
    options.runtime.onProviderError?.(state, err);
    emitProvider({
      ...state,
      status: timedOut ? 'timeout' : 'failed',
      count: 0,
      error,
      ...(requiresVerification ? { requiresVerification: true } : {}),
    });
  };

  const streamRequest = (addon: Addon, type: string, id: string) => async () =>
    parseAddonStreams(addon, await options.runtime.loadAddon!(resourceUrl(addon.manifestUrl, 'stream', type, id)));

  // A title only add-ons know: every add-on that takes the id is asked, and the one that
  // listed it may hold streams in its details.
  if (ref.kind === 'addon') {
    const { loadAddon } = options.runtime;
    if (!loadAddon) return { sources: [], providers: [] };
    await Promise.all(
      enabledAddons().map((addon) => {
        const requests: (() => Promise<StreamSource[]>)[] = [];
        if (addonAccepts(addon.manifest, 'stream', ref.type, ref.id)) requests.push(streamRequest(addon, ref.type, ref.id));
        if (addon.id === ref.addonId && addonAccepts(addon.manifest, 'meta', ref.type, ref.metaId)) {
          requests.push(async () => {
            const meta = await loadAddon(resourceUrl(addon.manifestUrl, 'meta', ref.type, ref.metaId));
            return parseAddonStreams(addon, { streams: embeddedStreams(meta, ref.id) });
          });
        }
        return askAddon(addon, requests);
      }),
    );
    return { sources: allSources, providers: providerStates };
  }

  if (ref.kind === 'cloudstream') {
    const plugin = options.plugins.find((p) => p.id === ref.pluginId && p.enabled);
    const target = plugin && providerNamed(plugin, ref.provider);
    if (!plugin || !target?.enabled || options.runtime.allows?.(target) === false) {
      return { sources: [], providers: [] };
    }
    const ids = { pluginId: plugin.id, providerId: target.id };
    emitProvider({
      ...ids,
      provider: ref.provider || target.name,
      origin: 'cloudstream',
      status: 'searching',
      count: 0,
    });
    try {
      const response = await withTimeout(
        options.runtime.loadCloudstreamLinks(plugin, ref.data, target.engineName),
        timeoutMs,
        target.name,
        options.signal,
      );
      const normalized = normalizeCloudstreamLinks(plugin.id, response, target.id);
      const count = emitSources(normalized);
      emitProvider({
        ...ids,
        provider: response.provider || target.name,
        origin: 'cloudstream',
        status: count > 0 ? 'found' : 'empty',
        count,
      });
    } catch (err) {
      const message = redactSecrets(err instanceof Error ? err.message : String(err), knownSecrets);
      const requiresVerification = isBotVerificationError(err);
      const providerName = ref.provider || target.name;
      options.runtime.onProviderError?.(
        { ...ids, provider: providerName, origin: 'cloudstream', engineName: target.engineName },
        err,
      );
      emitProvider({
        ...ids,
        provider: providerName,
        origin: 'cloudstream',
        status: isTimeoutError(err) ? 'timeout' : 'failed',
        count: 0,
        error: message,
        ...(requiresVerification ? { requiresVerification: true } : {}),
      });
    }
    return { sources: allSources, providers: providerStates };
  }

  // TMDB ref: resolve IMDb ID to TMDB ID first if needed (SR-6).
  let tmdbId = String(ref.id).trim();
  let mediaType: 'movie' | 'tv' = ref.type;
  let imdbId = /^tt\d+$/i.test(tmdbId) ? tmdbId : null;
  if (/^tt\d+$/i.test(tmdbId)) {
    if (!options.runtime.resolveImdbId) {
      throw new Error(`Cannot resolve IMDb ID ${tmdbId}: no TMDB client configured`);
    }
    const resolved = await options.runtime.resolveImdbId(tmdbId);
    if (!resolved) {
      throw new Error(`IMDb ID ${tmdbId} did not match any TMDB title`);
    }
    tmdbId = String(resolved.id);
    mediaType = resolved.mediaType;
  }

  const wanted = (plugin: InstalledPlugin) =>
    pluginProviders(plugin).filter(
      (p) => p.enabled && (options.runtime.allows?.(p) ?? true) && (options.only?.(p) ?? true),
    );

  const targets = sortByBdixPriority(
    options.plugins.filter((plugin) => {
      if (plugin.origin !== 'nuvio' || wanted(plugin).length === 0) return false;
      const catalog = options.runtime.getCatalogMetadata?.(plugin.id);
      return supportsMediaType(mediaType, catalog);
    }),
    bdixIds,
    (plugin) => ({ id: plugin.id, pluginId: plugin.id }),
  );

  // CloudStream extensions have their own catalogues, so the title is looked up in each one.
  const canSearch = Boolean(ref.title && options.runtime.searchCloudstream && options.runtime.loadCloudstream);
  const searchable = canSearch
    ? sortByBdixPriority(
        options.plugins
          .filter((p) => p.origin === 'cloudstream')
          .flatMap((plugin) => wanted(plugin).map((provider) => ({ plugin, provider }))),
        bdixIds,
        (entry) => ({ id: entry.provider.id, pluginId: entry.plugin.id }),
      )
    : [];
  const query: CloudstreamTarget = {
    id: Number(tmdbId),
    mediaType,
    title: ref.title ?? '',
    year: ref.year ?? null,
    alternativeTitles: ref.alternativeTitles,
    season: mediaType === 'tv' ? ref.season : undefined,
    episode: mediaType === 'tv' ? ref.episode : undefined,
  };

  const findInCloudstream = async (plugin: InstalledPlugin, provider: Provider): Promise<StreamSource[]> => {
    const { engineName } = provider;
    const { items } = await options.runtime.searchCloudstream!(plugin, query.title, engineName);
    for (const item of rankCandidates(query, items)) {
      if (options.signal?.aborted) break;
      const loaded = await options.runtime.loadCloudstream!(plugin, item.url, engineName);
      const data = linkData(query, item, loaded);
      if (data === null) continue;
      const links = await options.runtime.loadCloudstreamLinks(plugin, data, engineName);
      // The matched name is shown so a wrong match is easy to spot.
      return normalizeCloudstreamLinks(plugin.id, links, provider.id).map((s) => ({
        ...s,
        title: s.title ? `${item.name} · ${s.title}` : item.name,
      }));
    }
    return [];
  };

  const searchAll = async () => {
    const waiting = [...searchable];
    const worker = async () => {
      for (let next = waiting.shift(); next && !options.signal?.aborted; next = waiting.shift()) {
        const { plugin, provider } = next;
        const state = { pluginId: plugin.id, providerId: provider.id, provider: provider.name, origin: 'cloudstream' as const };
        emitProvider({ ...state, status: 'searching', count: 0 });
        try {
          const found = await withTimeout(findInCloudstream(plugin, provider), timeoutMs, provider.name, options.signal);
          const count = emitSources(found);
          emitProvider({ ...state, status: count > 0 ? 'found' : 'empty', count });
        } catch (err) {
          if (options.signal?.aborted) return;
          const error = redactSecrets(err instanceof Error ? err.message : String(err), knownSecrets);
          const requiresVerification = isBotVerificationError(err);
          options.runtime.onProviderError?.({ ...state, engineName: provider.engineName }, err);
          emitProvider({
            ...state,
            status: isTimeoutError(err) ? 'timeout' : 'failed',
            count: 0,
            error,
            ...(requiresVerification ? { requiresVerification: true } : {}),
          });
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  };
  const cloudstreamDone = searchAll();

  // Add-ons know titles by IMDb id, some by TMDB id.
  const askAddons = async () => {
    const { loadAddon, getImdbId } = options.runtime;
    const addons = enabledAddons().filter((a) => addonOffers(a.manifest, 'stream'));
    if (!loadAddon || addons.length === 0) return;
    if (!imdbId && getImdbId) {
      // Without it the add-ons that take TMDB ids are still asked.
      imdbId = await withTimeout(getImdbId(Number(tmdbId), mediaType), timeoutMs, 'IMDb id', options.signal).catch(() => null);
    }
    const video = { mediaType, imdbId, tmdbId, season: ref.season, episode: ref.episode };
    await Promise.all(
      addons.map((addon) => {
        const target = addonVideoId(addon.manifest, 'stream', video);
        return askAddon(addon, target ? [streamRequest(addon, target.type, target.id)] : []);
      }),
    );
  };
  const addonsDone = askAddons();

  // Emit initial waiting status immediately (NF-1).
  for (const plugin of targets) {
    emitProvider({
      pluginId: plugin.id,
      providerId: plugin.id,
      provider: plugin.name,
      origin: 'nuvio',
      status: 'waiting',
      count: 0,
    });
  }

  await Promise.all(
    targets.map(async (plugin) => {
      if (options.signal?.aborted) return;
      emitProvider({
        pluginId: plugin.id,
        providerId: plugin.id,
        provider: plugin.name,
        origin: 'nuvio',
        status: 'searching',
        count: 0,
      });

      const catalog = options.runtime.getCatalogMetadata?.(plugin.id);
      const pluginMediaType = resolveNuvioMediaType(mediaType, catalog);
      const season = mediaType === 'tv' && typeof ref.season === 'number' ? ref.season : null;
      const episode = mediaType === 'tv' && typeof ref.episode === 'number' ? ref.episode : null;
      const settingsObj = options.runtime.getPluginSettings(plugin.id);
      const settingsJson = JSON.stringify(settingsObj);

      try {
        const rawJson = await withTimeout(
          options.runtime.runNuvio(plugin, tmdbId, pluginMediaType, season, episode, settingsJson),
          timeoutMs,
          plugin.name,
          options.signal,
        );
        const normalized = normalizeNuvioStreams(plugin.id, plugin.name, rawJson);
        const count = emitSources(normalized);
        emitProvider({
          pluginId: plugin.id,
          providerId: plugin.id,
          provider: plugin.name,
          origin: 'nuvio',
          status: count > 0 ? 'found' : 'empty',
          count,
        });
      } catch (err) {
        if (options.signal?.aborted) return;
        const message = redactSecrets(err instanceof Error ? err.message : String(err), knownSecrets);
        const requiresVerification = isBotVerificationError(err);
        const targetInfo = {
          pluginId: plugin.id,
          providerId: plugin.id,
          provider: plugin.name,
          origin: 'nuvio' as const,
        };
        options.runtime.onProviderError?.(targetInfo, err);
        emitProvider({
          ...targetInfo,
          status: isTimeoutError(err) ? 'timeout' : 'failed',
          count: 0,
          error: message,
          ...(requiresVerification ? { requiresVerification: true } : {}),
        });
      }
    }),
  );
  await Promise.all([cloudstreamDone, addonsDone]);

  return { sources: allSources, providers: providerStates };
}
