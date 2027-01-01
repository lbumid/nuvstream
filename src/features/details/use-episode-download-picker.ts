import { useRef, useState } from 'react';

import { getDownloadManager, requestDownloadNotifications } from '@/shared/services/downloads/platform';
import { buildDownloadQualityOptions, type DownloadQualityOption } from '@/shared/services/downloads/quality-options';
import { prefetchSources, useCachedSources } from '@/shared/services/sources/use-source-cache';
import { toast } from '@/shared/ui/toast';

import type { PlayTarget } from './use-source-picker';

/**
 * Manages a download quality picker for an individual episode on series pages.
 * Reuses cached/prefetched provider results when available.
 */
export function useEpisodeDownloadPicker() {
  const [target, setTarget] = useState<PlayTarget | null>(null);
  const addingRef = useRef(false);
  const cached = useCachedSources(target?.ref ?? null);

  const pick = (next: PlayTarget) => {
    setTarget(next);
    void prefetchSources(next.ref);
  };

  const close = () => setTarget(null);

  const download = async (option: DownloadQualityOption) => {
    if (!target || addingRef.current) return;
    addingRef.current = true;
    try {
      const manager = await getDownloadManager();
      await requestDownloadNotifications();
      await manager.enqueue(target.heading, option.source, target.ref, target.meta);
      toast(`Download started (${option.label})`);
      setTarget(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    } finally {
      addingRef.current = false;
    }
  };

  const retry = () => {
    if (!target) return;
    void prefetchSources(target.ref, { force: true });
  };

  const fetching = target !== null && (!cached || cached.status === 'idle' || cached.status === 'fetching');
  const options = cached ? buildDownloadQualityOptions(cached.sources, cached.latencies) : [];

  return { target, fetching, options, pick, close, download, retry };
}
