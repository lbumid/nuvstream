import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { findDownload } from '@/shared/services/downloads/library';
import { getDownloadManager, requestDownloadNotifications } from '@/shared/services/downloads/platform';
import { findDownloadSource } from '@/shared/services/downloads/season-download';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { createSourceResolverRuntime } from '@/shared/services/sources/platform';
import { getTmdbApiKey } from '@/shared/services/sources/plugin-settings';
import { resolveSources } from '@/shared/services/sources/source-resolver';
import { toast } from '@/shared/ui/toast';

import type { PlayTarget } from './use-source-picker';

/** Queues every listed episode that is not downloaded yet, choosing a source for each. */
export function useSeasonDownload() {
  const downloads = useDownloads();
  const [progress, setProgress] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const run = async (episodes: PlayTarget[]) => {
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;
    let queued = 0;
    const missed: number[] = [];
    toast(`Finding sources for ${episodes.length} episodes`);
    try {
      const manager = await getPluginManager();
      const runtime = await createSourceResolverRuntime();
      const plugins = manager.listInstalledPlugins();
      const apiKey = getTmdbApiKey(manager.store);
      const downloader = await getDownloadManager();
      await requestDownloadNotifications();
      // Staying with one provider keeps quality and language the same across episodes.
      let provider = downloader.list().find((r) => r.meta?.key === episodes[0]!.meta.key)?.provider ?? null;
      for (const [index, item] of episodes.entries()) {
        if (signal.aborted) break;
        setProgress(`Finding sources ${index + 1} of ${episodes.length}…`);
        try {
          const source = await findDownloadSource(
            (onSource, stop) =>
              resolveSources(item.ref, {
                plugins,
                runtime,
                signal: stop,
                knownSecrets: apiKey ? [apiKey] : [],
                onEvent: (event) => event.kind === 'source' && onSource(event.source),
              }),
            { provider, signal },
          );
          if (signal.aborted) break;
          if (!source) throw new Error('No source');
          await downloader.enqueue(item.heading, source, item.ref, item.meta);
          provider = source.provider;
          if (++queued === 1) toast('Download started');
        } catch {
          missed.push(item.meta.episode ?? index + 1);
        }
      }
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
    if (!signal.aborted && missed.length > 0) {
      Alert.alert('Download season', `Queued ${queued}. Nothing downloadable for episode ${missed.join(', ')}.`);
    }
  };

  const confirm = (episodes: PlayTarget[]) => {
    const missing = episodes.filter((e) => !findDownload(downloads, e.ref));
    if (missing.length === 0) return Alert.alert('Download season', 'These episodes are already in your downloads.');
    Alert.alert(
      'Download season',
      `Queue ${missing.length} episodes? A source is chosen for each, up to 1080p. This can use several GB.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Download', onPress: () => void run(missing) },
      ],
    );
  };

  return { progress, confirm, stop: () => abortRef.current?.abort() };
}
