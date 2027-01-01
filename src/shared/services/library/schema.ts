import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const watchProgress = sqliteTable('watch_progress', {
  resumeKey: text('resume_key').primaryKey(),
  mediaKey: text('media_key').notNull(),
  title: text('title').notNull(),
  posterUrl: text('poster_url'),
  episodeLine: text('episode_line'),
  pluginId: text('plugin_id'),
  pageUrl: text('page_url'),
  /** Which of an extension's providers the page belongs to. */
  provider: text('provider'),
  position: integer('position').notNull(),
  duration: integer('duration').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const lists = sqliteTable('lists', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
});

export const listItems = sqliteTable(
  'list_items',
  {
    listId: text('list_id').notNull(),
    mediaType: text('media_type').notNull(),
    titleId: integer('title_id').notNull(),
    title: text('title').notNull(),
    posterPath: text('poster_path'),
    addedAt: integer('added_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.listId, table.mediaType, table.titleId] })],
);
