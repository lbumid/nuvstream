import { useCallback, useEffect, useState } from 'react';

import { getPluginManager } from '@/shared/services/plugins/platform';
import { DEFAULT_PREFERENCES, getPreferences, type PlayerPreferences, savePreferences } from './preferences';

export function usePreferences() {
  const [preferences, setPreferences] = useState<PlayerPreferences>(DEFAULT_PREFERENCES);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    void getPluginManager().then((m) => {
      setPreferences(getPreferences(m.store));
      setLoaded(true);
    });
  }, []);
  const update = useCallback((change: Partial<PlayerPreferences>) => {
    void getPluginManager().then((m) => {
      const next = { ...getPreferences(m.store), ...change };
      savePreferences(m.store, next);
      setPreferences(next);
    });
  }, []);
  return [preferences, update, loaded] as const;
}
