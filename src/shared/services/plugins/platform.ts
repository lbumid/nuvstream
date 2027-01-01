import engine from '@engine';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import { type PluginDrizzleDb, PluginStore } from './database';
import { createKyHttpFetcher } from './http';
import { PluginManager } from './plugin-manager';
import { SafeModeGuard } from './safe-mode';
import { schema } from './schema';
import type {
  CatalogPlugin,
  HashFn,
  InstallJournal,
  Origin,
  PluginFileStore,
  PluginRuntime,
  ProviderInfo,
  SafeModeBridge,
  SafeModeState,
} from './types';

function bytesToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

export const expoSha256: HashFn = async (input) => {
  if (typeof input === 'string') {
    return (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input)).toLowerCase();
  }
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  return bytesToHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, copy));
};

function safeName(pluginId: string): string {
  return pluginId.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function extFor(origin: Origin): string {
  return origin === 'cloudstream' ? 'cs3' : 'js';
}

function createExpoFileStore(): PluginFileStore {
  const rootDir = new Directory(Paths.document, 'plugins');
  const activeDirectory = new Directory(rootDir, 'active');
  const rollbackDirectory = new Directory(rootDir, 'rollback');
  const tmpDirectory = new Directory(rootDir, 'tmp');
  const journalFile = new File(rootDir, 'install-journal.json');

  const ensureDirs = () => {
    rootDir.create({ intermediates: true, idempotent: true });
    activeDirectory.create({ intermediates: true, idempotent: true });
    rollbackDirectory.create({ intermediates: true, idempotent: true });
    tmpDirectory.create({ intermediates: true, idempotent: true });
  };
  ensureDirs();

  return {
    activeDir: activeDirectory.uri,
    rollbackDir: rollbackDirectory.uri,
    tmpDir: tmpDirectory.uri,
    activeFile(pluginId, origin, fileHash) {
      return new File(activeDirectory, `${safeName(pluginId)}-${fileHash.slice(0, 16)}.${extFor(origin)}`).uri;
    },
    rollbackFile(pluginId, origin, fileHash) {
      return new File(rollbackDirectory, `${safeName(pluginId)}-${fileHash.slice(0, 16)}.${extFor(origin)}`).uri;
    },
    createTempPath(pluginId, origin) {
      ensureDirs();
      return new File(tmpDirectory, `${safeName(pluginId)}-${Date.now()}-${Math.floor(Math.random() * 1e6)}.${extFor(origin)}.tmp`).uri;
    },
    exists(path) {
      return new File(path).exists;
    },
    async writeBytes(path, bytes) {
      ensureDirs();
      const file = new File(path);
      if (file.exists) file.delete();
      file.create({ intermediates: true, overwrite: true });
      await file.write(bytes);
    },
    async readText(path) {
      return new File(path).text();
    },
    async sha256File(path) {
      return (await new File(path).digest('SHA-256')).toLowerCase();
    },
    async markReadOnly(path) {
      await engine.setFileReadOnly(path);
    },
    async moveReplacing(source, target) {
      const src = new File(source);
      const dst = new File(target);
      if (dst.exists) dst.delete();
      await src.move(dst, { overwrite: true });
    },
    async deleteSafely(path) {
      if (!path) return;
      try {
        const file = new File(path);
        if (file.exists) file.delete();
      } catch {
        // Best-effort cleanup of temp/superseded files.
      }
    },
    async cleanupTempFiles() {
      ensureDirs();
      for (const entry of tmpDirectory.list()) {
        try {
          if (entry instanceof File && entry.exists) entry.delete();
        } catch {
          // Best-effort cleanup.
        }
      }
    },
    async writeJournal(journal: InstallJournal) {
      ensureDirs();
      await journalFile.write(JSON.stringify(journal));
    },
    async readJournal() {
      if (!journalFile.exists) return null;
      try {
        return JSON.parse(await journalFile.text()) as InstallJournal;
      } catch {
        return null;
      }
    },
    async clearJournal() {
      if (journalFile.exists) journalFile.delete();
    },
  };
}

function createNativeRuntime(fileStore: PluginFileStore): PluginRuntime {
  return {
    async testLoad(origin: Origin, filePath: string) {
      if (origin === 'cloudstream') {
        return JSON.parse(await engine.testLoadCloudstream(filePath)) as ProviderInfo[];
      }
      await engine.testLoadNuvio(await fileStore.readText(filePath));
    },
    async providers(filePath) {
      return JSON.parse(await engine.cloudstreamProviders(filePath)) as ProviderInfo[];
    },
    unload: (filePath) => engine.unloadCloudstream(filePath),
    unsupportedReason(plugin: CatalogPlugin): string | null {
      const path = plugin.fileUrl.split('?')[0]!.split('#')[0]!.toLowerCase();
      if (plugin.origin === 'cloudstream') {
        if (plugin.apiVersion !== null && plugin.apiVersion !== 1) {
          return `Unsupported CloudStream API version ${plugin.apiVersion}`;
        }
        if (path.endsWith('.js')) {
          return 'CloudStream plugin URL points to a JavaScript file';
        }
        return null;
      }
      if (
        path.endsWith('.cs3') ||
        path.endsWith('.jar') ||
        path.endsWith('.apk') ||
        path.endsWith('.zip')
      ) {
        return 'Nuvio plugin URL points to a binary archive';
      }
      return null;
    },
  };
}

function createNativeSafeModeBridge(): SafeModeBridge {
  const localFile = new File(Paths.document, 'plugins', 'safe-mode-js.json');
  const readLocal = async (): Promise<SafeModeState> => {
    if (!localFile.exists) return { active: false, crashTimestamps: [], triggeredAt: null };
    try {
      return JSON.parse(await localFile.text()) as SafeModeState;
    } catch {
      return { active: false, crashTimestamps: [], triggeredAt: null };
    }
  };
  return {
    async readState() {
      const [nativeState, localState] = await Promise.all([engine.getSafeModeState(), readLocal()]);
      const active = nativeState.active || localState.active;
      const merged = Array.from(new Set([...nativeState.crashTimestamps, ...localState.crashTimestamps])).sort(
        (a, b) => a - b,
      );
      return {
        active,
        crashTimestamps: merged,
        triggeredAt: nativeState.triggeredAt ?? localState.triggeredAt ?? null,
      };
    },
    async writeState(state) {
      if (!localFile.exists) {
        localFile.create({ intermediates: true, overwrite: true });
      }
      await localFile.write(JSON.stringify(state));
    },
    async exitSafeMode() {
      if (localFile.exists) localFile.delete();
      return engine.exitSafeMode();
    },
  };
}

let singleton: PluginManager | null = null;
let database: PluginDrizzleDb | null = null;
let initPromise: Promise<void> | null = null;

export async function getPluginManager(): Promise<PluginManager> {
  if (!singleton) {
    const sqlite = SQLite.openDatabaseSync('nuvstream.db');
    const db = drizzle(sqlite, { schema });
    database = db;
    const store = new PluginStore(db);
    const fileStore = createExpoFileStore();
    const safeMode = new SafeModeGuard(createNativeSafeModeBridge());
    singleton = new PluginManager({
      store,
      fileStore,
      safeMode,
      runtime: createNativeRuntime(fileStore),
      http: createKyHttpFetcher(),
      sha256: expoSha256,
    });
    const manager = singleton;
    initPromise = manager.initialize().then(() => {
      void manager.fillProviders().catch(() => undefined);
    });
  }
  await initPromise;
  return singleton;
}

/** The app's database, migrated and ready, for repositories outside the plugin store. */
export async function getDatabase(): Promise<PluginDrizzleDb> {
  await getPluginManager();
  return database!;
}
