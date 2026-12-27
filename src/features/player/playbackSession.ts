import type { StreamSource } from '../sources/types.ts';

export type PlayerContentType = 'auto' | 'hls' | 'dash' | 'progressive';

export type PlaybackSession = {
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
): PlaybackSession {
  const safeIndex = sources.length === 0 ? 0 : Math.max(0, Math.min(startIndex, sources.length - 1));
  return {
    title,
    resumeKey,
    sources,
    activeIndex: safeIndex,
    positionSeconds: Math.max(0, initialPositionSeconds),
    failedIndices: [],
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
