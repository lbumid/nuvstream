// Writes what was chosen. Nothing here removes or replaces anything newer, so a second run changes nothing.
import { addonHost } from '../addons/url.ts';
import { FAVORITES_ID, addListItem, createList, getListItems, getLists } from '../library/lists.repository.ts';
import { listProgressFor, saveWatchProgress } from '../library/watch-progress.repository.ts';
import { getResumePosition, saveResumePosition } from '../player/resume-store.ts';
import type { PluginDrizzleDb, PluginStore } from '../plugins/database.ts';
import type { TmdbTitle } from './match.ts';
import type { Backup } from './parse.ts';

export type RepositoryTarget = {
  listRepositories(): { url: string }[];
  addRepository(link: string): Promise<{ url: string }>;
};

export async function importRepositories(repositories: Backup['repositories'], manager: RepositoryTarget) {
  const result = { added: 0, already: 0, failed: [] as string[] };
  for (const { url } of repositories) {
    const before = new Set(manager.listRepositories().map((r) => r.url));
    if (before.has(url)) {
      result.already++;
      continue;
    }
    try {
      const added = await manager.addRepository(url);
      result[before.has(added.url) ? 'already' : 'added']++;
    } catch {
      // The host only: the address or the error may hold keys.
      result.failed.push(addonHost(url));
    }
  }
  return result;
}

export function importLists(db: PluginDrizzleDb, titles: Backup['titles'], matched: Map<number, TmdbTitle>) {
  const result = { added: 0, already: 0 };
  let now = Date.now();
  const listId = (name: string) => {
    const lists = getLists(db);
    const same = lists.find((l) => l.name.trim().toLowerCase() === name.toLowerCase());
    if (same) return same.id;
    while (lists.some((l) => l.id === `list-${now}`)) now++;
    createList(db, name, now);
    return `list-${now}`;
  };
  getLists(db);

  for (const title of titles) {
    const found = matched.get(title.id);
    if (!found) continue;
    const targets = [...(title.favorite ? [FAVORITES_ID] : []), ...(title.list ? [listId(title.list)] : [])];
    const item = { titleId: found.id, mediaType: found.mediaType, title: found.title, posterPath: found.posterPath };
    for (const id of targets) {
      if (getListItems(db, id).some((i) => i.titleId === item.titleId && i.mediaType === item.mediaType)) {
        result.already++;
      } else {
        addListItem(db, id, item);
        result.added++;
      }
    }
  }
  return result;
}

export function importProgress(
  db: PluginDrizzleDb,
  store: PluginStore,
  progress: Backup['progress'],
  matched: Map<number, TmdbTitle>,
) {
  const result = { added: 0, kept: 0 };
  // Newest first, so two extensions' entries for one episode give the same result every time.
  for (const entry of [...progress].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))) {
    const found = matched.get(entry.titleId);
    const { season, episode } = entry;
    // A movie entry for a show, or the other way round, has no place to go.
    if (!found || (found.mediaType === 'tv') !== (season !== null && episode !== null)) continue;
    const mediaKey = `tmdb:${found.mediaType}:${found.id}`;
    const resumeKey = season === null ? mediaKey : `${mediaKey}:s${season}e${episode}`;

    const current = listProgressFor(db, mediaKey).find((p) => p.resumeKey === resumeKey);
    const keep = current
      ? entry.updatedAt === null || entry.updatedAt <= current.updatedAt
      : getResumePosition(store, resumeKey) > 0;
    if (keep) {
      result.kept++;
      continue;
    }
    saveWatchProgress(db, {
      resumeKey,
      mediaKey,
      title: found.title,
      posterUrl: found.posterPath ? `https://image.tmdb.org/t/p/w342${found.posterPath}` : null,
      episodeLine: season === null ? null : `S${season} E${episode}`,
      pluginId: null,
      pageUrl: null,
      position: entry.position,
      duration: entry.duration,
      // Without a time it counts as old, in episode order.
      updatedAt: entry.updatedAt ?? (season ?? 0) * 10_000 + (episode ?? 1),
    });
    saveResumePosition(store, resumeKey, entry.position);
    result.added++;
  }
  return result;
}
