import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import { drizzle } from 'drizzle-orm/expo-sqlite/driver';

import { type PluginDrizzleDb } from '../database.ts';
import { schema } from '../schema.ts';
import type {
  HashFn,
  InstallJournal,
  Origin,
  PluginFileStore,
  SafeModeBridge,
  SafeModeState,
} from '../types.ts';

export const nodeSha256: HashFn = async (input) => {
  const hash = createHash('sha256');
  hash.update(input);
  return hash.digest('hex');
};

/**
 * Wraps Node's built-in DatabaseSync with the tiny prepareSync interface expected by drizzle-orm/expo-sqlite.
 * That lets tests execute the exact same Drizzle driver, schema and queries used on Android.
 */
export function openTestDrizzleDb(filePath: string): { db: PluginDrizzleDb; close: () => void } {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const raw = new DatabaseSync(filePath);
  const client = {
    prepareSync(sqlText: string) {
      const stmt = raw.prepare(sqlText);
      return {
        executeSync(params: unknown[] = []) {
          const bound = normalizeParams(params);
          const isSelect = /^\s*(SELECT|PRAGMA|WITH)\b/i.test(sqlText) && !/PRAGMA\s+\w+\s*=/i.test(sqlText);
          if (isSelect || /\bRETURNING\b/i.test(sqlText)) {
            const rows = stmt.all(...bound);
            return {
              changes: 0,
              lastInsertRowId: 0,
              getAllSync: () => rows,
              getFirstSync: () => rows[0] ?? null,
            };
          }
          const result = stmt.run(...bound);
          return {
            changes: Number(result.changes),
            lastInsertRowId: Number(result.lastInsertRowid),
            getAllSync: () => [],
            getFirstSync: () => null,
          };
        },
        executeForRawResultSync(params: unknown[] = []) {
          const bound = normalizeParams(params);
          stmt.setReturnArrays(true);
          const rows = stmt.all(...bound);
          stmt.setReturnArrays(false);
          return {
            getAllSync: () => rows,
            getFirstSync: () => rows[0] ?? null,
          };
        },
      };
    },
  };
  const db = drizzle(client as unknown as Parameters<typeof drizzle>[0], { schema }) as PluginDrizzleDb;
  return { db, close: () => raw.close() };
}

function normalizeParams(params: unknown[]): SQLInputValue[] {
  return params.map((value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    return value as SQLInputValue;
  });
}

function safeName(pluginId: string): string {
  return pluginId.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function extFor(origin: Origin): string {
  return origin === 'cloudstream' ? 'cs3' : 'js';
}

export function createNodeFileStore(rootDir: string): PluginFileStore {
  const activeDir = path.join(rootDir, 'active');
  const rollbackDir = path.join(rootDir, 'rollback');
  const tmpDir = path.join(rootDir, 'tmp');
  const journalPath = path.join(rootDir, 'install-journal.json');

  fs.mkdirSync(activeDir, { recursive: true });
  fs.mkdirSync(rollbackDir, { recursive: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  const makeWritable = (filePath: string) => {
    if (fs.existsSync(filePath)) {
      fs.chmodSync(filePath, 0o644);
    }
  };

  return {
    activeDir,
    rollbackDir,
    tmpDir,
    activeFile(pluginId, origin, fileHash) {
      return path.join(activeDir, `${safeName(pluginId)}-${fileHash.slice(0, 16)}.${extFor(origin)}`);
    },
    rollbackFile(pluginId, origin, fileHash) {
      return path.join(rollbackDir, `${safeName(pluginId)}-${fileHash.slice(0, 16)}.${extFor(origin)}`);
    },
    createTempPath(pluginId, origin) {
      fs.mkdirSync(tmpDir, { recursive: true });
      return path.join(tmpDir, `${safeName(pluginId)}-${process.hrtime.bigint()}.${extFor(origin)}.tmp`);
    },
    exists(filePath) {
      return fs.existsSync(filePath);
    },
    async writeBytes(filePath, bytes) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      makeWritable(filePath);
      fs.writeFileSync(filePath, bytes);
    },
    async readText(filePath) {
      return fs.readFileSync(filePath, 'utf8');
    },
    async sha256File(filePath) {
      return nodeSha256(fs.readFileSync(filePath));
    },
    async markReadOnly(filePath) {
      fs.chmodSync(filePath, 0o444);
    },
    async moveReplacing(source, target) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      makeWritable(source);
      makeWritable(target);
      if (fs.existsSync(target)) fs.rmSync(target, { force: true });
      fs.renameSync(source, target);
    },
    async deleteSafely(filePath) {
      if (!filePath || !fs.existsSync(filePath)) return;
      makeWritable(filePath);
      fs.rmSync(filePath, { force: true });
    },
    async cleanupTempFiles() {
      if (!fs.existsSync(tmpDir)) return;
      for (const entry of fs.readdirSync(tmpDir)) {
        const full = path.join(tmpDir, entry);
        makeWritable(full);
        fs.rmSync(full, { force: true });
      }
    },
    async writeJournal(journal: InstallJournal) {
      fs.mkdirSync(path.dirname(journalPath), { recursive: true });
      fs.writeFileSync(journalPath, JSON.stringify(journal), 'utf8');
    },
    async readJournal() {
      if (!fs.existsSync(journalPath)) return null;
      try {
        return JSON.parse(fs.readFileSync(journalPath, 'utf8')) as InstallJournal;
      } catch {
        return null;
      }
    },
    async clearJournal() {
      if (fs.existsSync(journalPath)) fs.rmSync(journalPath, { force: true });
    },
  };
}

export function createNodeSafeModeBridge(filePath: string): SafeModeBridge {
  return {
    async readState(): Promise<SafeModeState> {
      if (!fs.existsSync(filePath)) {
        return { active: false, crashTimestamps: [], triggeredAt: null };
      }
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as SafeModeState;
    },
    async writeState(state: SafeModeState): Promise<void> {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(state), 'utf8');
    },
    async exitSafeMode(): Promise<SafeModeState> {
      const cleared: SafeModeState = { active: false, crashTimestamps: [], triggeredAt: null };
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(cleared), 'utf8');
      return cleared;
    },
  };
}

export function isReadOnly(filePath: string): boolean {
  const mode = fs.statSync(filePath).mode;
  return (mode & 0o222) === 0;
}
