import { and, asc, desc, eq } from 'drizzle-orm';

import type { MediaType } from '../metadata/catalog.types.ts';
import type { PluginDrizzleDb } from '../plugins/database.ts';
import { listItems, lists } from './schema.ts';

export const WATCH_LATER_ID = 'watch-later';
export const FAVORITES_ID = 'favorites';

export type List = typeof lists.$inferSelect;
export type ListItem = { titleId: number; mediaType: MediaType; title: string; posterPath: string | null };

const matches = (listId: string, item: Pick<ListItem, 'titleId' | 'mediaType'>) =>
  and(eq(listItems.listId, listId), eq(listItems.titleId, item.titleId), eq(listItems.mediaType, item.mediaType));

/** Watch Later is the default list and appears first; Favorites is a separate built-in list. */
export function getLists(db: PluginDrizzleDb): List[] {
  db.update(lists).set({ createdAt: 1 }).where(and(eq(lists.id, FAVORITES_ID), eq(lists.createdAt, 0))).run();
  db.insert(lists).values({ id: WATCH_LATER_ID, name: 'Watch Later', createdAt: 0 }).onConflictDoNothing().run();
  db.insert(lists).values({ id: FAVORITES_ID, name: 'Favorites', createdAt: 1 }).onConflictDoNothing().run();
  return db.select().from(lists).orderBy(asc(lists.createdAt)).all();
}

export function createList(db: PluginDrizzleDb, name: string, now = Date.now()): void {
  db.insert(lists).values({ id: `list-${now}`, name, createdAt: now }).run();
}

export function getListItems(db: PluginDrizzleDb, listId: string): ListItem[] {
  return db
    .select()
    .from(listItems)
    .where(eq(listItems.listId, listId))
    .orderBy(desc(listItems.addedAt))
    .all()
    .map(({ titleId, mediaType, title, posterPath }) => ({ titleId, mediaType: mediaType as MediaType, title, posterPath }));
}

export function getListLastAddedAt(db: PluginDrizzleDb, listId: string): number | null {
  const row = db
    .select({ addedAt: listItems.addedAt })
    .from(listItems)
    .where(eq(listItems.listId, listId))
    .orderBy(desc(listItems.addedAt))
    .limit(1)
    .get();
  return row?.addedAt ?? null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Formats a millisecond timestamp as a short relative time or calendar date. */
export function formatListTimestamp(timestampMs: number, now = Date.now()): string {
  const diffMs = Math.max(0, now - timestampMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const date = new Date(timestampMs);
  const currentYear = new Date(now).getFullYear();
  const base = `${MONTHS[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === currentYear ? base : `${base}, ${date.getFullYear()}`;
}

/** Formats movie & series counts separated by `|`, followed by the last updated timestamp when available. */
export function formatListMeta(
  items: Pick<ListItem, 'mediaType'>[],
  lastTimestampMs: number | null,
  now = Date.now(),
): string {
  let movies = 0;
  let series = 0;
  for (const item of items) {
    if (item.mediaType === 'tv') series++;
    else movies++;
  }
  const parts: string[] = [
    `${movies} ${movies === 1 ? 'movie' : 'movies'}`,
    `${series} series`,
  ];
  if (lastTimestampMs !== null) {
    parts.push(formatListTimestamp(lastTimestampMs, now));
  }
  return parts.join(' | ');
}

export function addListItem(db: PluginDrizzleDb, listId: string, item: ListItem, now = Date.now()): void {
  db.insert(listItems).values({ listId, ...item, addedAt: now }).onConflictDoNothing().run();
}

export function removeListItem(db: PluginDrizzleDb, listId: string, item: Pick<ListItem, 'titleId' | 'mediaType'>): void {
  db.delete(listItems).where(matches(listId, item)).run();
}
