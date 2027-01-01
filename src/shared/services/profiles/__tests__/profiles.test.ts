import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { CHARACTER_AVATARS, DEFAULT_AVATAR_ID, getCharacterAvatar, LEGACY_AVATAR_ALIASES } from '../avatars.ts';
import {
  createProfile,
  deleteProfile,
  getActiveProfile,
  loadProfilesState,
  MAX_PROFILES,
  switchProfile,
  updateProfile,
} from '../profile-store.ts';
import type { KeyValueStore } from '../types.ts';

function makeMemoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getSetting: (key) => map.get(key) ?? null,
    setSetting: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('profiles and avatars', () => {
  it('gives every avatar a unique ID and name, a picture and a line in the image map', () => {
    const assets = new URL('../../../../../assets/avatars/', import.meta.url);
    const imageMap = readFileSync(new URL('../../../ui/avatar-images.ts', import.meta.url), 'utf8');
    const ids = CHARACTER_AVATARS.map((a) => a.id);

    assert.equal(new Set(ids).size, ids.length);
    assert.equal(new Set(CHARACTER_AVATARS.map((a) => a.name)).size, ids.length);
    for (const id of ids) {
      assert.ok(existsSync(new URL(`${id}.webp`, assets)), id);
      assert.ok(imageMap.includes(`${id}: require('../../../assets/avatars/${id}.webp')`), id);
    }
    const files = readdirSync(assets).filter((f) => f.endsWith('.webp'));
    assert.equal(files.length, ids.length);
  });

  it('gives the first eight profiles and the first eight old characters different pictures', () => {
    // The editor suggests CHARACTER_AVATARS[profiles.length % length] for each new profile (profiles.tsx).
    const suggested = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => CHARACTER_AVATARS[n % CHARACTER_AVATARS.length].id);
    assert.equal(new Set(suggested).size, 8, suggested.join(', '));

    const oldFirstEight = ['heisenberg', 'jesse', 'saul', 'gus', 'spiderman', 'batman', 'ironman', 'deadpool'];
    const mapped = oldFirstEight.map((old) => getCharacterAvatar(old).id);
    assert.equal(new Set(mapped).size, 8, mapped.join(', '));
  });

  it('shows the default for an unknown ID and a mapped avatar for each of the 18 old ones', () => {
    assert.equal(DEFAULT_AVATAR_ID, 'kovi');
    assert.equal(getCharacterAvatar('unknown-id').id, DEFAULT_AVATAR_ID);
    assert.equal(getCharacterAvatar('toString').id, DEFAULT_AVATAR_ID);

    const aliases = Object.entries(LEGACY_AVATAR_ALIASES);
    assert.equal(aliases.length, 18);
    for (const [old, id] of aliases) {
      assert.equal(getCharacterAvatar(old).id, id, old);
      assert.ok(CHARACTER_AVATARS.some((a) => a.id === id), old);
    }
  });

  it('leaves a stored old ID alone until another avatar is picked', () => {
    const store = makeMemoryStore();
    const saved = { id: 'default', name: 'Profile 1', avatarId: 'jesse' };
    store.setSetting('user_profiles_v1', JSON.stringify({ profiles: [saved], activeProfileId: 'default' }));

    updateProfile(store, saved.id, { name: 'Renamed', avatarId: 'jesse' });
    assert.equal(getActiveProfile(store).avatarId, 'jesse');
    updateProfile(store, saved.id, { avatarId: 'noor' });
    assert.equal(getActiveProfile(store).avatarId, 'noor');
  });

  it('initializes a default profile when storage is empty', () => {
    const store = makeMemoryStore();
    const state = loadProfilesState(store);
    assert.equal(state.profiles.length, 1);
    assert.equal(state.activeProfileId, state.profiles[0].id);
    assert.equal(getActiveProfile(store).name, 'Profile 1');
  });

  it('creates, updates, switches, and enforces PIN locks on profiles', () => {
    const store = makeMemoryStore();
    loadProfilesState(store);

    const { profile: second } = createProfile(store, {
      name: 'Jesse',
      avatarId: 'oren',
      isKids: false,
      pin: '1234',
    });
    assert.equal(getActiveProfile(store).id, second.id);

    // Switch back to default, then require PIN to switch into Jesse.
    const defaultId = loadProfilesState(store).profiles[0].id;
    switchProfile(store, defaultId);
    assert.equal(getActiveProfile(store).id, defaultId);

    assert.throws(() => switchProfile(store, second.id, '9999'), /Incorrect PIN/);
    switchProfile(store, second.id, '1234');
    assert.equal(getActiveProfile(store).id, second.id);

    updateProfile(store, second.id, { name: 'Heisenberg', avatarId: 'noor', isKids: true, pin: null });
    const updated = getActiveProfile(store);
    assert.equal(updated.name, 'Heisenberg');
    assert.equal(updated.avatarId, 'noor');
    assert.equal(updated.isKids, true);
    assert.equal(updated.pin, null);
  });

  it('prevents deleting the last profile and switches active profile when deleting current', () => {
    const store = makeMemoryStore();
    const initial = loadProfilesState(store);
    assert.throws(() => deleteProfile(store, initial.profiles[0].id), /At least one profile/);

    const { profile: second } = createProfile(store, { name: 'Spider-Man', avatarId: 'maku' });
    assert.equal(getActiveProfile(store).id, second.id);

    const afterDelete = deleteProfile(store, second.id);
    assert.equal(afterDelete.profiles.length, 1);
    assert.equal(afterDelete.activeProfileId, initial.profiles[0].id);
  });

  it('keeps an avatar ID this build does not know through every save', () => {
    const store = makeMemoryStore();
    const saved = { id: 'default', name: 'Profile 1', avatarId: 'from-a-newer-build' };
    store.setSetting('user_profiles_v1', JSON.stringify({ profiles: [saved], activeProfileId: 'default' }));
    const storedAvatarId = () => JSON.parse(store.getSetting('user_profiles_v1')!).profiles[0].avatarId;

    assert.equal(loadProfilesState(store).profiles[0].avatarId, saved.avatarId);

    const { profile: second } = createProfile(store, { name: 'Jesse', avatarId: 'oren' });
    assert.equal(storedAvatarId(), saved.avatarId);
    switchProfile(store, saved.id);
    assert.equal(storedAvatarId(), saved.avatarId);
    updateProfile(store, second.id, { name: 'Walt' });
    assert.equal(storedAvatarId(), saved.avatarId);
    // The profile editor saves every field, including the avatar it opened with.
    updateProfile(store, saved.id, { name: 'Renamed', avatarId: saved.avatarId });
    assert.equal(storedAvatarId(), saved.avatarId);
    deleteProfile(store, second.id);
    assert.equal(storedAvatarId(), saved.avatarId);

    // Picking another avatar still replaces it.
    updateProfile(store, saved.id, { avatarId: 'oren' });
    assert.equal(storedAvatarId(), 'oren');
  });

  it('enforces max profile count and valid PIN format', () => {
    const store = makeMemoryStore();
    loadProfilesState(store);
    assert.throws(() => createProfile(store, { name: 'BadPin', avatarId: 'noor', pin: '12' }), /4 digits/);

    for (let i = 1; i < MAX_PROFILES; i++) {
      createProfile(store, { name: `User ${i + 1}`, avatarId: 'ilo' }, false);
    }
    assert.throws(() => createProfile(store, { name: 'Overflow', avatarId: 'oren' }), /up to 8 profiles/);
  });
});
