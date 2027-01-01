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
  /** Leave out sound descriptions and speaker names. */
  hideSdh: boolean;
  /** Draw ASS/SSA subtitles with their own fonts, colors and positions. */
  styledSubtitles: boolean;
  /** Languages to use when the remembered ones are missing. Empty for none. */
  secondAudio: string;
  secondSubtitle: string;
  /** `auto` plays with ExoPlayer and turns to MPV for what it cannot play. */
  engine: string;
  /** Louder than the source, in decibels. */
  gainDb: number;
  nightMode: string;
  /** Milliseconds the sound is late, by the device it plays on. */
  audioDelays: Record<string, number>;
  /** 2 or 6 speakers to mix surround sound down to. 0 leaves it to the phone. */
  channels: number;
  rememberBrightness: boolean;
  /** The brightness of the last video, or -1. */
  brightness: number;
  bufferSeconds: number;
  /** Megabytes of video kept on the phone. 0 for none. */
  cacheMb: number;
  /** Skip times for anime from AniSkip. */
  animeSkip: boolean;
  /** Turns on Anime-Skip.com, which needs a client id of one's own. */
  animeSkipClientId: string;
  /** Preferred stream quality for direct play (`auto`, `2160`, `1080`, `720`, `480`). */
  preferredQuality: string;
  /** Open the provider/source picker sheet on Play instead of going directly to the player. */
  showProviderPicker: boolean;
  /** After 5s of buffering, lower resolution if no faster same-quality server is available. */
  autoLowerQualityOnBuffer: boolean;
};

export const ENGINES = [['auto', 'Automatic'], ['exo', 'ExoPlayer'], ['mpv', 'MPV']] as const;
export const NIGHT_MODES = [['off', 'Off'], ['light', 'Light'], ['medium', 'Medium'], ['strong', 'Strong']] as const;
export const MAX_GAIN_DB = 10;
export const MAX_AUDIO_DELAY_MS = 60_000;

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
  hideSdh: false,
  styledSubtitles: true,
  secondAudio: '',
  secondSubtitle: '',
  engine: 'auto',
  gainDb: 0,
  nightMode: 'off',
  audioDelays: {},
  channels: 0,
  rememberBrightness: false,
  brightness: -1,
  bufferSeconds: 20,
  cacheMb: 0,
  animeSkip: true,
  animeSkipClientId: '',
  preferredQuality: 'auto',
  showProviderPicker: false,
  autoLowerQualityOnBuffer: true,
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
      typeof saved[key] === typeof fallback && saved[key] !== null ? saved[key] : fallback,
    ]),
  ) as PlayerPreferences;
}

export const getPreferences = (store: PluginStore) => parsePreferences(store.getSetting(KEY));

export const savePreferences = (store: PluginStore, preferences: PlayerPreferences) =>
  store.setSetting(KEY, JSON.stringify(preferences));
