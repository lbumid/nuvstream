import { useCallback, useEffect, useState } from 'react';

import { getPluginManager } from '../plugins/platform';
import {
  createProfile as storeCreateProfile,
  deleteProfile as storeDeleteProfile,
  loadProfilesState,
  subscribeProfiles,
  switchProfile as storeSwitchProfile,
  updateProfile as storeUpdateProfile,
} from './profile-store';
import type { Profile, ProfileDraft, ProfilesState } from './types';

export function useProfiles() {
  const [state, setState] = useState<ProfilesState>({ profiles: [], activeProfileId: 'default' });
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const manager = await getPluginManager();
    setState(loadProfilesState(manager.store));
  }, []);

  useEffect(() => {
    let active = true;
    reload()
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    const unsubscribe = subscribeProfiles(() => {
      if (active) {
        void reload();
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [reload]);

  const switchProfile = useCallback(async (profileId: string, pin?: string | null) => {
    const manager = await getPluginManager();
    const next = storeSwitchProfile(manager.store, profileId, pin);
    setState(next);
    return next;
  }, []);

  const createProfile = useCallback(async (draft: ProfileDraft, activate = true) => {
    const manager = await getPluginManager();
    const res = storeCreateProfile(manager.store, draft, activate);
    setState(res.state);
    return res.profile;
  }, []);

  const updateProfile = useCallback(async (profileId: string, patch: Partial<ProfileDraft>) => {
    const manager = await getPluginManager();
    const next = storeUpdateProfile(manager.store, profileId, patch);
    setState(next);
    return next;
  }, []);

  const deleteProfile = useCallback(async (profileId: string) => {
    const manager = await getPluginManager();
    const next = storeDeleteProfile(manager.store, profileId);
    setState(next);
    return next;
  }, []);

  const activeProfile: Profile | null =
    state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0] ?? null;

  return {
    profiles: state.profiles,
    activeProfile,
    activeProfileId: state.activeProfileId,
    loading,
    reload,
    switchProfile,
    createProfile,
    updateProfile,
    deleteProfile,
  };
}
