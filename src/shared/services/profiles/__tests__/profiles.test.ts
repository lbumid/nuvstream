import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AVATAR_CATEGORIES, CHARACTER_AVATARS, getCharacterAvatar } from '../avatars.ts';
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

describe('profiles and character avatars', () => {
  it('provides illustrated avatars across Breaking Bad, superheroes, cartoons, and cinema', () => {
    const categories = new Set(CHARACTER_AVATARS.map((a) => a.category));
    assert.ok(categories.has('breaking-bad'));
    assert.ok(categories.has('superhero'));
    assert.ok(categories.has('cartoon'));
    assert.ok(categories.has('cinema'));
    assert.ok(AVATAR_CATEGORIES.length >= 5);
    assert.equal(getCharacterAvatar('heisenberg').id, 'heisenberg');
    assert.equal(getCharacterAvatar('unknown-id').id, CHARACTER_AVATARS[0].id);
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
      avatarId: 'jesse',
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

    updateProfile(store, second.id, { name: 'Heisenberg', avatarId: 'heisenberg', isKids: true, pin: null });
    const updated = getActiveProfile(store);
    assert.equal(updated.name, 'Heisenberg');
    assert.equal(updated.avatarId, 'heisenberg');
    assert.equal(updated.isKids, true);
    assert.equal(updated.pin, null);
  });

  it('prevents deleting the last profile and switches active profile when deleting current', () => {
    const store = makeMemoryStore();
    const initial = loadProfilesState(store);
    assert.throws(() => deleteProfile(store, initial.profiles[0].id), /At least one profile/);

    const { profile: second } = createProfile(store, { name: 'Spider-Man', avatarId: 'spiderman' });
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

    const { profile: second } = createProfile(store, { name: 'Jesse', avatarId: 'jesse' });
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
    updateProfile(store, saved.id, { avatarId: 'jesse' });
    assert.equal(storedAvatarId(), 'jesse');
  });

  it('enforces max profile count and valid PIN format', () => {
    const store = makeMemoryStore();
    loadProfilesState(store);
    assert.throws(() => createProfile(store, { name: 'BadPin', avatarId: 'rick', pin: '12' }), /4 digits/);

    for (let i = 1; i < MAX_PROFILES; i++) {
      createProfile(store, { name: `User ${i + 1}`, avatarId: 'pikachu' }, false);
    }
    assert.throws(() => createProfile(store, { name: 'Overflow', avatarId: 'goku' }), /up to 8 profiles/);
  });
});
