import type { MediaRef } from '../sources/types.ts';
import type { DownloadRecord } from './types.ts';

/** One movie or series in the download library. */
export type LibraryGroup = {
  key: string;
  kind: 'movie' | 'series';
  title: string;
  posterUrl: string | null;
  /** Sorted by season, then episode. */
  items: DownloadRecord[];
  bytes: number;
  completed: number;
  unfinished: number;
};

const groupKey = (record: DownloadRecord) => record.meta?.key ?? record.id;

export function groupDownloads(records: DownloadRecord[]): LibraryGroup[] {
  const groups = new Map<string, LibraryGroup>();
  // Newest first, so the most recently used title leads.
  for (const record of [...records].sort((a, b) => b.createdAt - a.createdAt)) {
    const key = groupKey(record);
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        kind: record.meta?.kind ?? 'movie',
        title: record.meta?.showTitle ?? record.title,
        posterUrl: record.meta?.posterUrl ?? null,
        items: [],
        bytes: 0,
        completed: 0,
        unfinished: 0,
      };
      groups.set(key, group);
    }
    group.items.push(record);
    group.bytes += record.bytesDownloaded;
    if (record.status === 'completed') group.completed++;
    else group.unfinished++;
  }
  for (const group of groups.values()) {
    group.items.sort(
      (a, b) =>
        (a.meta?.season ?? 0) - (b.meta?.season ?? 0) ||
        (a.meta?.episode ?? 0) - (b.meta?.episode ?? 0) ||
        a.createdAt - b.createdAt,
    );
  }
  return [...groups.values()];
}

export function sameMedia(a: MediaRef, b: MediaRef): boolean {
  if (a.kind === 'cloudstream') {
    return b.kind === 'cloudstream' && a.pluginId === b.pluginId && a.scope === b.scope && a.data === b.data;
  }
  if (a.kind === 'addon') return b.kind === 'addon' && a.addonId === b.addonId && a.type === b.type && a.id === b.id;
  if (b.kind !== 'tmdb' || a.id !== b.id || a.type !== b.type) return false;
  return a.type === 'movie' || (b.type === 'tv' && a.season === b.season && a.episode === b.episode);
}

/** The download of a movie or episode, preferring a finished one. */
export function findDownload(records: DownloadRecord[], ref: MediaRef): DownloadRecord | null {
  const matches = records.filter((r) => r.status !== 'canceled' && r.mediaRef && sameMedia(r.mediaRef, ref));
  return matches.find((r) => r.status === 'completed') ?? matches[0] ?? null;
}

export function percent(record: DownloadRecord): number | null {
  if (!record.totalBytes || record.totalBytes <= 0) return null;
  return Math.min(100, Math.round((record.bytesDownloaded / record.totalBytes) * 100));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
