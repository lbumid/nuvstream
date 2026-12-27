import { router } from 'expo-router';

import { createPlaybackSession } from '../player/playbackSession';
import { getResumePosition } from '../player/resumeStore';
import { setPendingPlaybackSession } from '../player/sessionBridge';
import { getPluginManager } from '../plugins/platform';
import { getDownloadManager } from './platform';
import type { DownloadRecord } from './types';

/** Opens a finished download, continuing where this title was last left. */
export async function playDownload(record: DownloadRecord): Promise<void> {
  const source = (await getDownloadManager()).toOfflineStreamSource(record.id);
  if (!source) throw new Error('The downloaded file is missing.');
  const key = record.meta?.resumeKey ?? `offline:${record.id}`;
  const position = getResumePosition((await getPluginManager()).store, key);
  setPendingPlaybackSession(createPlaybackSession(record.title, key, [source], 0, position));
  router.push('/player');
}
