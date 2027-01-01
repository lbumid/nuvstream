/** Loading the episodes of a show and the sources of one of them. */

import { getPluginManager } from '@/shared/services/plugins/platform';
import { createSourceResolverRuntime } from '@/shared/services/sources/platform';
import { getTmdbApiKey } from '@/shared/services/sources/plugin-settings';
import { resolveSources } from '@/shared/services/sources/source-resolver';
import type { MediaRef, StreamSource } from '@/shared/services/sources/types';
import { TmdbClient } from '@/shared/services/metadata/tmdb-client';
import { episodeAfter, rankSources } from './next-episode';
import { hasPreferredMatch, rankSourcesForPlay } from './stream-selector';
import { addonEpisodes, type EpisodeItem, type SeriesContext } from './series';

/** How long to wait for the provider in use once another one has answered. */
const SAME_PROVIDER_WAIT_MS = 8000;
const BEST_SETTLE_MS = 2500;
const PREFERRED_SETTLE_MS = 1200;

export async function listEpisodes(series: SeriesContext, season: number): Promise<EpisodeItem[]> {
  if (series.kind === 'addon') return addonEpisodes(series);
  if (series.kind === 'cloudstream') {
    return series.episodes.map((ep, i) => ({
      key: `${i}-${ep.data}`,
      label: ep.name ?? `Episode ${ep.episode ?? i + 1}`,
      description: ep.description ?? '',
      imageUrl: ep.posterUrl,
      current: ep.data === series.data,
      season: ep.season,
      episode: ep.episode ?? i + 1,
      name: ep.name,
      ref: { kind: 'cloudstream', pluginId: series.pluginId, provider: series.provider, scope: series.scope, data: ep.data },
      resumeKey: `cs:${series.scope ?? series.pluginId}:${ep.data}`,
    }));
  }
  const apiKey = getTmdbApiKey((await getPluginManager()).store);
  if (!apiKey) throw new Error('Add a TMDB API key in Settings first.');
  const episodes = await new TmdbClient({ apiKey }).getSeason(series.show.id, season);
  const today = new Date().toISOString().slice(0, 10);
  return episodes
    .filter((ep) => !ep.airDate || ep.airDate <= today)
    .map((ep) => ({
      key: `${ep.seasonNumber}-${ep.episodeNumber}`,
      label: ep.name,
      description: ep.overview,
      imageUrl: ep.stillUrl,
      current: ep.seasonNumber === series.season && ep.episodeNumber === series.episode,
      season: ep.seasonNumber,
      episode: ep.episodeNumber,
      name: ep.name,
      ref: { kind: 'tmdb', ...series.show, type: 'tv', season: ep.seasonNumber, episode: ep.episodeNumber },
      resumeKey: `tmdb:tv:${series.show.id}:s${ep.seasonNumber}e${ep.episodeNumber}`,
    }));
}

/** The following episode, moving on to the next season after a season's last one. */
export async function findNextEpisode(series: SeriesContext): Promise<EpisodeItem | null> {
  const season = series.kind === 'tmdb' ? series.season : 1;
  const episodes = await listEpisodes(series, season);
  const next = episodeAfter(episodes);
  if (next || series.kind !== 'tmdb' || !episodes.some((item) => item.current)) return next;
  const following = series.seasons.map((s) => s.number).filter((n) => n > season).sort((a, b) => a - b)[0];
  return following === undefined ? null : ((await listEpisodes(series, following))[0] ?? null);
}

/** Asks every installed provider, reporting each source as it arrives. */
export async function findSources(ref: MediaRef, signal: AbortSignal, onSource: (source: StreamSource) => void): Promise<void> {
  const manager = await getPluginManager();
  const apiKey = getTmdbApiKey(manager.store);
  await resolveSources(ref, {
    plugins: manager.listInstalledPlugins(),
    runtime: await createSourceResolverRuntime(),
    signal,
    knownSecrets: apiKey ? [apiKey] : [],
    onEvent: (event) => {
      if (event.kind === 'source' && !signal.aborted) onSource(event.source);
    },
  });
}

/**
 * Sources to start an episode with, best first. Stops as soon as the provider in use has
 * answered, or a short settle window after another one has. Empty when nothing was found.
 */
export async function findSourcesToPlay(
  ref: MediaRef,
  provider: string,
  signal: AbortSignal,
  preferredQuality = 'auto',
): Promise<StreamSource[]> {
  const found: StreamSource[] = [];
  const latencies: Record<string, number> = {};
  const startedAt = Date.now();
  const search = new AbortController();
  let finish = () => {};
  const enough = new Promise<void>((resolve) => {
    finish = resolve;
  });
  signal.addEventListener('abort', finish);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let preferredTimer: ReturnType<typeof setTimeout> | undefined;
  const all = findSources(ref, search.signal, (source) => {
    found.push(source);
    const key = source.providerId ?? source.pluginId;
    if (!(key in latencies)) latencies[key] = Date.now() - startedAt;
    // The rest of that provider's sources arrive right behind the first.
    if (provider && source.provider === provider) setTimeout(finish, 500);
    if (!provider && source.type !== 'torrent') {
      if (hasPreferredMatch(found, preferredQuality)) {
        preferredTimer ??= setTimeout(finish, PREFERRED_SETTLE_MS);
      }
      timer ??= setTimeout(finish, BEST_SETTLE_MS);
    } else {
      timer ??= setTimeout(finish, SAME_PROVIDER_WAIT_MS);
    }
  }).catch(() => undefined);
  await Promise.race([all, enough]);
  clearTimeout(timer);
  clearTimeout(preferredTimer);
  signal.removeEventListener('abort', finish);
  search.abort();
  return provider ? rankSources(found, provider) : rankSourcesForPlay(found, preferredQuality, latencies);
}
