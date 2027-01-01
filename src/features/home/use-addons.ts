import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { fillAddonManifests } from '@/shared/services/addons/load';
import { type Addon, listAddons } from '@/shared/services/addons/store';
import { getPluginManager } from '@/shared/services/plugins/platform';

/** The saved add-ons, read again on return to the page. Null until read. */
export function useAddons() {
  const [addons, setAddons] = useState<Addon[] | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getPluginManager().then(async ({ store }) => {
        if (!active) return;
        setAddons(listAddons(store));
        if ((await fillAddonManifests(store)) && active) setAddons(listAddons(store));
      });
      return () => {
        active = false;
      };
    }, []),
  );
  return addons;
}
