import { useEffect, useState } from 'react';
import { create } from 'zustand';

import { showAlert } from '@/shared/ui/alert-dialog';

import { isTitleWatched, setTitleWatched } from '@/shared/services/library/watch-progress.repository';
import type { MediaType } from '@/shared/services/metadata/catalog.types';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { getDatabase } from '@/shared/services/plugins/platform';
import { isSimklSyncing, onLibrarySynced, pushToSimkl, unwatchShowEverywhere } from '@/shared/services/sync/service';

const useChanges = create(() => ({ count: 0 }));

const bump = () => useChanges.setState((s) => ({ count: s.count + 1 }));
onLibrarySynced(bump);

/** Counts the titles marked watched or unwatched by hand, for screens that have to read progress again. */
export const useWatchedChanges = () => useChanges((s) => s.count);

/**
 * Whether a title is marked watched, and the switch for it.
 * `focused` reads it again on return to a screen, as playing an episode can change it.
 */
export function useWatched(
  title: { titleId: number; mediaType: MediaType; title: string; posterPath: string | null },
  focused = true,
): [boolean, () => void] {
  const [watched, setWatched] = useState(false);
  const changes = useWatchedChanges();
  const mediaKey = `tmdb:${title.mediaType}:${title.titleId}`;

  useEffect(() => {
    void getDatabase().then((db) => setWatched(isTitleWatched(db, mediaKey)));
  }, [mediaKey, changes, focused]);

  const apply = async () => {
    const db = await getDatabase();
    setTitleWatched(db, { mediaKey, title: title.title, posterUrl: tmdbImageUrl(title.posterPath) }, !watched);
    bump();
    await pushToSimkl({ kind: 'watched', mediaType: title.mediaType, titleId: title.titleId, watched: !watched });
  };

  const toggle = () =>
    void (async () => {
      if (!watched || title.mediaType !== 'tv' || !(await isSimklSyncing())) return apply();
      showAlert(
        'Remove from Simkl?',
        `This removes ${title.title} from your Simkl account, with every watched episode and your rating, including ones from other apps. It cannot be undone.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: () => void unwatchShowEverywhere(title.titleId).then(bump),
          },
        ],
      );
    })();

  return [watched, toggle];
}
