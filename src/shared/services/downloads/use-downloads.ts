import { useEffect, useState } from 'react';

import { getDownloadManager, subscribeDownloads } from './platform';
import type { DownloadRecord } from './types';

/** All downloads, updating as they progress. */
export function useDownloads(): DownloadRecord[] {
  const [records, setRecords] = useState<DownloadRecord[]>([]);
  useEffect(() => {
    let active = true;
    const stop = subscribeDownloads(setRecords);
    getDownloadManager()
      .then((dm) => active && setRecords(dm.list()))
      .catch(() => undefined);
    return () => {
      active = false;
      stop();
    };
  }, []);
  return records;
}
