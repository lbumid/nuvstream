import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { routes } from '@/shared/navigation/routes';
import { getDownloadManager, requestDownloadNotifications } from '@/shared/services/downloads/platform';
import type { DownloadMeta } from '@/shared/services/downloads/types';
import { createPlaybackSession, type PlayerInfo } from '@/shared/services/player/playback-session';
import { getResumePosition } from '@/shared/services/player/resume-store';
import { setPendingPlaybackSession } from '@/shared/services/player/session-bridge';
import { getPluginManager } from '@/shared/services/plugins/platform';
import type { MediaRef, ProviderState, StreamSource } from '@/shared/services/sources/types';
import { prefetchSources, sourceCache } from '@/shared/services/sources/use-source-cache';

/** The movie or episode whose sources are wanted. */
export type PlayTarget = {
  heading: string;
  ref: MediaRef;
  meta: DownloadMeta;
  info: PlayerInfo;
};

/** Finds the streams of one movie or episode (reusing the prefetch cache), then plays or downloads the one picked. */
export function useSourcePicker() {
  const [target, setTarget] = useState<PlayTarget | null>(null);
  const [providers, setProviders] = useState<ProviderState[]>([]);
  const [sources, setSources] = useState<StreamSource[]>([]);
  const [searching, setSearching] = useState(false);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  useEffect(() => () => unsubscribeRef.current?.(), []);

  const open = useCallback(async (next: PlayTarget) => {
    unsubscribeRef.current?.();
    setTarget(next);
    const sync = () => {
      if (unsubscribeRef.current !== unsubscribe) return;
      const snap = sourceCache.peek(next.ref);
      if (!snap) return;
      setProviders(snap.providers);
      setSources(snap.sources);
      setSearching(snap.status === 'idle' || snap.status === 'fetching');
    };
    const unsubscribe = sourceCache.subscribe(next.ref, sync);
    unsubscribeRef.current = unsubscribe;
    const existing = sourceCache.get(next.ref);
    if (existing) {
      setProviders(existing.providers);
      setSources(existing.sources);
      setSearching(existing.status === 'idle' || existing.status === 'fetching');
    } else {
      setProviders([]);
      setSources([]);
      setSearching(true);
    }
    await prefetchSources(next.ref);
    sync();
  }, []);

  const close = useCallback(() => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    setSearching(false);
    setTarget(null);
  }, []);

  const play = async (list: StreamSource[], index: number) => {
    if (!target) return;
    const manager = await getPluginManager();
    const key = target.meta.resumeKey;
    close();
    setPendingPlaybackSession(
      createPlaybackSession(target.info.title, key, list, index, getResumePosition(manager.store, key), { ...target.info, ref: target.ref }),
    );
    router.push(routes.player());
  };

  const download = async (source: StreamSource) => {
    if (!target) return;
    const manager = await getDownloadManager();
    await requestDownloadNotifications();
    await manager.enqueue(target.heading, source, target.ref, target.meta);
  };

  return { target, providers, sources, searching, open, close, play, download };
}
