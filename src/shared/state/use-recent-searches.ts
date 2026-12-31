import Storage from 'expo-sqlite/kv-store';
import { create } from 'zustand';

const KEY = 'recent-searches';
const LIMIT = 8;

function load(): string[] {
  try {
    const stored: unknown = JSON.parse(Storage.getItemSync(KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((q): q is string => typeof q === 'string').slice(0, LIMIT) : [];
  } catch {
    // Damaged stored data starts an empty history.
    return [];
  }
}

export const useRecentSearches = create<{ queries: string[] }>(() => ({ queries: load() }));

function save(queries: string[]) {
  useRecentSearches.setState({ queries });
  Storage.setItemSync(KEY, JSON.stringify(queries));
}

const others = (query: string) =>
  useRecentSearches.getState().queries.filter((q) => q.toLowerCase() !== query.toLowerCase());

/** Puts a search first, dropping the oldest past the limit. */
export function addRecentSearch(query: string): void {
  const trimmed = query.trim();
  if (trimmed) save([trimmed, ...others(trimmed)].slice(0, LIMIT));
}

export function removeRecentSearch(query: string): void {
  save(others(query));
}
