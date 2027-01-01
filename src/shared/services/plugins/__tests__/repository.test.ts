import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { sql } from 'drizzle-orm';

import { PluginStore, migrateDatabase } from '../database.ts';
import { PluginManager } from '../plugin-manager.ts';
import { SafeModeGuard } from '../safe-mode.ts';
import { PluginManagerError } from '../types.ts';
import { createNodeFileStore, createNodeSafeModeBridge, nodeSha256, openTestDrizzleDb } from './helpers.ts';

/** What each address answers with: a body, an HTTP status, or no connection. Unlisted ones are 404. */
type Web = Record<string, string | number | 'offline'>;

async function withManager(run: (manager: PluginManager, web: Web, asked: string[]) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuv-repo-'));
  const opened = openTestDrizzleDb(path.join(dir, 'plugins.db'));
  const web: Web = {};
  const asked: string[] = [];
  const manager = new PluginManager({
    store: new PluginStore(opened.db),
    fileStore: createNodeFileStore(path.join(dir, 'storage')),
    safeMode: new SafeModeGuard(createNodeSafeModeBridge(path.join(dir, 'safe-mode.json')), () => 1),
    runtime: { testLoad: async () => {}, unsupportedReason: () => null },
    sha256: nodeSha256,
    http: {
      async fetchBytes(url) {
        asked.push(url);
        const answer = web[url] ?? 404;
        if (answer === 'offline') throw new PluginManagerError('NETWORK_ERROR', `Failed to fetch ${url}`, true);
        if (typeof answer === 'number') {
          throw new PluginManagerError('HTTP_ERROR', `HTTP ${answer} fetching ${url}`, answer >= 500);
        }
        return new TextEncoder().encode(answer);
      },
      async resolveRedirect(url) {
        return url === 'https://cutt.ly/known' ? 'https://host.test/repo.json' : 'https://cutt.ly/';
      },
    },
  });
  try {
    await run(manager, web, asked);
  } finally {
    opened.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const REPO = 'https://host.test/repo.json';
const repo = (...lists: unknown[]) => JSON.stringify({ name: 'Repo', pluginLists: lists });
const entry = (name: string) => ({ name, internalName: name, url: `${name}.cs3`, version: 1 });
const list = (...names: string[]) => JSON.stringify(names.map(entry));
const scraper = (id: string) => ({ id, name: id, version: '1', filename: `${id}.js` });
const names = (manager: PluginManager) => manager.listCatalogPlugins().map((p) => p.name);
const failsWith = (code: string, message?: RegExp) => (err: unknown) =>
  err instanceof PluginManagerError && err.code === code && (!message || message.test(err.message));

describe('Adding a repository by any link', () => {
  it('moves on to the next file only when there is no repository, and adds it once', () =>
    withManager(async (manager, web) => {
      web['https://host.test/'] = '<html>';
      web['https://host.test/repo.json'] = repo('list.json');
      web['https://host.test/list.json'] = list('a');

      assert.equal((await manager.addRepository('host.test')).url, REPO);
      for (const link of ['cloudstreamrepo://host.test', 'known', REPO]) await manager.addRepository(link);
      assert.deepEqual(manager.listRepositories().map((r) => r.url), [REPO]);
    }));

  it('stops at once when the server cannot be reached or fails', () =>
    withManager(async (manager, web, asked) => {
      for (const answer of ['offline', 503] as const) {
        web['https://host.test/'] = answer;
        asked.length = 0;
        await assert.rejects(() => manager.addRepository('host.test'));
        assert.deepEqual(asked, ['https://host.test/']);
      }
    }));

  it('reports unreadable content before a missing file, and an unknown short code', () =>
    withManager(async (manager, web) => {
      web['https://host.test/manifest.json'] = '{broken';
      await assert.rejects(() => manager.addRepository('host.test'), failsWith('INVALID_JSON'));
      await assert.rejects(() => manager.addRepository('other.test'), failsWith('HTTP_ERROR'));
      await assert.rejects(() => manager.addRepository('unknown'), failsWith('SHORT_CODE_NOT_FOUND'));
    }));
});

describe('C2.2 one broken entry', () => {
  it('keeps the good CloudStream entries and names the bad ones', () =>
    withManager(async (manager, web) => {
      web[REPO] = repo('list.json', 5);
      web['https://host.test/list.json'] = JSON.stringify([
        entry('a'),
        { name: 'No version', url: 'x.cs3' },
        'junk',
        entry('b'),
      ]);
      const added = await manager.addRepository(REPO);
      assert.deepEqual(names(manager), ['a', 'b']);
      assert.deepEqual(added.skipped, [
        { name: 'Entry 2', reason: 'Not a URL' },
        { name: 'No version', reason: 'Missing version' },
        { name: 'Entry 3', reason: 'Not an object' },
      ]);
      assert.deepEqual(manager.listRepositories()[0]!.skipped, added.skipped);
    }));

  it('keeps the good Nuvio entries, and the first of two with one id', () =>
    withManager(async (manager, web) => {
      const url = 'https://host.test/manifest.json';
      web[url] = JSON.stringify({
        scrapers: [scraper('a'), { id: 'nofile', version: '1' }, { ...scraper('a'), name: 'Again' }],
      });
      const added = await manager.addRepository(url);
      assert.deepEqual(names(manager), ['a']);
      assert.deepEqual(added.skipped, [{ name: 'nofile', reason: 'Missing filename' }]);

      web[url] = JSON.stringify({ scrapers: [{ name: 'Bad' }] });
      await assert.rejects(() => manager.addRepository(url), failsWith('INVALID_REPOSITORY', /Bad: Missing filename/));
      web['https://empty.test/manifest.json'] = JSON.stringify({ scrapers: [] });
      await manager.addRepository('https://empty.test/manifest.json');
    }));
});

describe('C2.3 failed plugin lists', () => {
  it('keeps the other list', () =>
    withManager(async (manager, web) => {
      web[REPO] = repo('gone.json?key=1', 'list.json');
      web['https://host.test/list.json'] = list('a');
      const added = await manager.addRepository(REPO);
      assert.deepEqual(names(manager), ['a']);
      assert.deepEqual(added.skipped, [{ name: 'gone.json (host.test)', reason: 'HTTP 404' }]);
    }));

  it('fails when every list fails', () =>
    withManager(async (manager, web) => {
      web[REPO] = repo('one.json', 'two.json');
      web['https://host.test/two.json'] = 'offline';
      await assert.rejects(() => manager.addRepository(REPO), failsWith('INVALID_REPOSITORY', /one\.json.*HTTP 404/));
      assert.equal(manager.listRepositories().length, 0);
    }));
});

describe('C2.4 refresh', () => {
  for (const again of ['refreshRepository', 'addRepository'] as const) {
    it(`keeps unseen entries after a failed list and drops them after a clean one (${again})`, () =>
      withManager(async (manager, web) => {
        web[REPO] = repo('one.json', 'two.json');
        web['https://host.test/one.json'] = list('a');
        web['https://host.test/two.json'] = list('b');
        web['https://host.test/b.cs3'] = 'code';
        await manager.addRepository(REPO);
        const b = manager.listCatalogPlugins().find((p) => p.name === 'b')!;
        await manager.installPlugin(b.id, true);

        web['https://host.test/two.json'] = 500;
        const partial = await manager[again](REPO);
        assert.equal(partial.skipped.length, 1);
        assert.equal(partial.consentAccepted, true);
        assert.deepEqual(names(manager), ['a', 'b']);
        assert.equal(manager.listInstalledPlugins()[0]!.name, 'b');

        web['https://host.test/two.json'] = '[]';
        assert.deepEqual((await manager[again](REPO)).skipped, []);
        assert.deepEqual(names(manager), ['a']);
        assert.equal(manager.listInstalledPlugins()[0]!.name, 'b');
      }));
  }
});

describe('C2.5 migration', () => {
  it('keeps existing repositories, with nothing skipped', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuv-c25-'));
    const opened = openTestDrizzleDb(path.join(dir, 'plugins.db'));
    try {
      migrateDatabase(opened.db, 7);
      opened.db.run(sql`
        INSERT INTO repositories (url, name, origin, plugin_list_urls, consent_accepted)
        VALUES ('https://host.test/repo.json', 'Old', 'cloudstream', '[]', 1)
      `);
      const [old] = new PluginStore(opened.db).listRepositories();
      assert.equal(old!.name, 'Old');
      assert.equal(old!.consentAccepted, true);
      assert.deepEqual(old!.skipped, []);
    } finally {
      opened.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
