import type { StreamSource } from '../sources/types.ts';
import type { DownloadRecord } from './types.ts';

/** Finds the source a download came from among freshly resolved ones, or null if it is gone. */
export function pickRefreshedSource(
  record: Pick<DownloadRecord, 'provider' | 'streamType' | 'quality' | 'sourceTitle'>,
  sources: StreamSource[],
): StreamSource | null {
  // Another type or quality would not continue the same file.
  const same = sources.filter(
    (s) =>
      s.downloadable &&
      s.provider === record.provider &&
      s.type === record.streamType &&
      (s.quality ?? null) === record.quality,
  );
  const exact = same.find((s) => (s.title ?? null) === record.sourceTitle);
  return exact ?? (same.length === 1 ? same[0]! : null);
}
