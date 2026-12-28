import { formatBytes, percent } from './library.ts';
import type { DownloadRecord } from './types.ts';

/** Speed is averaged over this long, because streams arrive in pieces. */
const WINDOW_MS = 8000;
const MIN_SPAN_MS = 1000;

/** Measures how fast each running download goes. */
export function createSpeedTracker() {
  const samples = new Map<string, { at: number; bytes: number }[]>();
  return {
    update(records: DownloadRecord[], now: number): void {
      const running = new Set<string>();
      for (const record of records) {
        if (record.status !== 'downloading') continue;
        running.add(record.id);
        const list = samples.get(record.id) ?? [];
        const last = list.at(-1);
        // The file was started again from the beginning.
        if (last && record.bytesDownloaded < last.bytes) list.length = 0;
        if (last?.bytes !== record.bytesDownloaded) list.push({ at: now, bytes: record.bytesDownloaded });
        while (list.length > 2 && now - list[1]!.at > WINDOW_MS) list.shift();
        samples.set(record.id, list);
      }
      for (const id of samples.keys()) if (!running.has(id)) samples.delete(id);
    },
    /** Bytes per second, or null until there is enough to go by. */
    speed(id: string, now: number): number | null {
      const list = samples.get(id);
      const first = list?.[0];
      const last = list?.at(-1);
      if (!first || !last || now - first.at < MIN_SPAN_MS || last.bytes <= first.bytes) return null;
      return ((last.bytes - first.bytes) / (now - first.at)) * 1000;
    },
  };
}

export function formatTimeLeft(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s left`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min left`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min left`;
}

/** "45% · 120.0 MB of 260.0 MB", with "about" where a stream's size is only estimated. */
export function progressText(record: DownloadRecord): string {
  const pct = percent(record);
  if (record.status === 'queued' && record.bytesDownloaded === 0) return 'Waiting to download';
  if (pct === null) return formatBytes(record.bytesDownloaded);
  const estimated = record.streamType === 'hls' || record.streamType === 'dash';
  return `${pct}% · ${formatBytes(record.bytesDownloaded)} of ${estimated ? 'about ' : ''}${formatBytes(record.totalBytes!)}`;
}

/** "3.2 MB/s · 1 min left", the state when it is not running, or null when there is nothing to say yet. */
export function paceText(record: DownloadRecord, speed: number | null): string | null {
  if (record.status !== 'downloading') {
    return { queued: 'Queued', paused: 'Paused', failed: 'Failed', canceled: 'Canceled', completed: null }[record.status];
  }
  if (!speed) return null;
  const left = record.totalBytes ? (record.totalBytes - record.bytesDownloaded) / speed : null;
  return [`${formatBytes(speed)}/s`, left !== null && left > 0 ? formatTimeLeft(left) : null].filter(Boolean).join(' · ');
}

/** How much of a movie or of all of a series' downloads is done, from 0 to 1. Null while unknown. */
export function overallProgress(records: DownloadRecord[]): number | null {
  const items = records.filter((r) => r.status !== 'canceled');
  if (items.length === 0) return null;
  let known = false;
  let sum = 0;
  for (const item of items) {
    const pct = item.status === 'completed' ? 100 : percent(item);
    if (pct !== null) known = true;
    sum += pct ?? 0;
  }
  return known ? sum / items.length / 100 : null;
}
