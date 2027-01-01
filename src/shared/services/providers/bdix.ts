/** Ordered priority list of BDIX providers, fetched first when resolving streams. */

import type { PluginStore } from '../plugins/database.ts';

const KEY = 'bdix_providers';

export type BdixPreferences = {
  /** Provider or plugin IDs ordered from highest priority (#1 at index 0). */
  ids: string[];
};

export const DEFAULT_BDIX_PREFERENCES: BdixPreferences = { ids: [] };

export function parseBdixPreferences(raw: string | null): BdixPreferences {
  if (!raw) return DEFAULT_BDIX_PREFERENCES;
  try {
    const parsed = JSON.parse(raw) as { ids?: unknown };
    if (!Array.isArray(parsed?.ids)) return DEFAULT_BDIX_PREFERENCES;
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of parsed.ids) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      ids.push(trimmed);
    }
    return { ids };
  } catch {
    return DEFAULT_BDIX_PREFERENCES;
  }
}

export const getBdixPreferences = (store: PluginStore): BdixPreferences =>
  parseBdixPreferences(store.getSetting(KEY));

export const saveBdixPreferences = (store: PluginStore, prefs: BdixPreferences): void =>
  store.setSetting(KEY, JSON.stringify(prefs));

/** 0-based priority index for a provider/plugin, or -1 if it is not marked as BDIX. */
export function bdixPriorityOf(
  ids: readonly string[],
  target: { id?: string; pluginId: string },
): number {
  if (target.id) {
    const byId = ids.indexOf(target.id);
    if (byId >= 0) return byId;
  }
  return ids.indexOf(target.pluginId);
}

export const isBdixProvider = (ids: readonly string[], id: string): boolean => ids.includes(id);

export function toggleBdixProvider(prefs: BdixPreferences, id: string): BdixPreferences {
  if (prefs.ids.includes(id)) {
    return { ids: prefs.ids.filter((item) => item !== id) };
  }
  return { ids: [...prefs.ids, id] };
}

export function moveBdixProvider(
  prefs: BdixPreferences,
  id: string,
  direction: 'up' | 'down',
): BdixPreferences {
  const index = prefs.ids.indexOf(id);
  if (index < 0) return prefs;
  const nextIndex = direction === 'up' ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= prefs.ids.length) return prefs;
  const ids = [...prefs.ids];
  const [item] = ids.splice(index, 1);
  ids.splice(nextIndex, 0, item!);
  return { ids };
}

/**
 * Sorts items stably so BDIX entries come first in their priority order,
 * followed by non-BDIX entries in their original order.
 */
export function sortByBdixPriority<T>(
  items: readonly T[],
  ids: readonly string[],
  keyOf: (item: T) => { id?: string; pluginId: string },
): T[] {
  if (ids.length === 0) return [...items];
  return items
    .map((item, index) => ({ item, index, priority: bdixPriorityOf(ids, keyOf(item)) }))
    .sort((a, b) => {
      const aIsBdix = a.priority >= 0;
      const bIsBdix = b.priority >= 0;
      if (aIsBdix && bIsBdix) return a.priority - b.priority;
      if (aIsBdix) return -1;
      if (bIsBdix) return 1;
      return a.index - b.index;
    })
    .map((entry) => entry.item);
}

/** Reorders the BDIX list so providers that tested well move ahead of untested and failed ones. */
export function sortBdixByWorking(
  prefs: BdixPreferences,
  statusOf: (id: string) => 'working' | 'failed' | 'untested',
): BdixPreferences {
  const rank = { working: 0, untested: 1, failed: 2 } as const;
  const ids = prefs.ids
    .map((id, index) => ({ id, index, score: rank[statusOf(id)] }))
    .sort((a, b) => (a.score !== b.score ? a.score - b.score : a.index - b.index))
    .map((entry) => entry.id);
  return { ids };
}
