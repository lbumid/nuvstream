import type { MediaRef, StreamSource } from '../sources/types.ts';
import type { SeriesContext } from './series.ts';

export type PlayerContentType = 'auto' | 'hls' | 'dash' | 'progressive';

/** What the player says about the thing being watched. */
export type PlayerInfo = {
  title: string;
  /** "S1 E2 • Name", for episodes. */
  episodeLine?: string | null;
  description?: string | null;
  backdropUrl?: string | null;
  posterUrl?: string | null;
  /** Files watch progress under a movie or show, with the extension page to return to. */
  library?: { mediaKey: string; pluginId?: string; pageUrl?: string; provider?: string };
  logoUrl?: string | null;
  year?: number | null;
  /** For the parental guide. */
  imdbId?: string | null;
  /** The names an anime goes by, to look up its skip times. Unset for anything else. */
  animeTitles?: string[];
  /** Set for episodes, for the episodes panel. */
  series?: SeriesContext;
  /** What is playing, to search the providers again when every source has failed. */
  ref?: MediaRef;
};

export type PlaybackSession = {
  info: PlayerInfo;
  title: string;
  resumeKey: string;
  sources: StreamSource[];
  activeIndex: number;
  positionSeconds: number;
  failedIndices: number[];
};

export function toPlayerContentType(type: StreamSource['type']): PlayerContentType {
  if (type === 'hls') return 'hls';
  if (type === 'dash') return 'dash';
  if (type === 'file') return 'progressive';
  return 'auto';
}

export function buildExpoVideoSource(source: StreamSource): {
  uri: string;
  headers?: Record<string, string>;
  contentType: PlayerContentType;
} {
  return {
    uri: source.url,
    ...(Object.keys(source.headers).length > 0 ? { headers: source.headers } : {}),
    contentType: toPlayerContentType(source.type),
  };
}

export function createPlaybackSession(
  title: string,
  resumeKey: string,
  sources: StreamSource[],
  startIndex = 0,
  initialPositionSeconds = 0,
  info: PlayerInfo = { title },
): PlaybackSession {
  const safeIndex = sources.length === 0 ? 0 : Math.max(0, Math.min(startIndex, sources.length - 1));
  return {
    title,
    info,
    resumeKey,
    sources,
    activeIndex: safeIndex,
    positionSeconds: Math.max(0, initialPositionSeconds),
    failedIndices: [],
  };
}

/** Switches to a source the viewer picked, which also gives a failed one another try. */
export function selectSource(session: PlaybackSession, index: number, currentPositionSeconds: number): PlaybackSession {
  return {
    ...session,
    activeIndex: index,
    positionSeconds: Math.max(0, currentPositionSeconds),
    failedIndices: session.failedIndices.filter((failed) => failed !== index),
  };
}

/**
 * Advances to the next unfailed source while preserving playback position (PL-3, T3.6).
 * Returns null if no fallback source remains.
 */
export function advanceToNextSource(
  session: PlaybackSession,
  currentPositionSeconds: number,
  markCurrentFailed = true,
): PlaybackSession | null {
  const failed = markCurrentFailed
    ? Array.from(new Set([...session.failedIndices, session.activeIndex]))
    : session.failedIndices;

  for (let offset = 1; offset <= session.sources.length; offset++) {
    const candidate = (session.activeIndex + offset) % session.sources.length;
    if (!failed.includes(candidate)) {
      return {
        ...session,
        activeIndex: candidate,
        positionSeconds: Math.max(0, currentPositionSeconds),
        failedIndices: failed,
      };
    }
  }
  return null;
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
