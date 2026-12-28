import { percent } from './library.ts';
import { paceText, progressText } from './progress.ts';
import type { DownloadRecord, DownloadStatus } from './types.ts';

export type DownloadNotification = {
  id: string;
  title: string;
  text: string;
  progress: number;
  state: DownloadStatus;
};

/** Android drops notifications that are updated too often. */
const MIN_INTERVAL_MS = 1000;

/** Works out which download notifications to show or remove after a change to the list. */
export function createNotificationTracker() {
  const shown = new Map<string, { state: DownloadStatus; text: string; at: number }>();
  return (records: DownloadRecord[], now: number, speed: (id: string) => number | null = () => null) => {
    const show: DownloadNotification[] = [];
    const dismiss: string[] = [];
    const present = new Set<string>();
    for (const record of records) {
      if (record.status === 'canceled') continue;
      present.add(record.id);
      const last = shown.get(record.id);
      // Downloads finished or failed in an earlier run are old news.
      if (!last && (record.status === 'completed' || record.status === 'failed')) continue;
      const pct = percent(record);
      const text = {
        queued: 'Waiting to download',
        downloading: [progressText(record), paceText(record, speed(record.id))].filter(Boolean).join(' · '),
        paused: pct === null ? 'Paused' : `Paused · ${pct}%`,
        completed: 'Download done',
        failed: 'Download failed',
        canceled: '',
      }[record.status];
      if (last?.state === record.status && (last.text === text || now - last.at < MIN_INTERVAL_MS)) continue;
      shown.set(record.id, { state: record.status, text, at: now });
      show.push({ id: record.id, title: record.title, text, progress: pct ?? -1, state: record.status });
    }
    for (const id of shown.keys()) {
      if (present.has(id)) continue;
      shown.delete(id);
      dismiss.push(id);
    }
    return { show, dismiss };
  };
}
