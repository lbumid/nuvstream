import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

import { compareVersions } from '../../plugins/update-rules.ts';
import { formatUpdateSize, getUpdateBannerModel } from '../banner.ts';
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

describe('update banner', () => {
  const sampleUpdate = {
    version: '0.2.0',
    notes: '• Faster startup',
    apkUrl: 'https://github.com/lbumid/nuvstream/releases/download/v0.2.0/nuvstream-0.2.0-arm64-v8a.apk',
    apkName: 'nuvstream-0.2.0-arm64-v8a.apk',
    apkSize: 42 * 1024 * 1024,
  };

  const base = {
    canUpdate: true,
    inPlayer: false,
    update: sampleUpdate,
    dismissed: null,
    downloading: false,
    progress: null,
    downloadedVersion: null,
    error: null,
  };

  it('formats sizes compactly', () => {
    assert.equal(formatUpdateSize(0), '0 B');
    assert.equal(formatUpdateSize(512), '512 B');
    assert.equal(formatUpdateSize(2.5 * 1024 * 1024), '2.5 MB');
    assert.equal(formatUpdateSize(42 * 1024 * 1024), '42 MB');
  });

  it('hides when unsupported, in player, missing, or dismissed while idle', () => {
    assert.equal(getUpdateBannerModel({ ...base, canUpdate: false }), null);
    assert.equal(getUpdateBannerModel({ ...base, inPlayer: true }), null);
    assert.equal(getUpdateBannerModel({ ...base, update: null }), null);
    assert.equal(getUpdateBannerModel({ ...base, dismissed: '0.2.0' }), null);
  });

  it('shows update available state and disables info when notes are empty', () => {
    const model = getUpdateBannerModel(base);
    assert.deepEqual(model, {
      title: '0.2.0 • 42 MB',
      subtitle: 'Update available',
      progress: 0,
      actionLabel: 'Update',
      showAction: true,
      showClose: true,
      hasNotes: true,
      isError: false,
      isDownloading: false,
      isReady: false,
    });
    assert.equal(getUpdateBannerModel({ ...base, update: { ...sampleUpdate, notes: '   ' } })?.hasNotes, false);
  });

  it('shows preparing and downloading progress with actions hidden', () => {
    const preparing = getUpdateBannerModel({ ...base, dismissed: '0.2.0', downloading: true, progress: null });
    assert.equal(preparing?.subtitle, 'Preparing download…');
    assert.equal(preparing?.progress, 0);
    assert.equal(preparing?.showAction, false);
    assert.equal(preparing?.showClose, false);

    const active = getUpdateBannerModel({ ...base, downloading: true, progress: 0.427 });
    assert.equal(active?.subtitle, 'Downloading 42%');
    assert.equal(active?.progress, 0.427);
    assert.equal(active?.showAction, false);
    assert.equal(active?.showClose, false);
    assert.equal(active?.hasNotes, true);
  });

  it('shows ready-to-install and retry states', () => {
    const ready = getUpdateBannerModel({ ...base, downloadedVersion: '0.2.0' });
    assert.equal(ready?.subtitle, 'A new version is ready to install.');
    assert.equal(ready?.actionLabel, 'Install');
    assert.equal(ready?.showAction, true);
    assert.equal(ready?.showClose, true);
    assert.equal(ready?.progress, 0);

    const failed = getUpdateBannerModel({ ...base, dismissed: '0.2.0', error: 'Network error' });
    assert.equal(failed?.subtitle, 'Network error');
    assert.equal(failed?.actionLabel, 'Retry');
    assert.equal(failed?.isError, true);
  });
});
