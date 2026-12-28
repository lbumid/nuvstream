/** The player's switches, kept together under one setting. Defaults are NuvioMobile's. */

import type { PluginStore } from '../plugins/database.ts';

const KEY = 'player_preferences';

export type PlayerPreferences = {
  loadingScreen: boolean;
  pauseScreen: boolean;
  parentalGuide: boolean;
  gestures: boolean;
  holdSpeed: number;
  skipButton: boolean;
  autoSkip: boolean;
  autoPlayNext: boolean;
  stillWatching: boolean;
  subtitleSize: number;
  subtitleColor: string;
  subtitleBackground: boolean;
  subtitleBold: boolean;
  /** How far the subtitles are lifted from the bottom. */
  subtitleLift: number;
};

export const DEFAULT_PREFERENCES: PlayerPreferences = {
  loadingScreen: true,
  pauseScreen: true,
  parentalGuide: true,
  gestures: true,
  holdSpeed: 2,
  skipButton: true,
  autoSkip: false,
  autoPlayNext: false,
  stillWatching: false,
  subtitleSize: 18,
  subtitleColor: '#ffffff',
  subtitleBackground: true,
  subtitleBold: false,
  subtitleLift: 0,
};

/** Anything missing, broken or of the wrong type falls back to its default. */
export function parsePreferences(raw: string | null): PlayerPreferences {
  let saved: Record<string, unknown> = {};
  try {
    saved = JSON.parse(raw ?? '{}') ?? {};
  } catch {
    // Keep the defaults.
  }
  return Object.fromEntries(
    Object.entries(DEFAULT_PREFERENCES).map(([key, fallback]) => [
      key,
      typeof saved[key] === typeof fallback ? saved[key] : fallback,
    ]),
  ) as PlayerPreferences;
}

export const getPreferences = (store: PluginStore) => parsePreferences(store.getSetting(KEY));

export const savePreferences = (store: PluginStore, preferences: PlayerPreferences) =>
  store.setSetting(KEY, JSON.stringify(preferences));
