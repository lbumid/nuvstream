import type { PluginStore } from '../plugins/database.ts';

const PREFIX = 'plugin_settings:';

/** Saves and loads per-plugin JSON settings in SQLite via Drizzle (PM-11). */
export function getPluginSettings(store: PluginStore, pluginId: string): Record<string, unknown> {
  const raw = store.getSetting(`${PREFIX}${pluginId}`);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function savePluginSettings(
  store: PluginStore,
  pluginId: string,
  values: Record<string, unknown>,
): void {
  store.setSetting(`${PREFIX}${pluginId}`, JSON.stringify(values));
}

export function getTmdbApiKey(store: PluginStore): string | null {
  // The key saved in Settings wins over the one built into the app from .env.local.
  const key = store.getSetting('tmdb_api_key')?.trim() || process.env.EXPO_PUBLIC_TMDB_API_KEY?.trim();
  return key ? key : null;
}

export function setTmdbApiKey(store: PluginStore, apiKey: string): void {
  store.setSetting('tmdb_api_key', apiKey.trim());
}

export function getOmdbApiKey(store: PluginStore): string | null {
  // The key(s) saved in Settings win over the one built into the app from .env.local.
  const key = store.getSetting('omdb_api_key')?.trim() || process.env.EXPO_PUBLIC_OMDB_API_KEY?.trim();
  return key ? key : null;
}

export function setOmdbApiKey(store: PluginStore, apiKey: string): void {
  store.setSetting('omdb_api_key', apiKey.trim());
}
