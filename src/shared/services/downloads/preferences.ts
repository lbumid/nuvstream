import type { PluginStore } from '../plugins/database.ts';

const KEY = 'download_preferences';

export type DownloadPreferences = {
  /** Downloads that run at once. */
  parallel: number;
  /** Pieces of one HLS or DASH download fetched at once. */
  connections: number;
};

/** The most of either that can be chosen. */
export const MAX_COUNT = 10;
export const DEFAULT_DOWNLOAD_PREFERENCES: DownloadPreferences = { parallel: 2, connections: 4 };

export function getDownloadPreferences(store: PluginStore): DownloadPreferences {
  let saved: Partial<DownloadPreferences> = {};
  try {
    saved = JSON.parse(store.getSetting(KEY) ?? '{}') ?? {};
  } catch {
    // Keep the defaults.
  }
  const count = (value: unknown, fallback: number) =>
    Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_COUNT ? (value as number) : fallback;
  return {
    parallel: count(saved.parallel, DEFAULT_DOWNLOAD_PREFERENCES.parallel),
    connections: count(saved.connections, DEFAULT_DOWNLOAD_PREFERENCES.connections),
  };
}

export function saveDownloadPreferences(store: PluginStore, changes: Partial<DownloadPreferences>): DownloadPreferences {
  const next = { ...getDownloadPreferences(store), ...changes };
  store.setSetting(KEY, JSON.stringify(next));
  return next;
}
