import { PluginStore } from './database.ts';
import {
  MAX_MANIFEST_BYTES,
  type ParsedRepository,
  assertUsable,
  parseCloudstreamPluginList,
  parseRepository,
} from './repository-parser.ts';
import { linkLabel, readLink, readShortCodeTarget, shortenLinks } from './repository-link.ts';
import { SafeModeGuard } from './safe-mode.ts';
import {
  type BatchUpdateResult,
  type CatalogPlugin,
  type HashFn,
  type HttpFetcher,
  type InstalledPlugin,
  type InstallJournal,
  type InstallStep,
  type ManagerSettings,
  type PluginFileStore,
  PluginManagerError,
  type PluginRuntime,
  type ProviderInfo,
  type RepositoryRecord,
  type SafeModeState,
  type UpdateInfo,
  normalizeUrl,
} from './types.ts';
import { compareVersions, evaluateUpdate } from './update-rules.ts';

export const MAX_PLUGIN_BYTES = 25 * 1024 * 1024;
export const TEST_TIMEOUT_MS = 30_000;

export type PluginManagerOptions = {
  store: PluginStore;
  fileStore: PluginFileStore;
  safeMode: SafeModeGuard;
  runtime: PluginRuntime;
  http: HttpFetcher;
  sha256: HashFn;
  clock?: () => number;
  maxManifestBytes?: number;
  maxPluginBytes?: number;
  testTimeoutMs?: number;
  stepHook?: (step: InstallStep) => void;
};

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new PluginManagerError('TIMEOUT', `${label} timed out after ${timeoutMs}ms`, true)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Whether the error means there is no repository at the address, so the next one is worth trying. */
function holdsNoRepository(err: PluginManagerError): boolean {
  if (err.code === 'HTTP_ERROR') return !err.retryable;
  return err.code === 'INVALID_JSON' || err.code === 'UNKNOWN_REPOSITORY_FORMAT';
}

function listFailure(err: unknown): string {
  if (err instanceof PluginManagerError) {
    if (err.code === 'HTTP_ERROR') return err.message.split(' fetching ')[0]!;
    if (err.code === 'NETWORK_ERROR') return 'Could not connect';
  }
  return shortenLinks(err instanceof Error ? err.message : String(err));
}

/** Some extensions change CloudStream's own screens, so they ask for classes only that app has. */
function describeLoadError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('registered no CloudStream providers')) return 'It has no sources of its own, so it only helps the CloudStream app.';
  return /(NoClassDefFound|ClassNotFound)[^\n]*com[./]lagradost/.test(message)
    ? 'It needs the CloudStream app itself.'
    : message;
}

/**
 * Pure TypeScript plugin manager covering PM-1..PM-13, SEC-1, SEC-2 and crash-safe installs.
 */
export class PluginManager {
  readonly store: PluginStore;
  readonly fileStore: PluginFileStore;
  readonly safeMode: SafeModeGuard;
  private readonly runtime: PluginRuntime;
  private readonly http: HttpFetcher;
  private readonly sha256: HashFn;
  private readonly clock: () => number;
  private readonly maxManifestBytes: number;
  private readonly maxPluginBytes: number;
  private readonly testTimeoutMs: number;
  private readonly stepHook?: (step: InstallStep) => void;
  private lock: Promise<void> = Promise.resolve();
  private filling: Promise<number> | null = null;
  private readonly filled = new Set<string>();

  constructor(options: PluginManagerOptions) {
    this.store = options.store;
    this.fileStore = options.fileStore;
    this.safeMode = options.safeMode;
    this.runtime = options.runtime;
    this.http = options.http;
    this.sha256 = options.sha256;
    this.clock = options.clock ?? Date.now;
    this.maxManifestBytes = options.maxManifestBytes ?? MAX_MANIFEST_BYTES;
    this.maxPluginBytes = options.maxPluginBytes ?? MAX_PLUGIN_BYTES;
    this.testTimeoutMs = options.testTimeoutMs ?? TEST_TIMEOUT_MS;
    this.stepHook = options.stepHook;
  }

  private async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.lock;
    let release!: () => void;
    this.lock = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  async initialize(): Promise<SafeModeState> {
    await this.recoverPendingOperations();
    const state = await this.safeMode.getState();
    if (state.active) {
      this.store.disableAllPlugins();
    }
    return state;
  }

  async recordCrash(timestampMs = this.clock()): Promise<SafeModeState> {
    const state = await this.safeMode.recordCrash(timestampMs);
    if (state.active) {
      this.store.disableAllPlugins();
    }
    return state;
  }

  getSafeModeState(): Promise<SafeModeState> {
    return this.safeMode.getState();
  }

  exitSafeMode(): Promise<SafeModeState> {
    return this.safeMode.exitSafeMode();
  }

  getSettings(): ManagerSettings {
    return this.store.getSettings();
  }

  setAutoUpdateEnabled(enabled: boolean): ManagerSettings {
    return this.store.setAutoUpdateEnabled(enabled);
  }

  listRepositories(): RepositoryRecord[] {
    return this.store.listRepositories();
  }

  listCatalogPlugins(repositoryUrl: string | null = null): CatalogPlugin[] {
    return this.store.listCatalogPlugins(repositoryUrl ? normalizeUrl(repositoryUrl) : null);
  }

  listInstalledPlugins(repositoryUrl: string | null = null): InstalledPlugin[] {
    return this.store.listInstalledPlugins(repositoryUrl ? normalizeUrl(repositoryUrl) : null);
  }

  /** Takes any link form or short code. Adding a repository again refreshes it. */
  addRepository(link: string): Promise<RepositoryRecord> {
    return this.runExclusive(async () => {
      const candidates = await this.repositoryAddresses(link);
      const added = candidates.find((url) => this.store.getRepository(url));
      const errors: PluginManagerError[] = [];
      for (const url of added ? [added] : candidates) {
        try {
          return this.saveRepository(url, await this.fetchAndParseRepository(url));
        } catch (err) {
          if (!(err instanceof PluginManagerError) || !holdsNoRepository(err)) throw err;
          errors.push(err);
        }
      }
      // Something that was there but unreadable says more than a missing file.
      throw errors.find((err) => err.code !== 'HTTP_ERROR') ?? errors[0];
    });
  }

  refreshRepository(url: string): Promise<RepositoryRecord> {
    return this.runExclusive(async () => {
      const normalized = normalizeUrl(url);
      if (!this.store.getRepository(normalized)) {
        throw new PluginManagerError('REPOSITORY_NOT_FOUND', `Repository not found: ${normalized}`);
      }
      try {
        return this.saveRepository(normalized, await this.fetchAndParseRepository(normalized));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.store.setRepositoryError(normalized, message);
        throw err;
      }
    });
  }

  removeRepository(url: string): Promise<void> {
    return this.runExclusive(async () => {
      const normalized = normalizeUrl(url);
      const removed = this.store.removeRepositoryAndPlugins(normalized);
      for (const plugin of removed) {
        await this.unload(plugin);
        await this.fileStore.deleteSafely(plugin.activePath);
        await this.fileStore.deleteSafely(plugin.previousPath);
      }
    });
  }

  installPlugin(pluginId: string, consentAccepted = false): Promise<InstalledPlugin> {
    return this.runExclusive(async () => {
      const catalog = this.store.getCatalogPlugin(pluginId);
      if (!catalog) {
        throw new PluginManagerError('PLUGIN_NOT_FOUND', `Plugin not found in catalog: ${pluginId}`);
      }
      const repo = this.store.getRepository(catalog.repositoryUrl);
      if (!repo) {
        throw new PluginManagerError('REPOSITORY_NOT_FOUND', `Repository not found: ${catalog.repositoryUrl}`);
      }

      const unsupported = catalog.unsupportedReason ?? this.runtime.unsupportedReason(catalog);
      if (unsupported) {
        throw new PluginManagerError('UNSUPPORTED_PLUGIN', unsupported);
      }
      if (catalog.authorDisabled) {
        throw new PluginManagerError('DISABLED_BY_AUTHOR', `${catalog.name} is disabled by its author`);
      }
      if (!repo.consentAccepted && !consentAccepted) {
        throw new PluginManagerError(
          'CONSENT_REQUIRED',
          `Plugins are third-party code and run inside the app. Confirm first install from ${repo.name}.`,
        );
      }

      const existing = this.store.getInstalledPlugin(pluginId);
      let installed: InstalledPlugin;
      try {
        installed = await this.performInstall(catalog, existing, false);
      } catch (err) {
        // A first install that fails is kept as failed, so it is not offered again as new.
        if (!existing) {
          this.store.setCatalogInstallError(pluginId, err instanceof Error ? err.message : String(err));
        }
        throw err;
      }
      this.store.setCatalogInstallError(pluginId, null);
      if (!repo.consentAccepted && consentAccepted) {
        this.store.setRepositoryConsent(repo.url, true);
      }
      return installed;
    });
  }

  updatePlugin(pluginId: string, isAutoUpdate = false): Promise<InstalledPlugin> {
    return this.runExclusive(async () => {
      if (isAutoUpdate && !this.store.getSettings().autoUpdateEnabled) {
        throw new PluginManagerError('AUTO_UPDATE_DISABLED', 'Automatic updates are turned off');
      }
      const existing = this.store.getInstalledPlugin(pluginId);
      if (!existing) {
        throw new PluginManagerError('PLUGIN_NOT_FOUND', `Plugin is not installed: ${pluginId}`);
      }
      const catalog = this.store.getCatalogPlugin(pluginId);
      if (!catalog) {
        throw new PluginManagerError('PLUGIN_NOT_FOUND', `Plugin not found in catalog: ${pluginId}`);
      }
      const unsupported = catalog.unsupportedReason ?? this.runtime.unsupportedReason(catalog);
      if (unsupported) {
        this.store.upsertInstalledPlugin({
          ...existing,
          status: 'unsupported',
          unsupportedReason: unsupported,
          updatedAt: this.clock(),
        });
        throw new PluginManagerError('UNSUPPORTED_PLUGIN', unsupported);
      }
      if (catalog.authorDisabled) {
        this.store.upsertInstalledPlugin({
          ...existing,
          status: 'disabled-by-author',
          updatedAt: this.clock(),
        });
        throw new PluginManagerError('DISABLED_BY_AUTHOR', `${catalog.name} is disabled by its author`);
      }

      const info = evaluateUpdate(existing, catalog);
      if (isAutoUpdate && info.kind === 'blocked-rollback') {
        throw new PluginManagerError(
          'BLOCKED_BY_ROLLBACK',
          `Skipping automatic update for ${existing.name}: previously rolled back from ${existing.rolledBackFromVersion}`,
        );
      }
      if (isAutoUpdate && info.kind === 'code-changed') {
        throw new PluginManagerError(
          'CODE_CHANGED_MANUAL_ONLY',
          `${existing.name} code changed without a version bump; manual update required`,
        );
      }

      return this.performInstall(catalog, existing, isAutoUpdate);
    });
  }

  checkUpdate(pluginId: string): Promise<UpdateInfo> {
    return this.runExclusive(async () => {
      const existing = this.store.getInstalledPlugin(pluginId);
      if (!existing) {
        throw new PluginManagerError('PLUGIN_NOT_FOUND', `Plugin is not installed: ${pluginId}`);
      }
      const catalog = this.store.getCatalogPlugin(pluginId);
      if (!catalog) {
        return {
          pluginId,
          available: false,
          kind: 'none',
          currentVersion: existing.version,
          remoteVersion: null,
          reason: null,
        };
      }

      let remoteHash = catalog.fileHash;
      if (
        remoteHash === null &&
        catalog.origin === 'nuvio' &&
        !catalog.authorDisabled &&
        !catalog.unsupportedReason &&
        compareVersions(catalog.version, existing.version, false) === 0
      ) {
        const tmp = this.fileStore.createTempPath(catalog.id, catalog.origin);
        try {
          const bytes = await this.http.fetchBytes(catalog.fileUrl, this.maxPluginBytes);
          await this.fileStore.writeBytes(tmp, bytes);
          remoteHash = await this.fileStore.sha256File(tmp);
        } finally {
          await this.fileStore.deleteSafely(tmp);
        }
      }

      const info = evaluateUpdate(existing, catalog, remoteHash);
      const newStatus =
        info.kind === 'disabled-by-author'
          ? 'disabled-by-author'
          : info.kind === 'unsupported'
            ? 'unsupported'
            : info.kind === 'new-version' ||
                info.kind === 'force-update' ||
                info.kind === 'code-changed'
              ? 'update'
              : existing.status === 'failed'
                ? 'failed'
                : 'ready';
      if (newStatus !== existing.status) {
        this.store.upsertInstalledPlugin({
          ...existing,
          status: newStatus,
          updatedAt: this.clock(),
        });
      }
      return info;
    });
  }

  async updateAll(isAutoUpdate = false): Promise<BatchUpdateResult> {
    if (isAutoUpdate && !this.store.getSettings().autoUpdateEnabled) {
      return {
        updated: [],
        skipped: { '*': 'Automatic updates are turned off' },
        failed: {},
      };
    }

    const updated: string[] = [];
    const skipped: Record<string, string> = {};
    const failed: Record<string, string> = {};

    for (const plugin of this.store.listInstalledPlugins()) {
      const catalog = this.store.getCatalogPlugin(plugin.id);
      if (!catalog) {
        skipped[plugin.id] = 'Not in repository catalog';
        continue;
      }
      const info = evaluateUpdate(plugin, catalog);
      if (!info.available) {
        skipped[plugin.id] = info.reason ?? 'Up to date';
        continue;
      }
      if (isAutoUpdate && info.kind === 'code-changed') {
        skipped[plugin.id] = 'Code changed without version bump';
        continue;
      }
      try {
        await this.updatePlugin(plugin.id, isAutoUpdate);
        updated.push(plugin.id);
      } catch (err) {
        failed[plugin.id] = err instanceof Error ? err.message : String(err);
      }
    }
    return { updated, skipped, failed };
  }

  rollbackPlugin(pluginId: string): Promise<InstalledPlugin> {
    return this.runExclusive(async () => {
      const existing = this.store.getInstalledPlugin(pluginId);
      if (!existing) {
        throw new PluginManagerError('PLUGIN_NOT_FOUND', `Plugin is not installed: ${pluginId}`);
      }
      if (!existing.previousPath || !existing.previousVersion || !existing.previousFileHash) {
        throw new PluginManagerError(
          'NO_ROLLBACK_AVAILABLE',
          `No previous version is available for ${existing.name}`,
        );
      }
      if (!this.fileStore.exists(existing.previousPath)) {
        throw new PluginManagerError(
          'ROLLBACK_FILE_MISSING',
          `Previous version file is missing for ${existing.name}`,
        );
      }

      const restoredTarget = this.fileStore.activeFile(
        existing.id,
        existing.origin,
        existing.previousFileHash,
      );
      await this.unload(existing);
      await this.fileStore.moveReplacing(existing.previousPath, restoredTarget);
      await this.fileStore.markReadOnly(restoredTarget);

      const rolledBack: InstalledPlugin = {
        ...existing,
        version: existing.previousVersion,
        previousVersion: null,
        fileHash: existing.previousFileHash,
        previousFileHash: null,
        rolledBackFromVersion: existing.version,
        rolledBackFromHash: existing.fileHash,
        status: 'ready',
        activePath: restoredTarget,
        previousPath: null,
        lastError: null,
        updatedAt: this.clock(),
        // The older file may register other providers, so they are read again.
        providers: null,
      };
      this.filled.delete(restoredTarget);
      this.store.transaction(() => {
        this.store.upsertInstalledPlugin(rolledBack);
      });
      if (existing.activePath !== restoredTarget) {
        await this.fileStore.deleteSafely(existing.activePath);
      }
      return rolledBack;
    });
  }

  setPluginEnabled(pluginId: string, enabled: boolean): Promise<InstalledPlugin> {
    return this.runExclusive(async () => {
      const existing = this.store.getInstalledPlugin(pluginId);
      if (!existing) {
        throw new PluginManagerError('PLUGIN_NOT_FOUND', `Plugin is not installed: ${pluginId}`);
      }
      if (enabled && (await this.safeMode.getState()).active) {
        throw new PluginManagerError('SAFE_MODE_ACTIVE', 'Exit safe mode before enabling plugins');
      }
      const updated: InstalledPlugin = {
        ...existing,
        enabled,
        updatedAt: this.clock(),
      };
      this.store.upsertInstalledPlugin(updated);
      return updated;
    });
  }

  /** Switches several providers at once. */
  setPluginsEnabled(pluginIds: string[], enabled: boolean): Promise<void> {
    return this.runExclusive(async () => {
      if (enabled && (await this.safeMode.getState()).active) {
        throw new PluginManagerError('SAFE_MODE_ACTIVE', 'Exit safe mode before enabling plugins');
      }
      this.store.transaction(() => {
        for (const id of pluginIds) {
          const existing = this.store.getInstalledPlugin(id);
          if (existing && existing.enabled !== enabled) {
            this.store.upsertInstalledPlugin({ ...existing, enabled, updatedAt: this.clock() });
          }
        }
      });
    });
  }

  /** Switches one provider of an extension. The extension's own switch stays as it is. */
  setProviderEnabled(pluginId: string, name: string, enabled: boolean): Promise<InstalledPlugin> {
    return this.runExclusive(async () => {
      const existing = this.store.getInstalledPlugin(pluginId);
      if (!existing) {
        throw new PluginManagerError('PLUGIN_NOT_FOUND', `Plugin is not installed: ${pluginId}`);
      }
      if (enabled && (await this.safeMode.getState()).active) {
        throw new PluginManagerError('SAFE_MODE_ACTIVE', 'Exit safe mode before enabling plugins');
      }
      const others = (existing.disabledProviders ?? []).filter((n) => n !== name);
      const updated: InstalledPlugin = {
        ...existing,
        disabledProviders: enabled ? others : [...others, name],
        updatedAt: this.clock(),
      };
      this.store.upsertInstalledPlugin(updated);
      return updated;
    });
  }

  /**
   * Reads the providers of extensions installed before they were saved, one at a time and once per
   * app start. Resolves with how many were filled in. Nothing is loaded in safe mode.
   */
  fillProviders(): Promise<number> {
    this.filling ??= this.fillMissing().finally(() => {
      this.filling = null;
    });
    return this.filling;
  }

  private async fillMissing(): Promise<number> {
    const read = this.runtime.providers?.bind(this.runtime);
    if (!read || (await this.safeMode.getState()).active) return 0;
    const missing = (p: InstalledPlugin | null): p is InstalledPlugin =>
      p !== null && p.origin === 'cloudstream' && p.enabled && !p.providers && !this.filled.has(p.activePath);
    let count = 0;
    for (const { id } of this.store.listInstalledPlugins().filter(missing)) {
      await this.runExclusive(async () => {
        // It may have changed while waiting.
        const plugin = this.store.getInstalledPlugin(id);
        if (!missing(plugin)) return;
        this.filled.add(plugin.activePath);
        const providers = await withTimeout(read(plugin.activePath), this.testTimeoutMs, `Loading ${plugin.name}`);
        this.store.upsertInstalledPlugin({ ...plugin, providers });
        count++;
      }).catch(() => undefined);
    }
    return count;
  }

  private async unload(plugin: InstalledPlugin): Promise<void> {
    if (plugin.origin !== 'cloudstream') return;
    await this.runtime.unload?.(plugin.activePath).catch(() => undefined);
  }

  uninstallPlugin(pluginId: string): Promise<void> {
    return this.runExclusive(async () => {
      const existing = this.store.getInstalledPlugin(pluginId);
      if (!existing) {
        throw new PluginManagerError('PLUGIN_NOT_FOUND', `Plugin is not installed: ${pluginId}`);
      }
      this.store.deleteInstalledPlugin(pluginId);
      await this.unload(existing);
      await this.fileStore.deleteSafely(existing.activePath);
      await this.fileStore.deleteSafely(existing.previousPath);
    });
  }

  testPlugin(pluginId: string): Promise<InstalledPlugin> {
    return this.runExclusive(async () => {
      const existing = this.store.getInstalledPlugin(pluginId);
      if (!existing) {
        throw new PluginManagerError('PLUGIN_NOT_FOUND', `Plugin is not installed: ${pluginId}`);
      }
      const catalog: CatalogPlugin = this.store.getCatalogPlugin(pluginId) ?? {
        id: existing.id,
        origin: existing.origin,
        repositoryUrl: existing.repositoryUrl,
        internalName: existing.internalName,
        name: existing.name,
        version: existing.version,
        fileUrl: '',
        fileHash: existing.fileHash,
        authorDisabled: false,
        description: null,
        language: null,
        types: [],
        tvTypes: [],
        apiVersion: null,
        iconUrl: null,
        unsupportedReason: null,
        installError: null,
      };
      if (!this.fileStore.exists(existing.activePath)) {
        const failed: InstalledPlugin = {
          ...existing,
          status: 'failed',
          lastError: 'Plugin file is missing',
          updatedAt: this.clock(),
        };
        this.store.upsertInstalledPlugin(failed);
        return failed;
      }

      await this.fileStore.markReadOnly(existing.activePath);
      try {
        const providers = await withTimeout(
          this.runtime.testLoad(existing.origin, existing.activePath, catalog),
          this.testTimeoutMs,
          `Testing ${existing.name}`,
        );
        const ok: InstalledPlugin = {
          ...existing,
          providers: providers || existing.providers,
          status: 'ready',
          lastError: null,
          updatedAt: this.clock(),
        };
        this.store.upsertInstalledPlugin(ok);
        return ok;
      } catch (err) {
        const failed: InstalledPlugin = {
          ...existing,
          status: 'failed',
          lastError: err instanceof Error ? err.message : String(err),
          updatedAt: this.clock(),
        };
        this.store.upsertInstalledPlugin(failed);
        return failed;
      }
    });
  }

  /** Recovers from an interrupted install left behind by a crash or stop (T1.7). */
  async recoverPendingOperations(): Promise<void> {
    const journal = await this.fileStore.readJournal();
    if (journal) {
      const installed = this.store.getInstalledPlugin(journal.pluginId);
      if (installed) {
        if (!this.fileStore.exists(installed.activePath)) {
          if (journal.rollbackPath && this.fileStore.exists(journal.rollbackPath)) {
            await this.fileStore.moveReplacing(journal.rollbackPath, installed.activePath);
            await this.fileStore.markReadOnly(installed.activePath);
          } else if (journal.oldActivePath && this.fileStore.exists(journal.oldActivePath)) {
            await this.fileStore.moveReplacing(journal.oldActivePath, installed.activePath);
            await this.fileStore.markReadOnly(installed.activePath);
          }
        }
        if (journal.targetActivePath && journal.targetActivePath !== installed.activePath) {
          await this.fileStore.deleteSafely(journal.targetActivePath);
        }
      } else if (journal.targetActivePath) {
        await this.fileStore.deleteSafely(journal.targetActivePath);
      }
      await this.fileStore.deleteSafely(journal.tempPath);
      await this.fileStore.clearJournal();
    }
    await this.fileStore.cleanupTempFiles();
  }

  private async performInstall(
    catalog: CatalogPlugin,
    existing: InstalledPlugin | null,
    isAutoUpdate: boolean,
  ): Promise<InstalledPlugin> {
    const tempPath = this.fileStore.createTempPath(catalog.id, catalog.origin);
    let journalWritten = false;
    try {
      const baseJournal: InstallJournal = {
        pluginId: catalog.id,
        step: 'downloading',
        tempPath,
        targetActivePath: '',
        rollbackPath: '',
        oldActivePath: existing?.activePath ?? null,
        oldPreviousPath: existing?.previousPath ?? null,
      };
      await this.fileStore.writeJournal(baseJournal);
      journalWritten = true;
      this.stepHook?.('downloading');

      const bytes = await this.http.fetchBytes(catalog.fileUrl, this.maxPluginBytes);
      await this.fileStore.writeBytes(tempPath, bytes);

      const actualHash = await this.fileStore.sha256File(tempPath);
      const expectedHash = catalog.fileHash?.replace(/^sha256[-:]/i, '').toLowerCase() ?? null;
      if (expectedHash && actualHash.toLowerCase() !== expectedHash) {
        throw new PluginManagerError(
          'HASH_MISMATCH',
          `SHA-256 mismatch for ${catalog.name}: expected ${expectedHash}, got ${actualHash}`,
        );
      }

      if (isAutoUpdate && existing) {
        const info = evaluateUpdate(existing, catalog, actualHash);
        if (info.kind === 'blocked-rollback') {
          throw new PluginManagerError('BLOCKED_BY_ROLLBACK', info.reason ?? 'Blocked by rollback');
        }
        if (info.kind === 'code-changed') {
          throw new PluginManagerError(
            'CODE_CHANGED_MANUAL_ONLY',
            'Code changed without version bump',
          );
        }
      }

      // SEC-2: mark read-only before test-loading.
      await this.fileStore.markReadOnly(tempPath);

      const targetActivePath = this.fileStore.activeFile(catalog.id, catalog.origin, actualHash);
      const rollbackPath = existing
        ? this.fileStore.rollbackFile(existing.id, existing.origin, existing.fileHash)
        : '';

      await this.fileStore.writeJournal({
        ...baseJournal,
        step: 'test-loading',
        targetActivePath,
        rollbackPath,
      });
      this.stepHook?.('test-loading');

      let providers: ProviderInfo[] | null = null;
      try {
        providers = (await withTimeout(
          this.runtime.testLoad(catalog.origin, tempPath, catalog),
          this.testTimeoutMs,
          `Loading ${catalog.name}`,
        )) || null;
      } catch (err) {
        const message = describeLoadError(err);
        if (existing) {
          this.store.upsertInstalledPlugin({
            ...existing,
            lastError: message,
            updatedAt: this.clock(),
          });
        }
        throw new PluginManagerError(
          'TEST_LOAD_FAILED',
          `Failed to load ${catalog.name}: ${message}`,
        );
      }

      let previousPath: string | null = null;
      let previousVersion: string | null = null;
      let previousFileHash: string | null = null;

      if (existing && rollbackPath) {
        await this.fileStore.writeJournal({
          ...baseJournal,
          step: 'moving-to-rollback',
          targetActivePath,
          rollbackPath,
        });
        this.stepHook?.('moving-to-rollback');

        if (this.fileStore.exists(existing.activePath) && existing.activePath !== targetActivePath) {
          await this.fileStore.moveReplacing(existing.activePath, rollbackPath);
          await this.fileStore.markReadOnly(rollbackPath);
          previousPath = rollbackPath;
          previousVersion = existing.version;
          previousFileHash = existing.fileHash;
        }
      }

      await this.fileStore.writeJournal({
        ...baseJournal,
        step: 'activating-new',
        targetActivePath,
        rollbackPath,
      });
      this.stepHook?.('activating-new');

      if (existing) await this.unload(existing);
      await this.fileStore.moveReplacing(tempPath, targetActivePath);
      await this.fileStore.markReadOnly(targetActivePath);

      const now = this.clock();
      const safeModeActive = (await this.safeMode.getState()).active;
      const installed: InstalledPlugin = {
        id: catalog.id,
        origin: catalog.origin,
        repositoryUrl: catalog.repositoryUrl,
        internalName: catalog.internalName,
        name: catalog.name,
        version: catalog.version,
        previousVersion,
        fileHash: actualHash,
        previousFileHash,
        hashVerified: expectedHash !== null,
        rolledBackFromVersion: null,
        rolledBackFromHash: null,
        enabled: existing ? existing.enabled : !safeModeActive,
        status: 'ready',
        activePath: targetActivePath,
        previousPath,
        lastError: null,
        unsupportedReason: null,
        installedAt: existing?.installedAt ?? now,
        updatedAt: now,
        providers,
        disabledProviders: existing?.disabledProviders ?? [],
      };

      await this.fileStore.writeJournal({
        ...baseJournal,
        step: 'committing-db',
        targetActivePath,
        rollbackPath,
      });
      this.stepHook?.('committing-db');

      this.store.transaction(() => {
        this.store.upsertInstalledPlugin(installed);
      });

      if (existing?.previousPath && existing.previousPath !== previousPath) {
        await this.fileStore.deleteSafely(existing.previousPath);
      }
      await this.fileStore.clearJournal();
      return installed;
    } catch (err) {
      await this.fileStore.deleteSafely(tempPath);
      if (journalWritten) {
        await this.recoverPendingOperations();
      }
      throw err;
    }
  }

  private async repositoryAddresses(text: string): Promise<string[]> {
    const link = readLink(text);
    if (link.kind === 'addresses') return link.urls;
    if (!this.http.resolveRedirect) {
      throw new PluginManagerError('SHORT_CODE_NOT_FOUND', 'Short codes are not supported');
    }
    return readShortCodeTarget(link.url, await this.http.resolveRedirect(link.url));
  }

  private saveRepository(url: string, parsed: ParsedRepository): RepositoryRecord {
    const record: RepositoryRecord = {
      ...parsed.record,
      lastRefreshedAt: this.clock(),
      consentAccepted: this.store.getRepository(url)?.consentAccepted ?? false,
      lastError: null,
    };
    this.store.transaction(() => {
      // What was skipped may only be broken for now, so entries not seen this time are kept.
      const seen = new Set(parsed.catalog.map((p) => p.id));
      const kept = record.skipped.length ? this.store.listCatalogPlugins(url).filter((p) => !seen.has(p.id)) : [];
      this.store.upsertRepository(record);
      this.store.replaceCatalogForRepository(url, [...parsed.catalog, ...kept]);
      this.syncInstalledStatuses(url, parsed.catalog);
    });
    return record;
  }

  private async fetchAndParseRepository(url: string): Promise<ParsedRepository> {
    const raw = await this.http.fetchBytes(url, this.maxManifestBytes);
    const parsed = await parseRepository(url, raw, this.sha256, {
      maxBytes: this.maxManifestBytes,
      platformSupport: this.runtime,
    });
    if (parsed.record.origin === 'nuvio') {
      return parsed;
    }
    const seen = new Set<string>();
    const catalog: CatalogPlugin[] = [];
    const skipped = [...parsed.record.skipped];
    for (const listUrl of parsed.record.pluginListUrls) {
      try {
        const listBytes = await this.http.fetchBytes(listUrl, this.maxManifestBytes);
        const list = await parseCloudstreamPluginList(url, listUrl, listBytes, this.sha256, {
          maxBytes: this.maxManifestBytes,
          platformSupport: this.runtime,
        });
        skipped.push(...list.skipped);
        for (const plugin of list.catalog) {
          if (!seen.has(plugin.id)) {
            seen.add(plugin.id);
            catalog.push(plugin);
          }
        }
      } catch (err) {
        skipped.push({ name: linkLabel(listUrl), reason: listFailure(err) });
      }
    }
    assertUsable(catalog, skipped);
    return { record: { ...parsed.record, skipped }, catalog };
  }

  private syncInstalledStatuses(repositoryUrl: string, catalog: CatalogPlugin[]): void {
    const byId = new Map(catalog.map((p) => [p.id, p]));
    for (const installed of this.store.listInstalledPlugins(repositoryUrl)) {
      const remote = byId.get(installed.id);
      if (!remote) continue;
      const info = evaluateUpdate(installed, remote);
      const status =
        info.kind === 'disabled-by-author'
          ? 'disabled-by-author'
          : info.kind === 'unsupported'
            ? 'unsupported'
            : info.kind === 'new-version' ||
                info.kind === 'force-update' ||
                info.kind === 'code-changed'
              ? 'update'
              : installed.status === 'failed'
                ? 'failed'
                : 'ready';
      if (status !== installed.status || remote.unsupportedReason !== installed.unsupportedReason) {
        this.store.upsertInstalledPlugin({
          ...installed,
          status,
          unsupportedReason: remote.unsupportedReason,
          updatedAt: this.clock(),
        });
      }
    }
  }
}
