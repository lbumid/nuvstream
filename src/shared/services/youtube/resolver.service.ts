import { extractTrailerStream, extractVideoId } from './extractor.service';
import type { TrailerStream } from './types';

const CACHE_TTL_MS = 8 * 60 * 1000;
const RESOLVE_TIMEOUT_MS = 15_000;

const cache = new Map<string, { stream: TrailerStream; expiresAt: number }>();
const inflight = new Map<string, Promise<TrailerStream | null>>();

/** Resolves a trailer to a playable stream URL, or null on any failure. Never throws. */
export async function resolveTrailer(trailerKeyOrUrl: string): Promise<TrailerStream | null> {
  const videoId = extractVideoId(trailerKeyOrUrl);
  if (!videoId) return null;

  const cached = cache.get(videoId);
  if (cached) {
    if (Date.now() < cached.expiresAt) return cached.stream;
    cache.delete(videoId);
  }

  const pending = inflight.get(videoId);
  if (pending) return pending;

  const promise = doResolve(videoId)
    .then((stream) => {
      if (stream) {
        cache.set(videoId, { stream, expiresAt: Date.now() + CACHE_TTL_MS });
      }
      return stream;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(videoId);
    });

  inflight.set(videoId, promise);
  return promise;
}

async function doResolve(videoId: string): Promise<TrailerStream | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RESOLVE_TIMEOUT_MS);
  try {
    return await extractTrailerStream(videoId, controller.signal);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Builds the external fallback URL opened when in-app resolution fails. */
export function youtubeWatchUrl(trailerKeyOrUrl: string): string {
  const videoId = extractVideoId(trailerKeyOrUrl);
  return videoId ? `https://www.youtube.com/watch?v=${videoId}` : 'https://www.youtube.com';
}

/** Clears a cache entry so the next resolve fetches fresh (used on playback errors). */
export function invalidateTrailer(trailerKeyOrUrl: string): void {
  const videoId = extractVideoId(trailerKeyOrUrl);
  if (videoId) cache.delete(videoId);
}
