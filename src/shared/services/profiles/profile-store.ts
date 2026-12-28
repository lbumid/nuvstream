import type { DownloadViewer } from '../downloads/sharing.ts';
import { DEFAULT_AVATAR_ID, getCharacterAvatar } from './avatars.ts';
import type { KeyValueStore, Profile, ProfileDraft, ProfilesState } from './types.ts';

const PROFILES_KEY = 'user_profiles_v1';
export const MAX_PROFILES = 8;
export const MAX_PROFILE_NAME_LENGTH = 24;

const listeners = new Set<() => void>();

export function subscribeProfiles(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyProfilesChanged(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors so other subscribers still update.
    }
  }
}

function normalizePin(pin: string | null | undefined): string | null {
  if (pin === null || pin === undefined) return null;
  const trimmed = pin.trim();
  if (!trimmed) return null;
  if (!/^\d{4}$/.test(trimmed)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  return trimmed;
}

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Profile name cannot be empty.');
  }
  if (trimmed.length > MAX_PROFILE_NAME_LENGTH) {
    return trimmed.slice(0, MAX_PROFILE_NAME_LENGTH);
  }
  return trimmed;
}

function makeDefaultProfile(now = Date.now()): Profile {
  return {
    id: 'default',
    name: 'Profile 1',
    avatarId: DEFAULT_AVATAR_ID,
    isKids: false,
    pin: null,
    createdAt: now,
    updatedAt: now,
  };
}

function sanitizeProfile(raw: Partial<Profile>, index: number, now: number): Profile {
  // Keep an ID this build does not know: the next save writes the whole list, so replacing it here
  // would destroy the choice. getCharacterAvatar picks what to draw instead.
  const avatarId = typeof raw.avatarId === 'string' && raw.avatarId.trim() ? raw.avatarId : DEFAULT_AVATAR_ID;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, MAX_PROFILE_NAME_LENGTH) : `Profile ${index + 1}`;
  const pin = typeof raw.pin === 'string' && /^\d{4}$/.test(raw.pin) ? raw.pin : null;
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : `profile_${index + 1}`,
    name,
    avatarId,
    isKids: Boolean(raw.isKids),
    pin,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
  };
}

function saveState(store: KeyValueStore, state: ProfilesState): ProfilesState {
  store.setSetting(PROFILES_KEY, JSON.stringify(state));
  notifyProfilesChanged();
  return state;
}

const SHARE_DOWNLOADS_KEY = 'share_downloads';

/** On unless switched off: every profile then sees every download. */
export function getShareDownloads(store: KeyValueStore): boolean {
  return store.getSetting(SHARE_DOWNLOADS_KEY) !== 'false';
}

export function setShareDownloads(store: KeyValueStore, shared: boolean): void {
  store.setSetting(SHARE_DOWNLOADS_KEY, String(shared));
  notifyProfilesChanged();
}

export function getDownloadViewer(store: KeyValueStore): DownloadViewer {
  const state = loadProfilesState(store);
  return {
    profileId: state.activeProfileId,
    profileIds: state.profiles.map((p) => p.id),
    shared: getShareDownloads(store),
  };
}

export function loadProfilesState(store: KeyValueStore): ProfilesState {
  const now = Date.now();
  const raw = store.getSetting(PROFILES_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<ProfilesState>;
      const list = Array.isArray(parsed.profiles) ? parsed.profiles.map((p, idx) => sanitizeProfile(p, idx, now)) : [];
      if (list.length > 0) {
        const activeExists = list.some((p) => p.id === parsed.activeProfileId);
        return {
          profiles: list,
          activeProfileId: activeExists && parsed.activeProfileId ? parsed.activeProfileId : list[0].id,
        };
      }
    } catch {
      // Fall through to default initialization.
    }
  }

  const initial: ProfilesState = {
    profiles: [makeDefaultProfile(now)],
    activeProfileId: 'default',
  };
  store.setSetting(PROFILES_KEY, JSON.stringify(initial));
  return initial;
}

export function getActiveProfile(store: KeyValueStore): Profile {
  const state = loadProfilesState(store);
  return state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
}

export function verifyProfilePin(profile: Profile, pin?: string | null): boolean {
  if (!profile.pin) return true;
  return profile.pin === (pin ?? '').trim();
}

export function switchProfile(store: KeyValueStore, profileId: string, pin?: string | null): ProfilesState {
  const state = loadProfilesState(store);
  const target = state.profiles.find((p) => p.id === profileId);
  if (!target) {
    throw new Error('Profile not found.');
  }
  if (!verifyProfilePin(target, pin)) {
    throw new Error('Incorrect PIN.');
  }
  if (state.activeProfileId === target.id) {
    return state;
  }
  return saveState(store, {
    ...state,
    activeProfileId: target.id,
  });
}

export function createProfile(store: KeyValueStore, draft: ProfileDraft, activate = true): { state: ProfilesState; profile: Profile } {
  const state = loadProfilesState(store);
  if (state.profiles.length >= MAX_PROFILES) {
    throw new Error(`You can create up to ${MAX_PROFILES} profiles.`);
  }
  const now = Date.now();
  const avatar = getCharacterAvatar(draft.avatarId);
  const id = `profile_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const profile: Profile = {
    id,
    name: normalizeName(draft.name),
    avatarId: avatar.id,
    isKids: Boolean(draft.isKids),
    pin: normalizePin(draft.pin),
    createdAt: now,
    updatedAt: now,
  };
  const nextState = saveState(store, {
    profiles: [...state.profiles, profile],
    activeProfileId: activate ? profile.id : state.activeProfileId,
  });
  return { state: nextState, profile };
}

export function updateProfile(store: KeyValueStore, profileId: string, patch: Partial<ProfileDraft>): ProfilesState {
  const state = loadProfilesState(store);
  const index = state.profiles.findIndex((p) => p.id === profileId);
  if (index === -1) {
    throw new Error('Profile not found.');
  }
  const current = state.profiles[index];
  const updated: Profile = {
    ...current,
    name: patch.name !== undefined ? normalizeName(patch.name) : current.name,
    // The editor sends the stored ID back unchanged when only other fields are edited.
    avatarId:
      patch.avatarId !== undefined && patch.avatarId !== current.avatarId
        ? getCharacterAvatar(patch.avatarId).id
        : current.avatarId,
    isKids: patch.isKids !== undefined ? Boolean(patch.isKids) : current.isKids,
    pin: patch.pin !== undefined ? normalizePin(patch.pin) : current.pin,
    updatedAt: Date.now(),
  };
  const nextProfiles = [...state.profiles];
  nextProfiles[index] = updated;
  return saveState(store, {
    ...state,
    profiles: nextProfiles,
  });
}

export function deleteProfile(store: KeyValueStore, profileId: string): ProfilesState {
  const state = loadProfilesState(store);
  if (state.profiles.length <= 1) {
    throw new Error('At least one profile must remain.');
  }
  const remaining = state.profiles.filter((p) => p.id !== profileId);
  if (remaining.length === state.profiles.length) {
    throw new Error('Profile not found.');
  }
  const nextActive = state.activeProfileId === profileId ? remaining[0].id : state.activeProfileId;
  return saveState(store, {
    profiles: remaining,
    activeProfileId: nextActive,
  });
}
