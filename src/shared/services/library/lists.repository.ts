import { and, asc, desc, eq } from 'drizzle-orm';

import type { MediaType } from '../metadata/catalog.types.ts';
import type { PluginDrizzleDb } from '../plugins/database.ts';
import { listItems, lists } from './schema.ts';

export const FAVORITES_ID = 'favorites';

export type List = typeof lists.$inferSelect;
export type ListItem = { titleId: number; mediaType: MediaType; title: string; posterPath: string | null };

const matches = (listId: string, item: Pick<ListItem, 'titleId' | 'mediaType'>) =>
  and(eq(listItems.listId, listId), eq(listItems.titleId, item.titleId), eq(listItems.mediaType, item.mediaType));

/** Favorites always exists and is listed first. */
export function getLists(db: PluginDrizzleDb): List[] {
  db.insert(lists).values({ id: FAVORITES_ID, name: 'Favorites', createdAt: 0 }).onConflictDoNothing().run();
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

export function addListItem(db: PluginDrizzleDb, listId: string, item: ListItem, now = Date.now()): void {
  db.insert(listItems).values({ listId, ...item, addedAt: now }).onConflictDoNothing().run();
}

export function removeListItem(db: PluginDrizzleDb, listId: string, item: Pick<ListItem, 'titleId' | 'mediaType'>): void {
  db.delete(listItems).where(matches(listId, item)).run();
}
