import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { listProgressFor, type WatchProgress } from '@/shared/services/library/watch-progress.repository';
import { getDatabase } from '@/shared/services/plugins/platform';

/** Watch progress of a title's videos, newest first. Read again on return from the player. */
export function useTitleProgress(mediaKey: string) {
  const [progress, setProgress] = useState<WatchProgress[]>([]);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getDatabase().then((db) => active && setProgress(listProgressFor(db, mediaKey)));
      return () => {
        active = false;
      };
    }, [mediaKey]),
  );
  return progress;
}
