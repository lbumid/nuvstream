import engine, { type TorrentStats } from '@engine';
import { useCallback, useEffect, useState } from 'react';

import { getPluginManager } from '@/shared/services/plugins/platform';
import type { StreamSource } from '@/shared/services/sources/types';
import { buildMagnet } from './magnet';
import { type TorrentSettings, getTorrentSettings, saveTorrentSettings } from './settings';

/**
 * Runs the torrent engine for the player's current source. For any other source it does nothing.
 * `url` is the address to play once the torrent is ready.
 */
export function useTorrent(source: StreamSource | null) {
  const torrent = source?.torrent ?? null;
  const [settings, setSettings] = useState<TorrentSettings | null>(null);
  const [ready, setReady] = useState<{ id: string; url: string } | null>(null);
  const [stats, setStats] = useState<TorrentStats | null>(null);
  /** Kept with its source, so the next one is not blamed for it. */
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const id = torrent ? source!.id : null;

  useEffect(() => {
    if (id) void getPluginManager().then((m) => setSettings(getTorrentSettings(m.store)));
  }, [id]);

  const enable = useCallback(async () => {
    const manager = await getPluginManager();
    setSettings(saveTorrentSettings(manager.store, { enabled: true }));
  }, []);

  const enabled = settings?.enabled ?? false;
  useEffect(() => {
    setReady(null);
    setStats(null);
    setError(null);
    if (!torrent || !id || !settings?.enabled) return;
    let active = true;
    const { profile, cache, uploadLimit } = settings;
    engine
      .torrentStart(buildMagnet(torrent), torrent.fileIndex, torrent.fileName, { profile, cache, uploadLimit })
      .then((url) => active && setReady({ id, url }))
      .catch((err: unknown) => active && setError({ id, message: err instanceof Error ? err.message : String(err) }));
    const timer = setInterval(() => {
      void engine.torrentStats().then((next) => {
        if (!active) return;
        setStats(next);
        if (next.error) setError({ id, message: next.error });
      });
    }, 500);
    return () => {
      active = false;
      clearInterval(timer);
      void engine.torrentShutdown().catch(() => undefined);
    };
    // The source id stands for the torrent, so a re-render does not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, enabled]);

  return {
    isTorrent: torrent !== null,
    needsConsent: torrent !== null && settings !== null && !settings.enabled,
    url: ready && ready.id === id ? ready.url : null,
    hideStats: settings?.hideStats ?? false,
    stats,
    error: error && error.id === id ? error.message : null,
    enable,
  };
}
