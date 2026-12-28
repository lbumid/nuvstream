import { useEffect, useState } from 'react';

import { getPluginManager } from '../plugins/platform';
import { getDownloadViewer, subscribeProfiles } from '../profiles/profile-store';
import { getDownloadManager, subscribeDownloads } from './platform';
import { isVisible, type DownloadViewer } from './sharing';
import type { DownloadRecord } from './types';

/** Every profile's downloads, updating as they progress. */
export function useAllDownloads(): DownloadRecord[] {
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

/** The downloads the current profile can see. */
export function useDownloads(): DownloadRecord[] {
  const records = useAllDownloads();
  const [viewer, setViewer] = useState<DownloadViewer | null>(null);
  useEffect(() => {
    let active = true;
    const load = () =>
      void getPluginManager()
        .then((manager) => active && setViewer(getDownloadViewer(manager.store)))
        .catch(() => undefined);
    const stop = subscribeProfiles(load);
    load();
    return () => {
      active = false;
      stop();
    };
  }, []);
  return viewer ? records.filter((record) => isVisible(record, viewer)) : [];
}
