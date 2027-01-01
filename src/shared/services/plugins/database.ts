import { asc, eq, sql } from 'drizzle-orm';
import type { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite/driver';

import {
  type PluginSchema,
  catalogPlugins,
  installedPlugins,
  repositories,
  settings,
} from './schema.ts';
import type {
  CatalogPlugin,
  InstalledPlugin,
  ManagerSettings,
  Origin,
  PluginStatus,
  ProviderInfo,
  RepositoryRecord,
} from './types.ts';

export type PluginDrizzleDb = ExpoSQLiteDatabase<PluginSchema>;

export type SqlMigration = {
  version: number;
  statements: string[];
};

/**
 * Ordered SQLite migrations executed inside transactions via Drizzle.
 * Every migration preserves existing rows (T1.10).
 */
export const MIGRATIONS: readonly SqlMigration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS repositories (
        url TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        origin TEXT NOT NULL,
        plugin_list_urls TEXT NOT NULL,
        last_refreshed_at INTEGER,
        consent_accepted INTEGER NOT NULL DEFAULT 0,
        last_error TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS catalog_plugins (
        id TEXT PRIMARY KEY,
        origin TEXT NOT NULL,
        repository_url TEXT NOT NULL,
        internal_name TEXT NOT NULL,
        name TEXT NOT NULL,
        version TEXT NOT NULL,
        file_url TEXT NOT NULL,
        file_hash TEXT,
        author_disabled INTEGER NOT NULL DEFAULT 0,
        description TEXT,
        language TEXT,
        types TEXT NOT NULL,
        tv_types TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS installed_plugins (
        id TEXT PRIMARY KEY,
        origin TEXT NOT NULL,
        repository_url TEXT NOT NULL,
        internal_name TEXT NOT NULL,
        name TEXT NOT NULL,
        version TEXT NOT NULL,
        previous_version TEXT,
        file_hash TEXT NOT NULL,
        previous_file_hash TEXT,
        hash_verified INTEGER NOT NULL DEFAULT 0,
        rolled_back_from_version TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL,
        active_path TEXT NOT NULL,
        previous_path TEXT,
        last_error TEXT,
        installed_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
    ],
  },
  {
    version: 2,
    statements: [
      'ALTER TABLE catalog_plugins ADD COLUMN api_version INTEGER',
      'ALTER TABLE catalog_plugins ADD COLUMN icon_url TEXT',
      'ALTER TABLE catalog_plugins ADD COLUMN unsupported_reason TEXT',
      'ALTER TABLE installed_plugins ADD COLUMN rolled_back_from_hash TEXT',
      'ALTER TABLE installed_plugins ADD COLUMN unsupported_reason TEXT',
      'CREATE INDEX IF NOT EXISTS idx_catalog_repo ON catalog_plugins(repository_url)',
      'CREATE INDEX IF NOT EXISTS idx_installed_repo ON installed_plugins(repository_url)',
    ],
  },
  {
    version: 3,
    statements: [
      `CREATE TABLE IF NOT EXISTS downloads (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        origin TEXT NOT NULL,
        plugin_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        url TEXT NOT NULL,
        stream_type TEXT NOT NULL,
        headers TEXT NOT NULL,
        drm INTEGER NOT NULL DEFAULT 0,
        downloadable INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL,
        local_path TEXT,
        temp_path TEXT,
        bytes_downloaded INTEGER NOT NULL DEFAULT 0,
        total_bytes INTEGER,
        refresh_attempted INTEGER NOT NULL DEFAULT 0,
        error TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      'CREATE INDEX IF NOT EXISTS idx_downloads_status ON downloads(status)',
    ],
  },
  {
    version: 4,
    statements: [
      'ALTER TABLE downloads ADD COLUMN quality INTEGER',
      'ALTER TABLE downloads ADD COLUMN source_title TEXT',
      'ALTER TABLE downloads ADD COLUMN media_ref TEXT',
      'ALTER TABLE downloads ADD COLUMN subtitles TEXT',
      // Older versions saved only the playlist of these streams and called it complete.
      `UPDATE downloads SET status = 'failed', local_path = NULL, temp_path = NULL, bytes_downloaded = 0, total_bytes = NULL,
        error = 'Only the playlist was saved. Retry to download the video.'
        WHERE stream_type IN ('hls', 'dash')`,
    ],
  },
  {
    version: 5,
    statements: ['ALTER TABLE downloads ADD COLUMN meta TEXT'],
  },
  {
    version: 6,
    statements: ['ALTER TABLE downloads ADD COLUMN profile_ids TEXT'],
  },
  {
    version: 7,
    statements: [
      `CREATE TABLE IF NOT EXISTS watch_progress (
        resume_key TEXT PRIMARY KEY,
        media_key TEXT NOT NULL,
        title TEXT NOT NULL,
        poster_url TEXT,
        episode_line TEXT,
        plugin_id TEXT,
        page_url TEXT,
        position INTEGER NOT NULL,
        duration INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS lists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS list_items (
        list_id TEXT NOT NULL,
        media_type TEXT NOT NULL,
        title_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        poster_path TEXT,
        added_at INTEGER NOT NULL,
        PRIMARY KEY (list_id, media_type, title_id)
      )`,
    ],
  },
  {
    version: 8,
    statements: ['ALTER TABLE repositories ADD COLUMN skipped TEXT'],
  },
  {
    version: 9,
    statements: [
      `CREATE TABLE IF NOT EXISTS addons (
        url TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        logo TEXT,
        manifest TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL,
        last_error TEXT,
        added_at INTEGER NOT NULL
      )`,
    ],
  },
  {
    version: 10,
    statements: [
      'ALTER TABLE installed_plugins ADD COLUMN providers TEXT',
      'ALTER TABLE installed_plugins ADD COLUMN disabled_providers TEXT',
      'ALTER TABLE watch_progress ADD COLUMN provider TEXT',
      'ALTER TABLE downloads ADD COLUMN provider_id TEXT',
    ],
  },
  {
    version: 11,
    statements: ['ALTER TABLE catalog_plugins ADD COLUMN install_error TEXT'],
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

export function getUserVersion(db: PluginDrizzleDb): number {
  const row = db.get<{ user_version: number }>(sql`PRAGMA user_version`);
  return row?.user_version ?? 0;
}

export function migrateDatabase(db: PluginDrizzleDb, targetVersion = LATEST_SCHEMA_VERSION): void {
  const current = getUserVersion(db);
  if (current >= targetVersion) return;
  const pending = MIGRATIONS.filter((m) => m.version > current && m.version <= targetVersion).sort(
    (a, b) => a.version - b.version,
  );
  for (const migration of pending) {
    db.transaction((tx) => {
      for (const stmt of migration.statements) {
        tx.run(sql.raw(stmt));
      }
      tx.run(sql.raw(`PRAGMA user_version = ${Math.trunc(migration.version)}`));
    });
  }
}

function decodeStringList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function decodeProviders(raw: string | null): ProviderInfo[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function decodeSkipped(raw: string | null): RepositoryRecord['skipped'] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapRepo(row: typeof repositories.$inferSelect): RepositoryRecord {
  return {
    url: row.url,
    name: row.name,
    description: row.description ?? null,
    origin: row.origin as Origin,
    pluginListUrls: decodeStringList(row.pluginListUrls),
    lastRefreshedAt: row.lastRefreshedAt ?? null,
    consentAccepted: row.consentAccepted,
    lastError: row.lastError ?? null,
    skipped: decodeSkipped(row.skipped),
  };
}

function mapCatalog(row: typeof catalogPlugins.$inferSelect): CatalogPlugin {
  return {
    id: row.id,
    origin: row.origin as Origin,
    repositoryUrl: row.repositoryUrl,
    internalName: row.internalName,
    name: row.name,
    version: row.version,
    fileUrl: row.fileUrl,
    fileHash: row.fileHash ?? null,
    authorDisabled: row.authorDisabled,
    description: row.description ?? null,
    language: row.language ?? null,
    types: decodeStringList(row.types),
    tvTypes: decodeStringList(row.tvTypes),
    apiVersion: row.apiVersion ?? null,
    iconUrl: row.iconUrl ?? null,
    unsupportedReason: row.unsupportedReason ?? null,
    installError: row.installError ?? null,
  };
}

function mapInstalled(row: typeof installedPlugins.$inferSelect): InstalledPlugin {
  return {
    id: row.id,
    origin: row.origin as Origin,
    repositoryUrl: row.repositoryUrl,
    internalName: row.internalName,
    name: row.name,
    version: row.version,
    previousVersion: row.previousVersion ?? null,
    fileHash: row.fileHash,
    previousFileHash: row.previousFileHash ?? null,
    hashVerified: row.hashVerified,
    rolledBackFromVersion: row.rolledBackFromVersion ?? null,
    rolledBackFromHash: row.rolledBackFromHash ?? null,
    enabled: row.enabled,
    status: row.status as PluginStatus,
    activePath: row.activePath,
    previousPath: row.previousPath ?? null,
    lastError: row.lastError ?? null,
    unsupportedReason: row.unsupportedReason ?? null,
    installedAt: row.installedAt,
    updatedAt: row.updatedAt,
    providers: decodeProviders(row.providers),
    disabledProviders: decodeStringList(row.disabledProviders),
  };
}

export class PluginStore {
  /** For repositories of other tables, such as add-ons. */
  readonly db: PluginDrizzleDb;
  private txDepth = 0;

  constructor(db: PluginDrizzleDb) {
    this.db = db;
    migrateDatabase(db);
  }

  transaction<T>(block: () => T): T {
    if (this.txDepth > 0) {
      this.txDepth++;
      try {
        return block();
      } finally {
        this.txDepth--;
      }
    }
    this.txDepth++;
    try {
      return this.db.transaction(() => block());
    } finally {
      this.txDepth--;
    }
  }

  listRepositories(): RepositoryRecord[] {
    return this.db
      .select()
      .from(repositories)
      .orderBy(asc(sql`${repositories.name} COLLATE NOCASE`), asc(repositories.url))
      .all()
      .map(mapRepo);
  }

  getRepository(url: string): RepositoryRecord | null {
    const row = this.db.select().from(repositories).where(eq(repositories.url, url)).get();
    return row ? mapRepo(row) : null;
  }

  upsertRepository(repo: RepositoryRecord): void {
    const values = {
      url: repo.url,
      name: repo.name,
      description: repo.description,
      origin: repo.origin,
      pluginListUrls: JSON.stringify(repo.pluginListUrls),
      lastRefreshedAt: repo.lastRefreshedAt,
      consentAccepted: repo.consentAccepted,
      lastError: repo.lastError,
      skipped: JSON.stringify(repo.skipped),
    };
    this.db
      .insert(repositories)
      .values(values)
      .onConflictDoUpdate({
        target: repositories.url,
        set: {
          name: values.name,
          description: values.description,
          origin: values.origin,
          pluginListUrls: values.pluginListUrls,
          lastRefreshedAt: values.lastRefreshedAt,
          consentAccepted: values.consentAccepted,
          lastError: values.lastError,
          skipped: values.skipped,
        },
      })
      .run();
  }

  setRepositoryConsent(url: string, accepted: boolean): void {
    this.db
      .update(repositories)
      .set({ consentAccepted: accepted })
      .where(eq(repositories.url, url))
      .run();
  }

  setRepositoryError(url: string, error: string | null): void {
    this.db
      .update(repositories)
      .set({ lastError: error })
      .where(eq(repositories.url, url))
      .run();
  }

  replaceCatalogForRepository(repositoryUrl: string, plugins: CatalogPlugin[]): void {
    this.transaction(() => {
      // A refresh keeps the failed installs, so they stay failed until installed again.
      const failures = new Map(
        this.listCatalogPlugins(repositoryUrl)
          .filter((p) => p.installError)
          .map((p) => [p.id, p.installError]),
      );
      this.db.delete(catalogPlugins).where(eq(catalogPlugins.repositoryUrl, repositoryUrl)).run();
      for (const p of plugins) {
        const installError = failures.get(p.id) ?? p.installError;
        this.db
          .insert(catalogPlugins)
          .values({
            id: p.id,
            origin: p.origin,
            repositoryUrl: p.repositoryUrl,
            internalName: p.internalName,
            name: p.name,
            version: p.version,
            fileUrl: p.fileUrl,
            fileHash: p.fileHash,
            authorDisabled: p.authorDisabled,
            description: p.description,
            language: p.language,
            types: JSON.stringify(p.types),
            tvTypes: JSON.stringify(p.tvTypes),
            apiVersion: p.apiVersion,
            iconUrl: p.iconUrl,
            unsupportedReason: p.unsupportedReason,
            installError,
          })
          .onConflictDoUpdate({
            target: catalogPlugins.id,
            set: {
              origin: p.origin,
              repositoryUrl: p.repositoryUrl,
              internalName: p.internalName,
              name: p.name,
              version: p.version,
              fileUrl: p.fileUrl,
              fileHash: p.fileHash,
              authorDisabled: p.authorDisabled,
              description: p.description,
              language: p.language,
              types: JSON.stringify(p.types),
              tvTypes: JSON.stringify(p.tvTypes),
              apiVersion: p.apiVersion,
              iconUrl: p.iconUrl,
              unsupportedReason: p.unsupportedReason,
              installError,
            },
          })
          .run();
      }
    });
  }

  /** Records why an install failed, or clears it with null. */
  setCatalogInstallError(pluginId: string, error: string | null): void {
    this.db.update(catalogPlugins).set({ installError: error }).where(eq(catalogPlugins.id, pluginId)).run();
  }

  listCatalogPlugins(repositoryUrl: string | null = null): CatalogPlugin[] {
    const base = this.db.select().from(catalogPlugins);
    const rows =
      repositoryUrl === null
        ? base
            .orderBy(asc(sql`${catalogPlugins.name} COLLATE NOCASE`), asc(catalogPlugins.id))
            .all()
        : base
            .where(eq(catalogPlugins.repositoryUrl, repositoryUrl))
            .orderBy(asc(sql`${catalogPlugins.name} COLLATE NOCASE`), asc(catalogPlugins.id))
            .all();
    return rows.map(mapCatalog);
  }

  getCatalogPlugin(id: string): CatalogPlugin | null {
    const row = this.db.select().from(catalogPlugins).where(eq(catalogPlugins.id, id)).get();
    return row ? mapCatalog(row) : null;
  }

  listInstalledPlugins(repositoryUrl: string | null = null): InstalledPlugin[] {
    const base = this.db.select().from(installedPlugins);
    const rows =
      repositoryUrl === null
        ? base
            .orderBy(asc(sql`${installedPlugins.name} COLLATE NOCASE`), asc(installedPlugins.id))
            .all()
        : base
            .where(eq(installedPlugins.repositoryUrl, repositoryUrl))
            .orderBy(asc(sql`${installedPlugins.name} COLLATE NOCASE`), asc(installedPlugins.id))
            .all();
    return rows.map(mapInstalled);
  }

  getInstalledPlugin(id: string): InstalledPlugin | null {
    const row = this.db.select().from(installedPlugins).where(eq(installedPlugins.id, id)).get();
    return row ? mapInstalled(row) : null;
  }

  upsertInstalledPlugin(plugin: InstalledPlugin): void {
    const values = {
      id: plugin.id,
      origin: plugin.origin,
      repositoryUrl: plugin.repositoryUrl,
      internalName: plugin.internalName,
      name: plugin.name,
      version: plugin.version,
      previousVersion: plugin.previousVersion,
      fileHash: plugin.fileHash,
      previousFileHash: plugin.previousFileHash,
      hashVerified: plugin.hashVerified,
      rolledBackFromVersion: plugin.rolledBackFromVersion,
      rolledBackFromHash: plugin.rolledBackFromHash,
      enabled: plugin.enabled,
      status: plugin.status,
      activePath: plugin.activePath,
      previousPath: plugin.previousPath,
      lastError: plugin.lastError,
      unsupportedReason: plugin.unsupportedReason,
      installedAt: plugin.installedAt,
      updatedAt: plugin.updatedAt,
      providers: plugin.providers ? JSON.stringify(plugin.providers) : null,
      disabledProviders: JSON.stringify(plugin.disabledProviders ?? []),
    };
    this.db
      .insert(installedPlugins)
      .values(values)
      .onConflictDoUpdate({
        target: installedPlugins.id,
        set: {
          origin: values.origin,
          repositoryUrl: values.repositoryUrl,
          internalName: values.internalName,
          name: values.name,
          version: values.version,
          previousVersion: values.previousVersion,
          fileHash: values.fileHash,
          previousFileHash: values.previousFileHash,
          hashVerified: values.hashVerified,
          rolledBackFromVersion: values.rolledBackFromVersion,
          rolledBackFromHash: values.rolledBackFromHash,
          enabled: values.enabled,
          status: values.status,
          activePath: values.activePath,
          previousPath: values.previousPath,
          lastError: values.lastError,
          unsupportedReason: values.unsupportedReason,
          installedAt: values.installedAt,
          updatedAt: values.updatedAt,
          providers: values.providers,
          disabledProviders: values.disabledProviders,
        },
      })
      .run();
  }

  deleteInstalledPlugin(id: string): void {
    this.db.delete(installedPlugins).where(eq(installedPlugins.id, id)).run();
  }

  disableAllPlugins(): void {
    this.db.update(installedPlugins).set({ enabled: false }).run();
  }

  removeRepositoryAndPlugins(repositoryUrl: string): InstalledPlugin[] {
    const installed = this.listInstalledPlugins(repositoryUrl);
    this.transaction(() => {
      this.db.delete(installedPlugins).where(eq(installedPlugins.repositoryUrl, repositoryUrl)).run();
      this.db.delete(catalogPlugins).where(eq(catalogPlugins.repositoryUrl, repositoryUrl)).run();
      this.db.delete(repositories).where(eq(repositories.url, repositoryUrl)).run();
    });
    return installed;
  }

  getSettings(): ManagerSettings {
    return {
      autoUpdateEnabled: this.getSetting('auto_update_enabled') === 'true',
    };
  }

  setAutoUpdateEnabled(enabled: boolean): ManagerSettings {
    this.setSetting('auto_update_enabled', enabled ? 'true' : 'false');
    return this.getSettings();
  }

  getSetting(key: string): string | null {
    const row = this.db.select().from(settings).where(eq(settings.key, key)).get();
    return row?.value ?? null;
  }

  setSetting(key: string, value: string): void {
    this.db
      .insert(settings)
      .values({ key, value })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value },
      })
      .run();
  }
}
