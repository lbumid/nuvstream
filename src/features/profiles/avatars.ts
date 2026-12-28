import type { AvatarCategory, CharacterAvatar } from './types';

export const AVATAR_CATEGORIES: { id: 'all' | AvatarCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'breaking-bad', label: 'Breaking Bad' },
  { id: 'superhero', label: 'Superheroes' },
  { id: 'cartoon', label: 'Cartoons' },
  { id: 'cinema', label: 'Cinema' },
];

export const CHARACTER_AVATARS: readonly CharacterAvatar[] = [
  // Breaking Bad
  {
    id: 'heisenberg',
    name: 'Heisenberg',
    subtitle: 'Breaking Bad',
    category: 'breaking-bad',
    bgColor: '#1f4d36',
    accentColor: '#eab308',
  },
  {
    id: 'jesse',
    name: 'Jesse Pinkman',
    subtitle: 'Breaking Bad',
    category: 'breaking-bad',
    bgColor: '#7c2d12',
    accentColor: '#f59e0b',
  },
  {
    id: 'saul',
    name: 'Saul Goodman',
    subtitle: 'Better Call Saul',
    category: 'breaking-bad',
    bgColor: '#3b245e',
    accentColor: '#fb7185',
  },
  {
    id: 'gus',
    name: 'Gus Fring',
    subtitle: 'Los Pollos',
    category: 'breaking-bad',
    bgColor: '#854d0e',
    accentColor: '#38bdf8',
  },

  // Superheroes
  {
    id: 'spiderman',
    name: 'Spider-Man',
    subtitle: 'Marvel',
    category: 'superhero',
    bgColor: '#991b1b',
    accentColor: '#2563eb',
  },
  {
    id: 'batman',
    name: 'Batman',
    subtitle: 'Gotham',
    category: 'superhero',
    bgColor: '#1e293b',
    accentColor: '#facc15',
  },
  {
    id: 'ironman',
    name: 'Iron Man',
    subtitle: 'Stark',
    category: 'superhero',
    bgColor: '#7f1d1d',
    accentColor: '#fbbf24',
  },
  {
    id: 'deadpool',
    name: 'Deadpool',
    subtitle: 'Merc',
    category: 'superhero',
    bgColor: '#450a0a',
    accentColor: '#ef4444',
  },
  {
    id: 'wonderwoman',
    name: 'Wonder Woman',
    subtitle: 'Themyscira',
    category: 'superhero',
    bgColor: '#1e3a8a',
    accentColor: '#f59e0b',
  },

  // Cartoons
  {
    id: 'spongebob',
    name: 'SpongeBob',
    subtitle: 'Bikini Bottom',
    category: 'cartoon',
    bgColor: '#0369a1',
    accentColor: '#fde047',
  },
  {
    id: 'rick',
    name: 'Rick Sanchez',
    subtitle: 'C-137',
    category: 'cartoon',
    bgColor: '#164e63',
    accentColor: '#67e8f9',
  },
  {
    id: 'homer',
    name: 'Homer',
    subtitle: 'Springfield',
    category: 'cartoon',
    bgColor: '#be185d',
    accentColor: '#facc15',
  },
  {
    id: 'pikachu',
    name: 'Pikachu',
    subtitle: 'Electric',
    category: 'cartoon',
    bgColor: '#b45309',
    accentColor: '#fde047',
  },
  {
    id: 'goku',
    name: 'Goku',
    subtitle: 'Saiyan',
    category: 'cartoon',
    bgColor: '#c2410c',
    accentColor: '#38bdf8',
  },
  {
    id: 'finn',
    name: 'Finn',
    subtitle: 'Ooo',
    category: 'cartoon',
    bgColor: '#047857',
    accentColor: '#60a5fa',
  },

  // Cinema
  {
    id: 'vader',
    name: 'Darth Vader',
    subtitle: 'Empire',
    category: 'cinema',
    bgColor: '#18181b',
    accentColor: '#dc2626',
  },
  {
    id: 'joker',
    name: 'Joker',
    subtitle: 'Chaos',
    category: 'cinema',
    bgColor: '#4c1d95',
    accentColor: '#22c55e',
  },
  {
    id: 'neo',
    name: 'Neo',
    subtitle: 'The Matrix',
    category: 'cinema',
    bgColor: '#052e16',
    accentColor: '#4ade80',
  },
];

export const DEFAULT_AVATAR_ID = 'heisenberg';

export function getCharacterAvatar(avatarId: string): CharacterAvatar {
  return CHARACTER_AVATARS.find((a) => a.id === avatarId) ?? CHARACTER_AVATARS[0];
}
