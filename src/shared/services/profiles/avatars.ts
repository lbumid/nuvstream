import type { CharacterAvatar } from './types.ts';

// Metadata only: Node tests import this file and cannot load images. The pictures are mapped in
// shared/ui/avatar-images.ts. A stored ID must never be renamed; add an alias instead.
export const CHARACTER_AVATARS: readonly CharacterAvatar[] = [
  { id: 'kovi', name: 'Kovi', description: 'Curly hair, orange earrings and a teal sweater', ring: ['#F59E0B', '#B45309'] },
  { id: 'noor', name: 'Noor', description: 'Green headscarf and a linen jacket', ring: ['#10B981', '#065F46'] },
  { id: 'ilo', name: 'Ilo', description: 'Child with two hair puffs and a yellow raincoat', ring: ['#FACC15', '#CA8A04'] },
  { id: 'oren', name: 'Oren', description: 'White beard and a mustard cardigan', ring: ['#F97316', '#9A3412'] },
  { id: 'maku', name: 'Maku', description: 'Shaved head and a burgundy hoodie', ring: ['#EF4444', '#7F1D1D'] },
  { id: 'yara', name: 'Yara', description: 'Dark bob and a denim jacket', ring: ['#8B5CF6', '#4C1D95'] },
  { id: 'kofi', name: 'Kofi', description: 'Short twists, blue jacket and headphones', ring: ['#38BDF8', '#075985'] },
  { id: 'linh', name: 'Linh', description: 'Low bun held by a pencil and a painter\'s apron', ring: ['#EC4899', '#831843'] },
  { id: 'arlo', name: 'Arlo', description: 'Freckles, sandy hair and a striped rugby shirt', ring: ['#84CC16', '#3F6212'] },
  { id: 'zuri', name: 'Zuri', description: 'Grey locs and a terracotta wrap', ring: ['#FB7185', '#9F1239'] },
  { id: 'mateo', name: 'Mateo', description: 'Wavy hair, stubble and an olive work shirt', ring: ['#A3A380', '#57572A'] },
];

/** The 18 film and TV characters of earlier builds, which saved profiles may still name. */
export const LEGACY_AVATAR_ALIASES: Readonly<Record<string, string>> = {
  heisenberg: 'kovi',
  jesse: 'oren',
  saul: 'yara',
  gus: 'linh',
  spiderman: 'maku',
  batman: 'mateo',
  ironman: 'arlo',
  deadpool: 'zuri',
  wonderwoman: 'kofi',
  spongebob: 'ilo',
  rick: 'noor',
  homer: 'linh',
  pikachu: 'ilo',
  goku: 'oren',
  finn: 'noor',
  vader: 'mateo',
  joker: 'yara',
  neo: 'arlo',
};

export const DEFAULT_AVATAR_ID = 'kovi';

/** What to show for a stored ID. The stored value itself is left alone. */
export function getCharacterAvatar(avatarId: string): CharacterAvatar {
  const id = Object.hasOwn(LEGACY_AVATAR_ALIASES, avatarId) ? LEGACY_AVATAR_ALIASES[avatarId] : avatarId;
  return (
    CHARACTER_AVATARS.find((a) => a.id === id) ?? CHARACTER_AVATARS.find((a) => a.id === DEFAULT_AVATAR_ID)!
  );
}
