import type { PlayerInfo } from '../player/playback-session.ts';
import type { MediaIds, RemotePlaybackItem } from './types.ts';

const IMDB_RE = /^tt\d+$/;

function normalizeImdbId(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return IMDB_RE.test(trimmed) ? trimmed : null;
}

function normalizeTmdbId(value: number | string | null | undefined): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

/**
 * Extracts Trakt/Simkl media identifiers from a playback session's PlayerInfo.
 * Returns null when the item has neither a valid IMDb ID nor a numeric TMDB ID.
 */
export function extractMediaIds(info: PlayerInfo | null | undefined): MediaIds | null {
  if (!info) return null;
  const ref = info.ref;
  const tmdbId = ref?.kind === 'tmdb' ? normalizeTmdbId(ref.id) : null;
  const imdbId =
    normalizeImdbId(info.imdbId) ??
    (ref?.kind === 'tmdb' && typeof ref.id === 'string' ? normalizeImdbId(ref.id) : null);

  if (!imdbId && !tmdbId) return null;

  const title = info.title.trim();
  const year = typeof info.year === 'number' && Number.isInteger(info.year) ? info.year : null;

  // An add-on's episode carries its numbers on the ref.
  if ((ref?.kind === 'tmdb' && ref.type === 'tv') || (ref?.kind === 'addon' && ref.episode !== undefined)) {
    const season = ref.season ?? (info.series?.kind === 'tmdb' ? info.series.season : undefined);
    const episode = ref.episode ?? (info.series?.kind === 'tmdb' ? info.series.episode : undefined);
    if (
      typeof season !== 'number' ||
      typeof episode !== 'number' ||
      !Number.isInteger(season) ||
      !Number.isInteger(episode) ||
      season < 0 ||
      episode <= 0
    ) {
      return null;
    }
    return { kind: 'episode', title, year, imdbId, tmdbId, season, episode };
  }

  return { kind: 'movie', title, year, imdbId, tmdbId };
}

/**
 * Builds a deterministic Nuvstream resume key matching details.tsx/episodes.ts
 * (`tmdb:movie:<id>` or `tmdb:tv:<id>:s<S>e<E>`).
 */
export function resumeKeyFromRemotePlayback(item: RemotePlaybackItem): string | null {
  if (!item.tmdbId || item.tmdbId <= 0) return null;
  if (item.kind === 'movie') return `tmdb:movie:${item.tmdbId}`;
  if (
    item.season !== null &&
    item.episode !== null &&
    Number.isInteger(item.season) &&
    Number.isInteger(item.episode) &&
    item.season >= 0 &&
    item.episode > 0
  ) {
    return `tmdb:tv:${item.tmdbId}:s${item.season}e${item.episode}`;
  }
  return null;
}

/** Clamps playback progress to 0..100 rounded to 2 decimal places. */
export function clampProgress(positionSeconds: number, durationSeconds: number): number {
  if (!Number.isFinite(positionSeconds) || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return 0;
  }
  const pct = (positionSeconds / durationSeconds) * 100;
  const clamped = Math.max(0, Math.min(100, pct));
  return Math.round(clamped * 100) / 100;
}

/** True when a remote progress percentage is meaningful for auto-resume. */
export function isResumableProgress(progress: number): boolean {
  return Number.isFinite(progress) && progress >= 1 && progress < 95;
}

/** Builds the standard Trakt/Simkl scrobble body for a movie or episode. */
export function buildScrobbleMediaPayload(
  media: MediaIds,
  progress: number,
): Record<string, unknown> {
  const ids: Record<string, string | number> = {};
  if (media.imdbId) ids.imdb = media.imdbId;
  if (media.tmdbId) ids.tmdb = media.tmdbId;

  const base: Record<string, unknown> = {
    ids,
    ...(media.title ? { title: media.title } : {}),
    ...(media.year ? { year: media.year } : {}),
  };

  const rounded = Math.round(Math.max(0, Math.min(100, progress)) * 100) / 100;

  if (media.kind === 'movie') {
    return { progress: rounded, movie: base };
  }
  return {
    progress: rounded,
    show: base,
    episode: { season: media.season, number: media.episode },
  };
}
