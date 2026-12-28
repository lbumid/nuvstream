import type { TorrentStats } from '../../../../modules/engine';

const PHASES: Record<TorrentStats['phase'], string> = {
  idle: 'Starting P2P engine…',
  starting_engine: 'Starting P2P engine…',
  fetching_metadata: 'Fetching torrent metadata…',
  preparing_stream: 'Preparing torrent stream…',
  streaming: 'Connecting to peers…',
};

export function formatSpeed(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB/s`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB/s`;
  return `${Math.round(bytes)} B/s`;
}

/** The line shown while a torrent connects, loads or rebuffers. */
export function torrentStatus(
  stats: TorrentStats | null,
  options: { bufferedSeconds?: number; hideStats: boolean },
): string {
  const phase = PHASES[stats?.phase ?? 'idle'];
  if (!stats || options.hideStats) return phase;
  const swarm = `${stats.seeds} seeds · ${stats.peers} peers · ${formatSpeed(stats.downloadSpeed)}`;
  if (options.bufferedSeconds !== undefined) {
    return `${Math.max(0, Math.round(options.bufferedSeconds))}s buffered · ${swarm}`;
  }
  if (stats.phase !== 'streaming') return `${phase} · ${swarm}`;
  return `${(stats.downloadedBytes / 1024 / 1024).toFixed(1)} MB downloaded · ${swarm}`;
}
