export type CharacterAvatar = {
  id: string;
  name: string;
  description: string;
  /** The two stops of the gradient ring drawn round the picture. */
  ring: readonly [string, string];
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
