export type AvatarCategory = 'breaking-bad' | 'superhero' | 'cartoon' | 'cinema';

export type CharacterAvatar = {
  id: string;
  name: string;
  subtitle: string;
  category: AvatarCategory;
  bgColor: string;
  accentColor: string;
};

export type Profile = {
  id: string;
  name: string;
  avatarId: string;
  isKids: boolean;
  pin: string | null;
  createdAt: number;
  updatedAt: number;
};

export type ProfilesState = {
  profiles: Profile[];
  activeProfileId: string;
};

export type ProfileDraft = {
  name: string;
  avatarId: string;
  isKids?: boolean;
  pin?: string | null;
};

export type KeyValueStore = {
  getSetting(key: string): string | null;
  setSetting(key: string, value: string): void;
};
