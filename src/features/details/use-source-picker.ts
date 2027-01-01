import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { routes } from '@/shared/navigation/routes';
import { getDownloadManager, requestDownloadNotifications } from '@/shared/services/downloads/platform';
import type { DownloadMeta } from '@/shared/services/downloads/types';
import { createPlaybackSession, type PlayerInfo } from '@/shared/services/player/playback-session';
import { getResumePosition } from '@/shared/services/player/resume-store';
import { setPendingPlaybackSession } from '@/shared/services/player/session-bridge';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { createSourceResolverRuntime } from '@/shared/services/sources/platform';
import { getTmdbApiKey } from '@/shared/services/sources/plugin-settings';
import { resolveSources } from '@/shared/services/sources/source-resolver';
import type { MediaRef, ProviderState, StreamSource } from '@/shared/services/sources/types';

/** The movie or episode whose sources are wanted. */
export type PlayTarget = {
  heading: string;
  ref: MediaRef;
  meta: DownloadMeta;
  info: PlayerInfo;
};

/** Finds the streams of one movie or episode, then plays or downloads the one picked. */
export function useSourcePicker() {
  const [target, setTarget] = useState<PlayTarget | null>(null);
  const [providers, setProviders] = useState<ProviderState[]>([]);
  const [sources, setSources] = useState<StreamSource[]>([]);
  const [searching, setSearching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const open = useCallback(async (next: PlayTarget) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setTarget(next);
    setProviders([]);
    setSources([]);
    setSearching(true);
    try {
      const manager = await getPluginManager();
      const apiKey = getTmdbApiKey(manager.store);
      await resolveSources(next.ref, {
        plugins: manager.listInstalledPlugins(),
        runtime: await createSourceResolverRuntime(),
        signal: controller.signal,
        knownSecrets: apiKey ? [apiKey] : [],
        onEvent(event) {
          if (controller.signal.aborted) return;
          if (event.kind === 'source') return setSources((prev) => [...prev, event.source]);
          setProviders((prev) => [...prev.filter((p) => p.providerId !== event.state.providerId), event.state]);
        },
      });
    } finally {
      if (abortRef.current === controller) setSearching(false);
    }
  }, []);

  const close = useCallback(() => {
    abortRef.current?.abort();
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
