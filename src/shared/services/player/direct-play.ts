import { router } from 'expo-router';

import type { PlayTarget } from '@/features/details/use-source-picker';
import { routes } from '@/shared/navigation/routes';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { sourceCache } from '@/shared/services/sources/use-source-cache';
import { createPlaybackSession } from './playback-session';
import { getPreferences } from './preferences';
import { getResumePosition } from './resume-store';
import { setPendingPlaybackSession } from './session-bridge';
import { rankSourcesForPlay } from './stream-selector';

/**
 * Opens the player immediately without showing a provider list.
 * Uses cached sources when already fetched (ranked by preferred quality and speed);
 * otherwise starts playback resolution inside the player behind the opening screen.
 */
export async function openDirectPlayer(target: PlayTarget): Promise<void> {
  const manager = await getPluginManager();
  const preferredQuality = getPreferences(manager.store).preferredQuality;
  const cached = sourceCache.get(target.ref);
  const readySources =
    cached && cached.sources.length > 0 && cached.status === 'done'
      ? rankSourcesForPlay(cached.sources, preferredQuality, cached.latencies)
      : [];

  const resumeKey = target.meta.resumeKey;
  setPendingPlaybackSession(
    createPlaybackSession(
      target.info.title,
      resumeKey,
      readySources,
      0,
      getResumePosition(manager.store, resumeKey),
      { ...target.info, ref: target.ref },
    ),
  );
  router.push(routes.player());
}
