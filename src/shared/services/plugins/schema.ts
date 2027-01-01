import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const repositories = sqliteTable('repositories', {
  url: text('url').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  origin: text('origin').notNull(),
  pluginListUrls: text('plugin_list_urls').notNull(),
  lastRefreshedAt: integer('last_refreshed_at'),
  consentAccepted: integer('consent_accepted', { mode: 'boolean' }).notNull().default(false),
  lastError: text('last_error'),
  skipped: text('skipped'),
});

export const catalogPlugins = sqliteTable(
  'catalog_plugins',
  {
    id: text('id').primaryKey(),
    origin: text('origin').notNull(),
    repositoryUrl: text('repository_url').notNull(),
    internalName: text('internal_name').notNull(),
    name: text('name').notNull(),
    version: text('version').notNull(),
    fileUrl: text('file_url').notNull(),
    fileHash: text('file_hash'),
    authorDisabled: integer('author_disabled', { mode: 'boolean' }).notNull().default(false),
    description: text('description'),
    language: text('language'),
    types: text('types').notNull(),
    tvTypes: text('tv_types').notNull(),
    apiVersion: integer('api_version'),
    iconUrl: text('icon_url'),
    unsupportedReason: text('unsupported_reason'),
    /** Why the last install attempt failed. Set until a later install succeeds. */
    installError: text('install_error'),
  },
  (table) => [index('idx_catalog_repo').on(table.repositoryUrl)],
);

export const installedPlugins = sqliteTable(
  'installed_plugins',
  {
    id: text('id').primaryKey(),
    origin: text('origin').notNull(),
    repositoryUrl: text('repository_url').notNull(),
    internalName: text('internal_name').notNull(),
    name: text('name').notNull(),
    version: text('version').notNull(),
    previousVersion: text('previous_version'),
    fileHash: text('file_hash').notNull(),
    previousFileHash: text('previous_file_hash'),
    hashVerified: integer('hash_verified', { mode: 'boolean' }).notNull().default(false),
    rolledBackFromVersion: text('rolled_back_from_version'),
    rolledBackFromHash: text('rolled_back_from_hash'),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    status: text('status').notNull(),
    activePath: text('active_path').notNull(),
    previousPath: text('previous_path'),
    lastError: text('last_error'),
    unsupportedReason: text('unsupported_reason'),
    installedAt: integer('installed_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    providers: text('providers'),
    disabledProviders: text('disabled_providers'),
  },
  (table) => [index('idx_installed_repo').on(table.repositoryUrl)],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const downloads = sqliteTable('downloads', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  origin: text('origin').notNull(),
  pluginId: text('plugin_id').notNull(),
  providerId: text('provider_id'),
  provider: text('provider').notNull(),
  url: text('url').notNull(),
  streamType: text('stream_type').notNull(),
  headers: text('headers').notNull(),
  drm: integer('drm', { mode: 'boolean' }).notNull().default(false),
  downloadable: integer('downloadable', { mode: 'boolean' }).notNull().default(true),
  status: text('status').notNull(),
  localPath: text('local_path'),
  tempPath: text('temp_path'),
  bytesDownloaded: integer('bytes_downloaded').notNull().default(0),
  totalBytes: integer('total_bytes'),
  refreshAttempted: integer('refresh_attempted', { mode: 'boolean' }).notNull().default(false),
  error: text('error'),
  quality: integer('quality'),
  sourceTitle: text('source_title'),
  mediaRef: text('media_ref'),
  meta: text('meta'),
  profileIds: text('profile_ids'),
  subtitles: text('subtitles'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const addons = sqliteTable('addons', {
  /** The manifest address. It can hold keys. */
  url: text('url').primaryKey(),
  name: text('name').notNull(),
  logo: text('logo'),
  manifest: text('manifest'),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull(),
  lastError: text('last_error'),
  addedAt: integer('added_at').notNull(),
});

export const schema = {
  addons,
  repositories,
  catalogPlugins,
  installedPlugins,
  settings,
  downloads,
};

export type PluginSchema = typeof schema;
