import type { PlaybackSession } from './playback-session';

let pendingSession: PlaybackSession | null = null;

export function setPendingPlaybackSession(session: PlaybackSession): void {
  pendingSession = session;
}

export function takePendingPlaybackSession(): PlaybackSession | null {
  const s = pendingSession;
  return s;
}

export function clearPendingPlaybackSession(): void {
  pendingSession = null;
}
