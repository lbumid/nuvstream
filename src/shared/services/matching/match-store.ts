import type { PluginStore } from '../plugins/database.ts';
import type { TmdbMediaType } from '../metadata/types.ts';

const PREFIX = 'cs_match:';

export type SavedMatchChoice = {
  tmdbId: number;
  mediaType: TmdbMediaType;
  pluginId: string;
  url: string;
  name: string;
  updatedAt: number;
};

function makeKey(tmdbId: number, mediaType: TmdbMediaType, pluginId: string): string {
  return `${PREFIX}${mediaType}:${tmdbId}:${pluginId}`;
}

export function getSavedMatch(
  store: PluginStore,
  tmdbId: number,
  mediaType: TmdbMediaType,
  pluginId: string,
): SavedMatchChoice | null {
  const raw = store.getSetting(makeKey(tmdbId, mediaType, pluginId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SavedMatchChoice;
  } catch {
    return null;
  }
}

export function saveMatchChoice(
  store: PluginStore,
  choice: Omit<SavedMatchChoice, 'updatedAt'>,
  nowMs = Date.now(),
): void {
  const record: SavedMatchChoice = { ...choice, updatedAt: nowMs };
  store.setSetting(makeKey(choice.tmdbId, choice.mediaType, choice.pluginId), JSON.stringify(record));
}

export function clearMatchChoice(
  store: PluginStore,
  tmdbId: number,
  mediaType: TmdbMediaType,
  pluginId: string,
): void {
  store.setSetting(makeKey(tmdbId, mediaType, pluginId), '');
}
