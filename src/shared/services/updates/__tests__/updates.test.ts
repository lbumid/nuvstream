import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

import { compareVersions } from '../../plugins/update-rules.ts';
import { type GithubRelease, plainNotes, releasesUrl, selectUpdate } from '../releases.ts';
import { CHECK_INTERVAL_MS, getUpdateSettings, isCheckDue, saveUpdateSettings } from '../settings.ts';

const { nextVersion, versionCode } = createRequire(import.meta.url)('../../../../../scripts/version.cjs') as {
  nextVersion(base: string, tags: string[], channel: 'stable' | 'beta'): string;
  versionCode(version: string): number;
};

const release = (version: string, changes: Partial<GithubRelease> = {}): GithubRelease => ({
  tag_name: `v${version}`,
  draft: false,
  prerelease: version.includes('-'),
  body: '',
  assets: ['arm64-v8a', 'armeabi-v7a'].map((abi) => ({
    name: `nuvstream-${version}-${abi}.apk`,
    size: 10,
    browser_download_url: `https://github.com/lbumid/nuvstream/releases/download/v${version}/nuvstream-${version}-${abi}.apk`,
  })),
  ...changes,
});

const memoryStore = () => {
  const values = new Map<string, string>();
  return {
    getSetting: (key: string) => values.get(key) ?? null,
    setSetting: (key: string, value: string) => void values.set(key, value),
  };
};

describe('release versions', () => {
  it('numbers betas and raises the patch after a stable release', () => {
    assert.equal(nextVersion('0.1.0', [], 'beta'), '0.1.0-beta.1');
    assert.equal(nextVersion('0.1.0', ['v0.1.0-beta.9', 'v0.1.0-beta.10'], 'beta'), '0.1.0-beta.11');
    assert.equal(nextVersion('0.1.0', ['v0.1.0-beta.1'], 'stable'), '0.1.0');
    assert.equal(nextVersion('0.1.0', ['v0.1.0'], 'beta'), '0.1.1-beta.1');
    assert.equal(nextVersion('0.1.0', ['v0.1.0', 'v0.1.1-beta.2', 'v0.1.1'], 'stable'), '0.1.2');
    assert.equal(nextVersion('0.2.0', ['v0.1.9', 'other'], 'beta'), '0.2.0-beta.1');
    assert.throws(() => nextVersion('0.1.0-beta.1', [], 'beta'));
  });

  it('gives Android numbers in the same order as the versions', () => {
    const versions = ['0.0.1', '0.1.0-beta.1', '0.1.0-beta.10', '0.1.0', '0.1.1-beta.1', '0.2.0', '1.0.0-beta.1', '1.0.0'];
    for (let i = 1; i < versions.length; i++) {
      assert.ok(versionCode(versions[i]!) > versionCode(versions[i - 1]!));
      assert.ok(compareVersions(versions[i]!, versions[i - 1]!) > 0);
    }
    assert.throws(() => versionCode('0.1.0-beta.99'));
  });
});

describe('app updates', () => {
  const abis = ['arm64-v8a', 'armeabi-v7a'];
  const pick = (releases: GithubRelease[], channel: 'stable' | 'beta', currentVersion: string, on = abis) =>
    selectUpdate(releases, { channel, currentVersion, abis: on });

  it('offers betas only on the beta channel', () => {
    const releases = [release('0.2.0-beta.2'), release('0.2.0-beta.10'), release('0.1.0')];
    assert.equal(pick(releases, 'stable', '0.0.9')?.version, '0.1.0');
    assert.equal(pick(releases, 'beta', '0.1.0')?.version, '0.2.0-beta.10');
    assert.equal(pick(releases, 'stable', '0.1.0'), null);
    assert.match(releasesUrl('stable'), /\/latest$/);
  });

  it('moves beta users to the finished version and never downgrades', () => {
    assert.equal(pick([release('0.2.0'), release('0.2.0-beta.3')], 'beta', '0.2.0-beta.3')?.version, '0.2.0');
    assert.equal(pick([release('0.1.0')], 'stable', '0.2.0-beta.1'), null);
  });

  it('picks the APK for the phone and skips releases it cannot use', () => {
    assert.equal(pick([release('0.2.0')], 'stable', '0.1.0')?.apkName, 'nuvstream-0.2.0-arm64-v8a.apk');
    assert.equal(pick([release('0.2.0')], 'stable', '0.1.0', ['armeabi-v7a'])?.apkName, 'nuvstream-0.2.0-armeabi-v7a.apk');
    assert.equal(pick([release('0.2.0')], 'stable', '0.1.0', ['x86_64']), null);
    assert.equal(pick([release('0.3.0', { assets: [] }), release('0.2.0')], 'beta', '0.1.0')?.version, '0.2.0');
    assert.equal(pick([release('0.3.0', { draft: true }), release('0.2.0', { tag_name: 'nightly' })], 'beta', '0.1.0'), null);
    const elsewhere = [{ name: 'a-arm64-v8a.apk', size: 1, browser_download_url: 'https://example.com/a-arm64-v8a.apk' }];
    assert.equal(pick([release('0.2.0', { assets: elsewhere })], 'stable', '0.1.0'), null);
  });

  it('turns release notes into plain text', () => {
    const body =
      "<!-- generated -->\n## What's Changed\n* Add **updates** by @someone in https://github.com/a/b/pull/1\n\n\n**Full Changelog**: https://x";
    assert.equal(plainNotes(body), "What's Changed\n• Add updates");
  });

  it('starts on the channel of the installed version and remembers choices', () => {
    const store = memoryStore();
    assert.equal(getUpdateSettings(store, '0.1.0').channel, 'stable');
    assert.equal(getUpdateSettings(store, '0.1.0-beta.1').channel, 'beta');
    const found = pick([release('0.2.0')], 'stable', '0.1.0')!;
    saveUpdateSettings(store, '0.1.0', { channel: 'beta', found });
    assert.equal(getUpdateSettings(store, '0.1.0').found?.version, '0.2.0');
    assert.equal(getUpdateSettings(store, '0.1.0').channel, 'beta');
    assert.equal(getUpdateSettings(store, '0.2.0').found, null);
  });

  it('checks at most every six hours', () => {
    const settings = { ...getUpdateSettings(memoryStore(), '0.1.0'), lastCheckedAt: 1_000_000_000 };
    assert.equal(isCheckDue(settings, 1_000_000_000 + CHECK_INTERVAL_MS - 1), false);
    assert.equal(isCheckDue(settings, 1_000_000_000 + CHECK_INTERVAL_MS), true);
    assert.equal(isCheckDue(settings, 1), true);
    assert.equal(isCheckDue({ ...settings, lastCheckedAt: 0, autoCheck: false }, 1_000_000_000), false);
  });
});
