import { useEffect, useRef, useState } from 'react';

import { findDownload } from '@/shared/services/downloads/library';
import { getDownloadManager, requestDownloadNotifications } from '@/shared/services/downloads/platform';
import { findDownloadSource, pickDownloadSource } from '@/shared/services/downloads/season-download';
import { useDownloads } from '@/shared/services/downloads/use-downloads';
import { getPreferences } from '@/shared/services/player/preferences';
import { parsePreferredQuality } from '@/shared/services/player/stream-selector';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { createSourceResolverRuntime } from '@/shared/services/sources/platform';
import { getTmdbApiKey } from '@/shared/services/sources/plugin-settings';
import { resolveSources } from '@/shared/services/sources/source-resolver';
import { sourceCache } from '@/shared/services/sources/use-source-cache';
import { showAlert } from '@/shared/ui/alert-dialog';
import { DownloadIcon } from '@/shared/ui/icons';
import { toast } from '@/shared/ui/toast';

import type { PlayTarget } from './use-source-picker';

export const SEASON_QUALITY_OPTIONS = [
  { value: '2160', label: 'Up to 4K' },
  { value: '1080', label: 'Up to 1080p' },
  { value: '720', label: 'Up to 720p' },
  { value: '480', label: 'Up to 480p' },
] as const;

/** Queues every listed episode that is not downloaded yet, choosing a source for each up to the picked quality. */
export function useSeasonDownload() {
  const downloads = useDownloads();
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, setPending] = useState<PlayTarget[] | null>(null);
  const [defaultQuality, setDefaultQuality] = useState<string>('1080');
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const run = async (episodes: PlayTarget[], maxHeight: number) => {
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
          const cached = sourceCache.get(item.ref);
          const fromCache =
            cached && cached.status === 'done'
              ? pickDownloadSource(cached.sources, provider, maxHeight)
              : null;
          const source =
            fromCache ??
            (await findDownloadSource(
              (onSource, stop) =>
                resolveSources(item.ref, {
                  plugins,
                  runtime,
                  signal: stop,
                  knownSecrets: apiKey ? [apiKey] : [],
                  onEvent: (event) => event.kind === 'source' && onSource(event.source),
                }),
              { provider, signal, maxHeight },
            ));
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
      showAlert('Download season', `Queued ${queued}. Nothing downloadable for episode ${missed.join(', ')}.`, undefined, {
        icon: DownloadIcon,
      });
    }
  };

  const confirm = (episodes: PlayTarget[]) => {
    const missing = episodes.filter((e) => !findDownload(downloads, e.ref));
    if (missing.length === 0) {
      showAlert('Download season', 'These episodes are already in your downloads.', undefined, {
        icon: DownloadIcon,
      });
      return;
    }
    void getPluginManager().then((manager) => {
      const pref = parsePreferredQuality(getPreferences(manager.store).preferredQuality);
      setDefaultQuality(pref ? String(pref) : '1080');
      setPending(missing);
    });
  };

  const startWithQuality = (value: string) => {
    if (!pending) return;
    const episodes = pending;
    setPending(null);
    const maxHeight = Number(value) || 1080;
    void run(episodes, maxHeight);
  };

  return {
    progress,
    confirm,
    stop: () => abortRef.current?.abort(),
    qualityPicker: pending
      ? {
          count: pending.length,
          selected: defaultQuality,
          options: SEASON_QUALITY_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
          onSelect: startWithQuality,
          onClose: () => setPending(null),
        }
      : null,
  };
}
