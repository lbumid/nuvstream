import { useEffect, useState } from 'react';
import { create } from 'zustand';

import { isTitleWatched, setTitleWatched } from '@/shared/services/library/watch-progress.repository';
import type { MediaType } from '@/shared/services/metadata/catalog.types';
import { tmdbImageUrl } from '@/shared/services/metadata/tmdb.service';
import { getDatabase } from '@/shared/services/plugins/platform';

const useChanges = create(() => ({ count: 0 }));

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

  const toggle = () =>
    void getDatabase().then((db) => {
      setTitleWatched(db, { mediaKey, title: title.title, posterUrl: tmdbImageUrl(title.posterPath) }, !watched);
      useChanges.setState((s) => ({ count: s.count + 1 }));
    });

  return [watched, toggle];
}
