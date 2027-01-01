import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { sql } from 'drizzle-orm';

import { LATEST_SCHEMA_VERSION, PluginStore, getUserVersion, migrateDatabase } from '../database.ts';
import { createKyHttpFetcher } from '../http.ts';
import { splitLanguages } from '../languages.ts';
import { PluginManager } from '../plugin-manager.ts';
import { parseCloudstreamPluginList, parseRepository } from '../repository-parser.ts';
import { SafeModeGuard } from '../safe-mode.ts';
import {
  type CatalogPlugin,
  INSTALL_STEPS,
  type InstallStep,
  PluginManagerError,
  makePluginId,
} from '../types.ts';
import { evaluateUpdate } from '../update-rules.ts';
import {
  createNodeFileStore,
  createNodeSafeModeBridge,
  isReadOnly,
  nodeSha256,
  openTestDrizzleDb,
} from './helpers.ts';

type RouteHandler = (res: http.ServerResponse) => void;

async function withServer(
  routes: Map<string, RouteHandler>,
  run: (baseUrl: string) => Promise<void>,
) {
  const server = http.createServer((req, res) => {
    const urlPath = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    const handler = routes.get(urlPath);
    if (!handler) {
      res.writeHead(404).end(`not found: ${urlPath}`);
      return;
    }
    handler(res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function sendText(res: http.ServerResponse, body: string, status = 200) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(body);
}

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function csRepo(base: string, listPath = '/list.json'): string {
  return JSON.stringify({ name: 'CS Repo', pluginLists: [`${base}${listPath}`] });
}

function csEntry(
  name: string,
  url: string,
  version: number,
  hash?: string,
  status = 1,
  apiVersion = 1,
): Record<string, unknown> {
  return {
    name,
    internalName: name,
    url,
    version,
    status,
    apiVersion,
    ...(hash ? { fileHash: hash } : {}),
  };
}

describe('T1.1 repository parser', () => {
  it('detects CloudStream repository and parses plugin list', async () => {
    const parsed = await parseRepository(
      'https://example.test/repo.json',
      new TextEncoder().encode(JSON.stringify({ name: 'CS Sample', pluginLists: ['plugins.json'] })),
      nodeSha256,
    );
    assert.equal(parsed.record.origin, 'cloudstream');
    assert.deepEqual(parsed.record.pluginListUrls, ['https://example.test/plugins.json']);

    const { catalog: list } = await parseCloudstreamPluginList(
      'https://example.test/repo.json',
      'https://example.test/plugins.json',
      new TextEncoder().encode(
        JSON.stringify([
          { name: 'Good', internalName: 'cs-good', url: 'good.cs3', version: 1, fileHash: 'ABC123', status: 1, tvTypes: ['Movie'] },
          { name: 'Off', internalName: 'cs-off', url: 'https://cdn.test/off.cs3', version: 2, status: 0 },
        ]),
      ),
      nodeSha256,
    );
    assert.equal(list.length, 2);
    assert.equal(list[0]!.fileUrl, 'https://example.test/good.cs3');
    assert.equal(list[0]!.fileHash, 'abc123');
    assert.equal(list[0]!.authorDisabled, false);
    assert.equal(list[1]!.authorDisabled, true);
  });

  const parseNuvio = (scrapers: object[]) =>
    parseRepository(
      'https://example.test/nuvio/manifest.json',
      new TextEncoder().encode(
        JSON.stringify({
          name: 'Nuvio Sample',
          scrapers: scrapers.map((s, i) => ({ id: `p${i}`, name: `P${i}`, version: '1', filename: `p${i}.js`, ...s })),
        }),
      ),
      nodeSha256,
    );

  it('C1.2 keeps contentLanguage so each language can be filtered', async () => {
    const { catalog } = await parseNuvio([{ contentLanguage: ['en', 'hi'] }, { language: 'fr' }, {}]);
    assert.deepEqual(catalog.map((p) => p.language), ['en, hi', 'fr', null]);
    assert.deepEqual(catalog.map((p) => splitLanguages(p.language)), [['en', 'hi'], ['fr'], []]);
  });

  it('C1.3 marks a plugin for another platform unsupported', async () => {
    const { catalog } = await parseNuvio([
      { supportedPlatforms: ['iOS'] },
      { disabledPlatforms: ['Android'] },
      { supportedPlatforms: ['ANDROID', 'ios'] },
      { supportedPlatforms: [], disabledPlatforms: ['ios'] },
    ]);
    assert.deepEqual(
      catalog.map((p) => p.unsupportedReason),
      ['Not made for Android', 'Not made for Android', null, null],
    );
  });

  it('detects Nuvio manifest and resolves relative URLs', async () => {
    const parsed = await parseRepository(
      'https://example.test/nuvio/manifest.json',
      new TextEncoder().encode(
        JSON.stringify({
          name: 'Nuvio',
          scrapers: [
            { id: 'n1', name: 'N1', filename: 'providers/n1.js', version: '1.2.0', supportedTypes: ['movie', 'tv'], enabled: true },
            { id: 'n2', name: 'N2', filename: 'providers/n2.js', version: '1.0.0', enabled: false },
          ],
        }),
      ),
      nodeSha256,
    );
    assert.equal(parsed.record.origin, 'nuvio');
    assert.equal(parsed.catalog[0]!.fileUrl, 'https://example.test/nuvio/providers/n1.js');
    assert.equal(parsed.catalog[1]!.authorDisabled, true);
  });

  it('rejects unknown, invalid, empty, ambiguous, oversized and non-http manifests', async () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    await assert.rejects(
      () => parseRepository('https://example.test/r.json', enc('{"foo":"bar"}'), nodeSha256),
      (err: unknown) => err instanceof PluginManagerError && err.code === 'UNKNOWN_REPOSITORY_FORMAT',
    );
    await assert.rejects(
      () => parseRepository('https://example.test/r.json', enc('{bad json'), nodeSha256),
      (err: unknown) => err instanceof PluginManagerError && err.code === 'INVALID_JSON',
    );
    await assert.rejects(
      () => parseRepository('https://example.test/r.json', new Uint8Array(0), nodeSha256),
      (err: unknown) => err instanceof PluginManagerError && err.code === 'INVALID_REPOSITORY',
    );
    await assert.rejects(
      () => parseRepository('https://example.test/r.json', enc('{"pluginLists":["a"],"scrapers":[]}'), nodeSha256),
      (err: unknown) => err instanceof PluginManagerError && err.code === 'INVALID_REPOSITORY',
    );
    await assert.rejects(
      () => parseRepository('https://example.test/r.json', enc('{"name":"big","scrapers":[]}'), nodeSha256, { maxBytes: 12 }),
      (err: unknown) => err instanceof PluginManagerError && err.code === 'MANIFEST_TOO_LARGE',
    );
    await assert.rejects(
      () => parseRepository('ftp://example.test/r.json', enc('{"name":"x","scrapers":[]}'), nodeSha256),
      (err: unknown) => err instanceof PluginManagerError && err.code === 'INVALID_URL',
    );
  });
});

describe('T1.3 & T1.6 update rules', () => {
  it('handles CloudStream higher, equal, lower and -1 force-update', async () => {
    const id = await makePluginId('cloudstream', 'https://repo.test/r.json', 'demo', nodeSha256);
    const installed = {
      id,
      origin: 'cloudstream' as const,
      repositoryUrl: 'https://repo.test/r.json',
      internalName: 'demo',
      name: 'Demo',
      version: '2',
      previousVersion: null,
      fileHash: 'h2',
      previousFileHash: null,
      hashVerified: true,
      rolledBackFromVersion: null,
      rolledBackFromHash: null,
      enabled: true,
      status: 'ready' as const,
      activePath: '/tmp/demo',
      previousPath: null,
      lastError: null,
      unsupportedReason: null,
      installedAt: 1,
      updatedAt: 1,
    };
    const cat = (version: string, fileHash: string | null = null, authorDisabled = false): CatalogPlugin => ({
      id,
      origin: 'cloudstream',
      repositoryUrl: 'https://repo.test/r.json',
      internalName: 'demo',
      name: 'Demo',
      version,
      fileUrl: 'https://repo.test/demo.cs3',
      fileHash,
      authorDisabled,
      description: null,
      language: null,
      types: [],
      tvTypes: [],
      apiVersion: 1,
      iconUrl: null,
      unsupportedReason: null,
      installError: null,
    });

    assert.equal(evaluateUpdate(installed, cat('10')).kind, 'new-version');
    assert.equal(evaluateUpdate(installed, cat('2')).kind, 'none');
    assert.equal(evaluateUpdate(installed, cat('1')).kind, 'none');
    assert.equal(evaluateUpdate(installed, cat('-1', 'h2')).kind, 'none');
    assert.equal(evaluateUpdate(installed, cat('-1', 'h3')).kind, 'force-update');
    assert.equal(evaluateUpdate(installed, cat('5', 'h5', true)).kind, 'disabled-by-author');
  });

  it('handles Nuvio semver, code-changed and rollback blocking', async () => {
    const id = await makePluginId('nuvio', 'https://repo.test/m.json', 'demo', nodeSha256);
    const installed = {
      id,
      origin: 'nuvio' as const,
      repositoryUrl: 'https://repo.test/m.json',
      internalName: 'demo',
      name: 'Demo',
      version: '1.2.2',
      previousVersion: null,
      fileHash: 'old',
      previousFileHash: null,
      hashVerified: false,
      rolledBackFromVersion: '1.2.10',
      rolledBackFromHash: 'bad-v',
      enabled: true,
      status: 'ready' as const,
      activePath: '/tmp/demo.js',
      previousPath: null,
      lastError: null,
      unsupportedReason: null,
      installedAt: 1,
      updatedAt: 1,
    };
    const cat = (version: string): CatalogPlugin => ({
      id,
      origin: 'nuvio',
      repositoryUrl: 'https://repo.test/m.json',
      internalName: 'demo',
      name: 'Demo',
      version,
      fileUrl: 'https://repo.test/demo.js',
      fileHash: null,
      authorDisabled: false,
      description: null,
      language: null,
      types: [],
      tvTypes: [],
      apiVersion: null,
      iconUrl: null,
      unsupportedReason: null,
      installError: null,
    });

    assert.equal(evaluateUpdate(installed, cat('1.2.10')).kind, 'blocked-rollback');
    assert.equal(evaluateUpdate(installed, cat('1.3.0')).kind, 'new-version');
    assert.equal(evaluateUpdate(installed, cat('1.1.9')).kind, 'none');
    const codeChanged = evaluateUpdate(installed, cat('1.2.2'), 'new-hash');
    assert.equal(codeChanged.kind, 'code-changed');
    assert.equal(codeChanged.reason, 'Code changed');
  });
});

describe('T1.10 Drizzle SQLite migrations', () => {
  it('migrates v1 to latest while preserving all data', () => {
    const dir = makeTempDir('nuv-mig-');
    const dbPath = path.join(dir, 'nuvstream.db');
    try {
      const first = openTestDrizzleDb(dbPath);
      migrateDatabase(first.db, 1);
      assert.equal(getUserVersion(first.db), 1);

      first.db.run(sql`
        INSERT INTO repositories (url, name, description, origin, plugin_list_urls, last_refreshed_at, consent_accepted, last_error)
        VALUES ('https://repo.test/r.json', 'Test Repo', 'Desc', 'cloudstream', '["https://repo.test/list.json"]', 1234, 1, NULL)
      `);
      first.db.run(sql`
        INSERT INTO catalog_plugins (id, origin, repository_url, internal_name, name, version, file_url, file_hash, author_disabled, description, language, types, tv_types)
        VALUES ('cloudstream:abc:good', 'cloudstream', 'https://repo.test/r.json', 'good', 'Good', '1', 'https://repo.test/good.cs3', 'deadbeef', 0, 'D', 'en', '["Movie"]', '["Movie"]')
      `);
      first.db.run(sql`
        INSERT INTO installed_plugins (id, origin, repository_url, internal_name, name, version, previous_version, file_hash, previous_file_hash, hash_verified, rolled_back_from_version, enabled, status, active_path, previous_path, last_error, installed_at, updated_at)
        VALUES ('cloudstream:abc:good', 'cloudstream', 'https://repo.test/r.json', 'good', 'Good', '1', NULL, 'deadbeef', NULL, 1, NULL, 0, 'ready', '/data/good.cs3', NULL, NULL, 100, 200)
      `);
      first.db.run(sql`INSERT INTO settings (key, value) VALUES ('auto_update_enabled', 'true')`);
      first.close();

      const second = openTestDrizzleDb(dbPath);
      const store = new PluginStore(second.db);
      assert.equal(getUserVersion(second.db), LATEST_SCHEMA_VERSION);
      assert.equal(store.listRepositories()[0]!.consentAccepted, true);
      assert.equal(store.listCatalogPlugins()[0]!.unsupportedReason, null);
      assert.equal(store.listInstalledPlugins()[0]!.enabled, false);
      assert.equal(store.listInstalledPlugins()[0]!.rolledBackFromHash, null);
      assert.equal(store.getSettings().autoUpdateEnabled, true);
      second.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Phase 1 PluginManager integration (with ky + Drizzle + real SQLite)', () => {
  function createHarness(dir: string) {
    let now = 1_000_000;
    let testLoadImpl: (origin: string, filePath: string, plugin: CatalogPlugin) => Promise<void> = async () => {};
    let unsupportedImpl: (plugin: CatalogPlugin) => string | null = () => null;
    let stepHook: ((step: InstallStep) => void) | undefined;

    const dbPath = path.join(dir, 'plugins.db');
    const storageDir = path.join(dir, 'storage');
    const safeModePath = path.join(dir, 'safe-mode.json');

    let opened = openTestDrizzleDb(dbPath);
    const build = () => {
      const store = new PluginStore(opened.db);
      const fileStore = createNodeFileStore(storageDir);
      const safeMode = new SafeModeGuard(createNodeSafeModeBridge(safeModePath), () => now);
      return new PluginManager({
        store,
        fileStore,
        safeMode,
        runtime: {
          async testLoad(origin, filePath, plugin) {
            assert.equal(isReadOnly(filePath), true, 'Plugin file must be read-only before testLoad');
            await testLoadImpl(origin, filePath, plugin);
          },
          unsupportedReason: (plugin) => unsupportedImpl(plugin),
        },
        http: createKyHttpFetcher({ timeoutMs: 5_000, retry: 0 }),
        sha256: nodeSha256,
        clock: () => now,
        stepHook: (step) => stepHook?.(step),
      });
    };

    let manager = build();
    return {
      get manager() {
        return manager;
      },
      setTestLoad(fn: typeof testLoadImpl) {
        testLoadImpl = fn;
      },
      setUnsupported(fn: typeof unsupportedImpl) {
        unsupportedImpl = fn;
      },
      setStepHook(fn: typeof stepHook) {
        stepHook = fn;
      },
      async restart() {
        opened.close();
        opened = openTestDrizzleDb(dbPath);
        manager = build();
        await manager.initialize();
      },
      close() {
        opened.close();
      },
    };
  }

  it('T1.2 refresh preserves user choices and remove isolates repository', async () => {
    const dir = makeTempDir('nuv-t12-');
    const routes = new Map<string, RouteHandler>();
    const h = createHarness(dir);
    try {
      await withServer(routes, async (base) => {
        const goodV1 = 'cs-good-v1';
        const otherV1 = 'other-v1';
        routes.set('/repo1.json', (res) => sendText(res, csRepo(base, '/list1.json')));
        routes.set('/list1.json', (res) => sendText(res, JSON.stringify([csEntry('cs-good', `${base}/good1.cs3`, 1, undefined)])));
        routes.set('/good1.cs3', (res) => sendText(res, goodV1));
        routes.set('/repo2.json', (res) => sendText(res, csRepo(base, '/list2.json')));
        routes.set('/list2.json', (res) => sendText(res, JSON.stringify([csEntry('cs-other', `${base}/other1.cs3`, 1)])));
        routes.set('/other1.cs3', (res) => sendText(res, otherV1));

        await h.manager.addRepository(`${base}/repo1.json`);
        await h.manager.addRepository(`${base}/repo2.json`);
        const id1 = await makePluginId('cloudstream', `${base}/repo1.json`, 'cs-good', nodeSha256);
        const id2 = await makePluginId('cloudstream', `${base}/repo2.json`, 'cs-other', nodeSha256);

        await h.manager.installPlugin(id1, true);
        await h.manager.installPlugin(id2, true);
        await h.manager.setPluginEnabled(id1, false);

        routes.set('/list1.json', (res) => sendText(res, JSON.stringify([csEntry('cs-good', `${base}/good1.cs3`, 2)])));
        const refreshed = await h.manager.refreshRepository(`${base}/repo1.json`);
        assert.equal(refreshed.consentAccepted, true);
        const p1 = h.manager.listInstalledPlugins().find((p) => p.id === id1)!;
        assert.equal(p1.enabled, false);
        assert.equal(p1.status, 'update');

        const file1 = p1.activePath;
        const file2 = h.manager.listInstalledPlugins().find((p) => p.id === id2)!.activePath;
        await h.manager.removeRepository(`${base}/repo1.json`);
        assert.deepEqual(h.manager.listInstalledPlugins().map((p) => p.id), [id2]);
        assert.equal(fs.existsSync(file1), false);
        assert.equal(fs.existsSync(file2), true);
      });
    } finally {
      h.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a first install that fails stays marked failed until a later install succeeds', async () => {
    const dir = makeTempDir('nuv-failed-install-');
    const routes = new Map<string, RouteHandler>();
    const h = createHarness(dir);
    try {
      await withServer(routes, async (base) => {
        routes.set('/repo.json', (res) => sendText(res, csRepo(base)));
        routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-flaky', `${base}/flaky.cs3`, 1)])));
        routes.set('/flaky.cs3', (res) => sendText(res, 'bytes'));

        await h.manager.addRepository(`${base}/repo.json`);
        const id = await makePluginId('cloudstream', `${base}/repo.json`, 'cs-flaky', nodeSha256);
        const failedCatalog = () => h.manager.listCatalogPlugins().find((p) => p.id === id)!;

        h.setTestLoad(async () => {
          throw new Error('boom');
        });
        await assert.rejects(() => h.manager.installPlugin(id, true));
        assert.match(failedCatalog().installError ?? '', /boom/);

        // A refresh keeps the failure, so it is not offered again as new.
        await h.manager.refreshRepository(`${base}/repo.json`);
        assert.match(failedCatalog().installError ?? '', /boom/);

        h.setTestLoad(async () => {});
        await h.manager.installPlugin(id, true);
        assert.equal(failedCatalog().installError, null);
        assert.equal(h.manager.listInstalledPlugins().length, 1);
      });
    } finally {
      h.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('T1.4 hash mismatch rejects install and leaves no file behind', async () => {
    const dir = makeTempDir('nuv-t14-');
    const routes = new Map<string, RouteHandler>();
    const h = createHarness(dir);
    try {
      await withServer(routes, async (base) => {
        routes.set('/repo.json', (res) => sendText(res, csRepo(base)));
        routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-bad-hash', `${base}/bad.cs3`, 1, '0'.repeat(64))])));
        routes.set('/bad.cs3', (res) => sendText(res, 'tampered'));

        await h.manager.addRepository(`${base}/repo.json`);
        const id = await makePluginId('cloudstream', `${base}/repo.json`, 'cs-bad-hash', nodeSha256);
        await assert.rejects(
          () => h.manager.installPlugin(id, true),
          (err: unknown) => err instanceof PluginManagerError && err.code === 'HASH_MISMATCH',
        );
        assert.equal(h.manager.listInstalledPlugins().length, 0);
        assert.equal(fs.readdirSync(h.manager.fileStore.activeDir).length, 0);
        assert.equal(fs.readdirSync(h.manager.fileStore.tmpDir).length, 0);
      });
    } finally {
      h.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('T1.5 broken update fails test load and keeps v1 active', async () => {
    const dir = makeTempDir('nuv-t15-');
    const routes = new Map<string, RouteHandler>();
    const h = createHarness(dir);
    try {
      await withServer(routes, async (base) => {
        const v1 = 'cs-good-v1';
        const v2 = 'cs-broken-v2';
        const h1 = await nodeSha256(v1);
        const h2 = await nodeSha256(v2);
        routes.set('/repo.json', (res) => sendText(res, csRepo(base)));
        routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-good', `${base}/v1.cs3`, 1, h1)])));
        routes.set('/v1.cs3', (res) => sendText(res, v1));
        routes.set('/v2.cs3', (res) => sendText(res, v2));

        await h.manager.addRepository(`${base}/repo.json`);
        const id = await makePluginId('cloudstream', `${base}/repo.json`, 'cs-good', nodeSha256);
        await h.manager.installPlugin(id, true);

        routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-good', `${base}/v2.cs3`, 2, h2)])));
        await h.manager.refreshRepository(`${base}/repo.json`);
        h.setTestLoad(async (_o, _f, p) => {
          if (p.version === '2') throw new Error('ClassNotFoundException');
        });

        await assert.rejects(
          () => h.manager.updatePlugin(id),
          (err: unknown) => err instanceof PluginManagerError && err.code === 'TEST_LOAD_FAILED',
        );
        const current = h.manager.listInstalledPlugins()[0]!;
        assert.equal(current.version, '1');
        assert.equal(fs.readFileSync(current.activePath, 'utf8'), v1);
        assert.match(current.lastError ?? '', /ClassNotFoundException/);

        h.setTestLoad(async () => {
          throw new Error(
            'Call rejected.\n→ Caused by: java.lang.NoClassDefFoundError: Class not found: com.lagradost.cloudstream3.ui.home.HomeViewModel',
          );
        });
        await assert.rejects(() => h.manager.updatePlugin(id), /: It needs the CloudStream app itself\.$/);
      });
    } finally {
      h.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('T1.6 rollback restores v1 and prevents auto-update back to v2', async () => {
    const dir = makeTempDir('nuv-t16-');
    const routes = new Map<string, RouteHandler>();
    const h = createHarness(dir);
    try {
      await withServer(routes, async (base) => {
        const v1 = 'v1';
        const v2 = 'v2';
        const v3 = 'v3';
        routes.set('/repo.json', (res) => sendText(res, csRepo(base)));
        routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-good', `${base}/v1.cs3`, 1, undefined)])));
        routes.set('/v1.cs3', (res) => sendText(res, v1));
        routes.set('/v2.cs3', (res) => sendText(res, v2));
        routes.set('/v3.cs3', (res) => sendText(res, v3));

        await h.manager.addRepository(`${base}/repo.json`);
        const id = await makePluginId('cloudstream', `${base}/repo.json`, 'cs-good', nodeSha256);
        await h.manager.installPlugin(id, true);

        const h2 = await nodeSha256(v2);
        routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-good', `${base}/v2.cs3`, 2, h2)])));
        await h.manager.refreshRepository(`${base}/repo.json`);
        await h.manager.updatePlugin(id);

        const rolledBack = await h.manager.rollbackPlugin(id);
        assert.equal(rolledBack.version, '1');
        assert.equal(rolledBack.rolledBackFromVersion, '2');
        assert.equal(fs.readFileSync(rolledBack.activePath, 'utf8'), v1);

        h.manager.setAutoUpdateEnabled(true);
        const batch2 = await h.manager.updateAll(true);
        assert.equal(batch2.updated.length, 0);
        assert.equal(h.manager.listInstalledPlugins()[0]!.version, '1');

        const h3 = await nodeSha256(v3);
        routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-good', `${base}/v3.cs3`, 3, h3)])));
        await h.manager.refreshRepository(`${base}/repo.json`);
        const batch3 = await h.manager.updateAll(true);
        assert.deepEqual(batch3.updated, [id]);
        assert.equal(h.manager.listInstalledPlugins()[0]!.version, '3');
      });
    } finally {
      h.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('T1.7 recovers cleanly from simulated crash at every install step', async () => {
    const v1 = 'cs-good-v1';
    const v2 = 'cs-good-v2';
    const h1 = await nodeSha256(v1);
    const h2 = await nodeSha256(v2);

    for (const crashStep of INSTALL_STEPS) {
      const dir = makeTempDir(`nuv-t17-${crashStep}-`);
      const routes = new Map<string, RouteHandler>();
      const h = createHarness(dir);
      try {
        await withServer(routes, async (base) => {
          routes.set('/repo.json', (res) => sendText(res, csRepo(base)));
          routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-good', `${base}/v1.cs3`, 1, h1)])));
          routes.set('/v1.cs3', (res) => sendText(res, v1));
          routes.set('/v2.cs3', (res) => sendText(res, v2));

          await h.manager.addRepository(`${base}/repo.json`);
          const id = await makePluginId('cloudstream', `${base}/repo.json`, 'cs-good', nodeSha256);
          await h.manager.installPlugin(id, true);

          routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-good', `${base}/v2.cs3`, 2, h2)])));
          await h.manager.refreshRepository(`${base}/repo.json`);

          h.setStepHook((step) => {
            if (step === crashStep) throw new Error(`Simulated stop at ${step}`);
          });
          await assert.rejects(() => h.manager.updatePlugin(id));

          h.setStepHook(undefined);
          await h.restart();

          const current = h.manager.listInstalledPlugins()[0]!;
          assert.equal(fs.existsSync(current.activePath), true, `missing file after ${crashStep}`);
          assert.equal(fs.readFileSync(current.activePath, 'utf8'), v1, `expected v1 after ${crashStep}`);
          assert.equal(fs.readdirSync(h.manager.fileStore.tmpDir).length, 0);
          assert.equal(await h.manager.fileStore.readJournal(), null);
        });
      } finally {
        h.close();
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('T1.8 two crashes within 60 seconds activate safe mode and disable plugins', async () => {
    const dir = makeTempDir('nuv-t18-');
    const routes = new Map<string, RouteHandler>();
    const h = createHarness(dir);
    try {
      await withServer(routes, async (base) => {
        routes.set('/repo.json', (res) => sendText(res, csRepo(base)));
        routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-crash', `${base}/crash.cs3`, 1)])));
        routes.set('/crash.cs3', (res) => sendText(res, 'crash-bin'));

        await h.manager.addRepository(`${base}/repo.json`);
        const id = await makePluginId('cloudstream', `${base}/repo.json`, 'cs-crash', nodeSha256);
        await h.manager.installPlugin(id, true);
        assert.equal(h.manager.listInstalledPlugins()[0]!.enabled, true);

        assert.equal((await h.manager.recordCrash(10_000)).active, false);
        assert.equal((await h.manager.recordCrash(80_000)).active, false);
        assert.equal((await h.manager.recordCrash(120_000)).active, true);
        assert.equal(h.manager.listInstalledPlugins()[0]!.enabled, false);

        await assert.rejects(
          () => h.manager.setPluginEnabled(id, true),
          (err: unknown) => err instanceof PluginManagerError && err.code === 'SAFE_MODE_ACTIVE',
        );

        await h.manager.exitSafeMode();
        assert.equal((await h.manager.setPluginEnabled(id, true)).enabled, true);
      });
    } finally {
      h.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('T1.9 marks unsupported plugin and blocks install', async () => {
    const dir = makeTempDir('nuv-t19-');
    const routes = new Map<string, RouteHandler>();
    const h = createHarness(dir);
    try {
      await withServer(routes, async (base) => {
        h.setUnsupported((p) => (p.apiVersion && p.apiVersion > 1 ? `API ${p.apiVersion} unsupported` : null));
        routes.set('/repo.json', (res) => sendText(res, csRepo(base)));
        routes.set('/list.json', (res) => sendText(res, JSON.stringify([csEntry('cs-future', `${base}/f.cs3`, 1, undefined, 1, 99)])));

        await h.manager.addRepository(`${base}/repo.json`);
        const cat = h.manager.listCatalogPlugins()[0]!;
        assert.match(cat.unsupportedReason ?? '', /API 99/);

        await assert.rejects(
          () => h.manager.installPlugin(cat.id, true),
          (err: unknown) => err instanceof PluginManagerError && err.code === 'UNSUPPORTED_PLUGIN',
        );
        assert.equal(h.manager.listInstalledPlugins().length, 0);
      });
    } finally {
      h.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('T1.11 enforces consent, auto-update default, Nuvio code-change guard and read-only files', async () => {
    const dir = makeTempDir('nuv-t111-');
    const routes = new Map<string, RouteHandler>();
    const h = createHarness(dir);
    try {
      await withServer(routes, async (base) => {
        const nuvioV1 = 'module.exports.getStreams = async () => [];';
        const nuvioChanged = 'module.exports.getStreams = async () => [{ url: "https://x.test/a.mp4" }];';
        routes.set('/manifest.json', (res) =>
          sendText(res, JSON.stringify({ name: 'Nuvio', scrapers: [{ id: 'n1', name: 'N1', filename: 'n1.js', version: '1.0.0' }] })),
        );
        routes.set('/n1.js', (res) => sendText(res, nuvioV1));

        await h.manager.addRepository(`${base}/manifest.json`);
        const id = await makePluginId('nuvio', `${base}/manifest.json`, 'n1', nodeSha256);

        assert.equal(h.manager.getSettings().autoUpdateEnabled, false);
        await assert.rejects(
          () => h.manager.installPlugin(id, false),
          (err: unknown) => err instanceof PluginManagerError && err.code === 'CONSENT_REQUIRED',
        );

        const installed = await h.manager.installPlugin(id, true);
        assert.equal(isReadOnly(installed.activePath), true);
        assert.equal(installed.hashVerified, false);

        routes.set('/n1.js', (res) => sendText(res, nuvioChanged));
        const info = await h.manager.checkUpdate(id);
        assert.equal(info.kind, 'code-changed');
        assert.equal(h.manager.listInstalledPlugins()[0]!.status, 'update');

        h.manager.setAutoUpdateEnabled(true);
        await assert.rejects(
          () => h.manager.updatePlugin(id, true),
          (err: unknown) => err instanceof PluginManagerError && err.code === 'CODE_CHANGED_MANUAL_ONLY',
        );
        assert.equal(fs.readFileSync(h.manager.listInstalledPlugins()[0]!.activePath, 'utf8'), nuvioV1);

        const updated = await h.manager.updatePlugin(id, false);
        assert.equal(updated.fileHash, await nodeSha256(nuvioChanged));
      });
    } finally {
      h.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
