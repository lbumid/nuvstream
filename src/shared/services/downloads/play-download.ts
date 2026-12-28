import { router } from 'expo-router';

import { createPlaybackSession } from '@/shared/services/player/playback-session';
import { getResumePosition } from '@/shared/services/player/resume-store';
import { setPendingPlaybackSession } from '@/shared/services/player/session-bridge';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { getDownloadManager } from './platform';
import type { DownloadRecord } from './types';

/** Opens a finished download, continuing where this title was last left. */
export async function playDownload(record: DownloadRecord): Promise<void> {
  const source = (await getDownloadManager()).toOfflineStreamSource(record.id);
  if (!source) throw new Error('The downloaded file is missing.');
  const key = record.meta?.resumeKey ?? `offline:${record.id}`;
  const position = getResumePosition((await getPluginManager()).store, key);
  const meta = record.meta;
  const info = meta
    ? {
        title: meta.showTitle,
        posterUrl: meta.posterUrl,
        library: { mediaKey: meta.key },
        backdropUrl: meta.backdropUrl,
        logoUrl: meta.logoUrl,
        episodeLine:
          meta.kind === 'series'
            ? [`S${meta.season ?? 1} E${meta.episode ?? 1}`, meta.episodeName].filter(Boolean).join(' • ')
            : null,
      }
    : undefined;
  setPendingPlaybackSession(createPlaybackSession(record.title, key, [source], 0, position, info));
  router.push('/player');
}
