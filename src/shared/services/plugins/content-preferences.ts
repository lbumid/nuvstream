/** Which extensions are offered and searched: their languages, and whether adult ones are allowed. */

import type { PluginStore } from './database.ts';
import { splitLanguages } from './languages.ts';

const KEY = 'content_preferences';

export type ContentPreferences = {
  /** Language codes to keep. None means every language. */
  languages: string[];
  nsfw: boolean;
  /** Automatically disable providers that fail with robot/Cloudflare verification challenges. */
  autoDisableBotVerification: boolean;
};

export const DEFAULT_CONTENT_PREFERENCES: ContentPreferences = {
  languages: [],
  nsfw: false,
  autoDisableBotVerification: false,
};

export function getContentPreferences(store: PluginStore): ContentPreferences {
  try {
    const saved = JSON.parse(store.getSetting(KEY) ?? '{}') as Partial<ContentPreferences>;
    return {
      languages: Array.isArray(saved.languages) ? saved.languages.filter((l) => typeof l === 'string') : [],
      nsfw: saved.nsfw === true,
      autoDisableBotVerification: saved.autoDisableBotVerification === true,
    };
  } catch {
    return DEFAULT_CONTENT_PREFERENCES;
  }
}

export function saveContentPreferences(store: PluginStore, changes: Partial<ContentPreferences>): ContentPreferences {
  const next = { ...getContentPreferences(store), ...changes };
  store.setSetting(KEY, JSON.stringify(next));
  return next;
}

export const adultAllowed = (types: string[], preferences: ContentPreferences) =>
  preferences.nsfw || !types.some((type) => type.toLowerCase() === 'nsfw');

/** An extension that names no language, or says it has several, is always kept. */
export function languageAllowed(language: string | null, preferences: ContentPreferences): boolean {
  const own = splitLanguages(language).map((l) => l.toLowerCase());
  if (preferences.languages.length === 0 || own.length === 0) return true;
  const wanted = new Set(preferences.languages.map((l) => l.toLowerCase()));
  return own.some((l) => l === 'multi' || l === 'all' || wanted.has(l));
}
