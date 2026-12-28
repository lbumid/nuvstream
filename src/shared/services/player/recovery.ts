/** What the player does on its own when a source fails or the network cannot keep up. */

import type { StreamSource } from '../sources/types.ts';
import type { PlaybackSession } from './playback-session.ts';

/** A source that has not started playing after this long counts as failed. */
export const START_TIMEOUT_MS = 30_000;
/** A single wait this long, once playing, means the network is too slow for the quality. */
export const LONG_STALL_MS = 10_000;
/** So do this many shorter waits within `STALL_WINDOW_MS`. */
export const STALL_LIMIT = 3;
export const STALL_WINDOW_MS = 90_000;

/** Whether ExoPlayer failed to fetch the video, rather than to play it. Its codes for that are 2000 to 2999. */
export const isNetworkError = (code: number) => code >= 2000 && code < 3000;

const height = (source: StreamSource) => source.quality ?? 0;

/**
 * The source to try after the current one failed: another provider before another link of the same
 * one, then the highest quality that is no larger than the failed one. Null when all have failed.
 */
export function fallbackSession(session: PlaybackSession, positionSeconds: number): PlaybackSession | null {
  const failed = [...new Set([...session.failedIndices, session.activeIndex])];
  const current = session.sources[session.activeIndex];
  if (!current) return null;
  const wanted = height(current) || Number.POSITIVE_INFINITY;
  const rank = (source: StreamSource) => [
    // A torrent may need consent and takes long to start, so it is a last resort.
    source.type === 'torrent' ? 0 : 1,
    source.provider === current.provider ? 0 : 1,
    height(source) <= wanted ? 1 : 0,
    height(source) <= wanted ? height(source) : -height(source),
  ];
  const better = (a: number[], b: number[]) => {
    const at = a.findIndex((value, i) => value !== b[i]);
    return at >= 0 && a[at]! > b[at]!;
  };
  let best = -1;
  for (const [index, source] of session.sources.entries()) {
    if (failed.includes(index)) continue;
    if (best < 0 || better(rank(source), rank(session.sources[best]!))) best = index;
  }
  if (best < 0) return null;
  return { ...session, activeIndex: best, positionSeconds: Math.max(0, positionSeconds), failedIndices: failed };
}

/**
 * The next quality down from the current source, staying with its provider when it has one.
 * Null when nothing lower is known.
 */
export function lowerQualityIndex(session: PlaybackSession): number | null {
  const current = session.sources[session.activeIndex];
  if (!current || !height(current)) return null;
  const lower = session.sources
    .map((source, index) => ({ source, index }))
    .filter(
      ({ source, index }) =>
        height(source) > 0 &&
        height(source) < height(current) &&
        source.type !== 'torrent' &&
        !session.failedIndices.includes(index),
    );
  const same = lower.filter(({ source }) => source.provider === current.provider);
  const pool = same.length > 0 ? same : lower;
  return pool.sort((a, b) => height(b.source) - height(a.source))[0]?.index ?? null;
}

/** Records a wait and reports whether there have now been enough to drop the quality. */
export function addStall(stalls: number[], now: number): { stalls: number[]; tooMany: boolean } {
  const recent = [...stalls.filter((time) => now - time < STALL_WINDOW_MS), now];
  return { stalls: recent, tooMany: recent.length >= STALL_LIMIT };
}
