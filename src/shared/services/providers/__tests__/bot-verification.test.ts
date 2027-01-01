import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import { openTestDrizzleDb } from '../../plugins/__tests__/helpers.ts';
import { PluginStore } from '../../plugins/database.ts';
import { saveContentPreferences } from '../../plugins/content-preferences.ts';
import type { InstalledPlugin } from '../../plugins/types.ts';
import { listAddons, saveAddon } from '../../addons/store.ts';
import {
  autoDisableIfBotVerification,
  isBotVerificationError,
} from '../bot-verification.ts';

async function withStore(run: (store: PluginStore) => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvstream-bot-verify-'));
  const { db, close } = openTestDrizzleDb(path.join(dir, 'test.db'));
  try {
    await run(new PluginStore(db));
  } finally {
    close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function makePlugin(overrides: Partial<InstalledPlugin> = {}): InstalledPlugin {
  return {
    id: 'cloudstream:abc:Cinema',
    origin: 'cloudstream',
    repositoryUrl: 'https://repo.example/manifest.json',
    internalName: 'Cinema',
    name: 'Cinema',
    version: '1.0.0',
    previousVersion: null,
    fileHash: 'hash',
    previousFileHash: null,
    hashVerified: true,
    rolledBackFromVersion: null,
    rolledBackFromHash: null,
    enabled: true,
    status: 'ready',
    activePath: '/plugins/cinema.cs3',
    previousPath: null,
    lastError: null,
    unsupportedReason: null,
    installedAt: 1,
    updatedAt: 1,
    disabledProviders: [],
    ...overrides,
  };
}

describe('bot verification detection and auto-disable', () => {
  it('recognizes Cloudflare, Turnstile, captcha, and security check errors', () => {
    assert.equal(isBotVerificationError(new Error('protected by Cloudflare')), true);
    assert.equal(isBotVerificationError('Performing security verification'), true);
    assert.equal(isBotVerificationError('Quick security check: tap the checkbox'), true);
    assert.equal(isBotVerificationError('cf-mitigated: challenge'), true);
    assert.equal(isBotVerificationError('Just a moment... Checking your browser'), true);
    assert.equal(isBotVerificationError('Robot verification required'), true);
    assert.equal(isBotVerificationError('reCAPTCHA challenge failed'), true);
    assert.equal(isBotVerificationError('HTTP 503 ddos-guard'), true);
  });

  it('ignores normal network, missing, or generic 403 errors', () => {
    assert.equal(isBotVerificationError(new Error('HTTP 403 Forbidden')), false);
    assert.equal(isBotVerificationError(new Error('HTTP 404 Not Found')), false);
    assert.equal(isBotVerificationError(new Error('Request timed out after 30000ms')), false);
    assert.equal(isBotVerificationError(null), false);
  });

  it('does nothing when autoDisableBotVerification setting is off', async () => {
    await withStore(async (store) => {
      const plugin = makePlugin();
      const disabled: string[] = [];
      const changed = await autoDisableIfBotVerification(
        {
          store,
          listInstalledPlugins: () => [plugin],
          setPluginEnabled: async (id) => disabled.push(id),
          setProviderEnabled: async (id, name) => disabled.push(`${id}#${name}`),
        },
        { pluginId: plugin.id, provider: plugin.name, origin: 'cloudstream' },
        new Error('Cloudflare challenge'),
      );
      assert.equal(changed, false);
      assert.deepEqual(disabled, []);
    });
  });

  it('disables a single plugin or specific multi-provider when enabled', async () => {
    await withStore(async (store) => {
      saveContentPreferences(store, { autoDisableBotVerification: true });
      const plugin = makePlugin();
      const calls: string[] = [];
      const manager = {
        store,
        listInstalledPlugins: () => [plugin],
        setPluginEnabled: async (id: string, enabled: boolean) => calls.push(`plugin:${id}:${enabled}`),
        setProviderEnabled: async (id: string, name: string, enabled: boolean) =>
          calls.push(`provider:${id}:${name}:${enabled}`),
      };

      const single = await autoDisableIfBotVerification(
        manager,
        { pluginId: plugin.id, provider: 'Cinema', origin: 'cloudstream', engineName: null },
        new Error('Performing security verification'),
      );
      assert.equal(single, true);

      const multi = await autoDisableIfBotVerification(
        manager,
        { pluginId: plugin.id, provider: 'Cinemacity', origin: 'cloudstream', engineName: 'Cinemacity' },
        new Error('protected by Cloudflare'),
      );
      assert.equal(multi, true);

      assert.deepEqual(calls, [
        `plugin:${plugin.id}:false`,
        `provider:${plugin.id}:Cinemacity:false`,
      ]);
    });
  });

  it('disables an add-on when it fails with bot verification', async () => {
    await withStore(async (store) => {
      saveContentPreferences(store, { autoDisableBotVerification: true });
      saveAddon(store, { manifestUrl: 'https://addon.example/manifest.json', name: 'TestAddon' });
      const [addon] = listAddons(store);
      const changed = await autoDisableIfBotVerification(
        {
          store,
          listInstalledPlugins: () => [],
          setPluginEnabled: async () => {},
          setProviderEnabled: async () => {},
        },
        { pluginId: addon!.id, provider: addon!.name, origin: 'addon' },
        new Error('cf_chl_opt'),
      );
      assert.equal(changed, true);
      assert.equal(listAddons(store)[0]!.enabled, false);
    });
  });
});
