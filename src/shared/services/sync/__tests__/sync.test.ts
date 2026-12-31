import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildScrobbleMediaPayload,
  clampProgress,
  extractMediaIds,
  isResumableProgress,
  resumeKeyFromRemotePlayback,
} from '../media-ids.ts';
import {
  PlaybackScrobbler,
  signOutAndRevoke,
  syncRemotePlaybackProgress,
  withFreshToken,
} from '../scrobbler.ts';
import {
  type SettingStore,
  getLastSyncInfo,
  getServiceSettings,
  getSyncedProgress,
  isAuthExpiring,
  isAutoSyncDue,
  resolveServiceCredentials,
  saveServiceAuth,
  saveServiceClient,
  saveSyncedProgress,
  setServiceEnabled,
} from '../settings.ts';
import {
  fetchSimklPlayback,
  fetchSimklProfile,
  pollSimklDeviceToken,
  refreshSimklToken,
  requestSimklDeviceCode,
  scrobbleSimkl,
} from '../simkl-client.ts';
import {
  SyncApiError,
  fetchTraktPlayback,
  fetchTraktProfile,
  pollTraktDeviceToken,
  refreshTraktToken,
  requestTraktDeviceCode,
  scrobbleTrakt,
} from '../trakt-client.ts';
import type { HttpRequest, HttpResponse, HttpTransport, MediaIds, ServiceCredentials } from '../types.ts';

function memoryStore(): SettingStore {
  const map = new Map<string, string>();
  return {
    getSetting: (key) => map.get(key) ?? null,
    setSetting: (key, value) => void map.set(key, value),
  };
}

function mockTransport(
  handler: (req: HttpRequest) => HttpResponse | Promise<HttpResponse>,
): { transport: HttpTransport; requests: HttpRequest[] } {
  const requests: HttpRequest[] = [];
  const transport: HttpTransport = async (req) => {
    requests.push(req);
    return handler(req);
  };
  return { transport, requests };
}

const traktCreds: ServiceCredentials = { clientId: 'trakt-id', clientSecret: null, fromEnv: false };
const traktLegacyCreds: ServiceCredentials = {
  clientId: 'trakt-id',
  clientSecret: 'trakt-secret',
  fromEnv: false,
};
const simklCreds: ServiceCredentials = { clientId: 'simkl-id', clientSecret: null, fromEnv: false };

const movieMedia: MediaIds = {
  kind: 'movie',
  title: 'Inception',
  year: 2010,
  imdbId: 'tt1375666',
  tmdbId: 27205,
};

const episodeMedia: MediaIds = {
  kind: 'episode',
  title: 'Breaking Bad',
  year: 2008,
  imdbId: 'tt0903747',
  tmdbId: 1396,
  season: 1,
  episode: 2,
};

describe('mediaIds helpers', () => {
  it('extracts movie and episode identifiers and ignores items without IDs', () => {
    assert.deepEqual(
      extractMediaIds({
        title: 'Inception',
        year: 2010,
        imdbId: 'tt1375666',
        ref: { kind: 'tmdb', id: 27205, type: 'movie' },
      }),
      movieMedia,
    );

    assert.deepEqual(
      extractMediaIds({
        title: 'Breaking Bad',
        year: 2008,
        imdbId: 'tt0903747',
        ref: { kind: 'tmdb', id: '1396', type: 'tv', season: 1, episode: 2 },
      }),
      episodeMedia,
    );

    // IMDb ID passed as ref.id works too.
    assert.equal(
      extractMediaIds({
        title: 'Movie',
        ref: { kind: 'tmdb', id: 'tt1234567', type: 'movie' },
      })?.imdbId,
      'tt1234567',
    );

    // Missing season/episode on TV returns null.
    assert.equal(
      extractMediaIds({
        title: 'Show',
        ref: { kind: 'tmdb', id: 1396, type: 'tv' },
      }),
      null,
    );

    // CloudStream without IMDb ID returns null.
    assert.equal(
      extractMediaIds({
        title: 'Local',
        ref: { kind: 'cloudstream', pluginId: 'p', provider: 'prov', data: '/x' },
      }),
      null,
    );
  });

  it('maps remote playback items to Nuvstream resume keys and clamps progress', () => {
    assert.equal(
      resumeKeyFromRemotePlayback({
        service: 'trakt',
        id: 1,
        kind: 'movie',
        progress: 42,
        pausedAt: null,
        tmdbId: 603,
        imdbId: null,
        season: null,
        episode: null,
        title: 'The Matrix',
      }),
      'tmdb:movie:603',
    );
    assert.equal(
      resumeKeyFromRemotePlayback({
        service: 'simkl',
        id: 2,
        kind: 'episode',
        progress: 50,
        pausedAt: null,
        tmdbId: 1396,
        imdbId: null,
        season: 2,
        episode: 4,
        title: 'Breaking Bad',
      }),
      'tmdb:tv:1396:s2e4',
    );
    assert.equal(
      resumeKeyFromRemotePlayback({
        service: 'trakt',
        id: 3,
        kind: 'movie',
        progress: 40,
        pausedAt: null,
        tmdbId: null,
        imdbId: 'tt0133093',
        season: null,
        episode: null,
        title: null,
      }),
      null,
    );

    assert.equal(clampProgress(30, 120), 25);
    assert.equal(clampProgress(200, 120), 100);
    assert.equal(clampProgress(-5, 120), 0);
    assert.equal(clampProgress(10, 0), 0);
    assert.equal(isResumableProgress(0.5), false);
    assert.equal(isResumableProgress(45), true);
    assert.equal(isResumableProgress(96), false);

    assert.deepEqual(buildScrobbleMediaPayload(episodeMedia, 33.337), {
      progress: 33.34,
      show: { ids: { imdb: 'tt0903747', tmdb: 1396 }, title: 'Breaking Bad', year: 2008 },
      episode: { season: 1, number: 2 },
    });
  });
});

describe('sync settings', () => {
  it('persists credentials, tokens, enabled flag, and picks newest synced progress', () => {
    const store = memoryStore();
    assert.equal(resolveServiceCredentials(store, 'trakt'), null);

    saveServiceClient(store, 'trakt', '  my-id  ', '  my-secret  ');
    assert.deepEqual(resolveServiceCredentials(store, 'trakt'), {
      clientId: 'my-id',
      clientSecret: 'my-secret',
      fromEnv: false,
    });

    assert.equal(getServiceSettings(store, 'trakt').enabled, true);
    setServiceEnabled(store, 'trakt', false);
    assert.equal(getServiceSettings(store, 'trakt').enabled, false);

    const now = 1_700_000_000_000;
    saveServiceAuth(store, 'trakt', {
      accessToken: 'a1',
      refreshToken: 'r1',
      expiresAt: now + 60_000,
      scope: 'public',
      username: 'alice',
    });
    assert.equal(isAuthExpiring(getServiceSettings(store, 'trakt').auth!, now), true);
    assert.equal(isAutoSyncDue(store, now), true);

    saveSyncedProgress(store, 'tmdb:movie:603', {
      service: 'trakt',
      progress: 40,
      pausedAt: '2026-12-28T10:00:00Z',
      updatedAt: now,
    });
    // Older timestamp does not overwrite newer progress.
    saveSyncedProgress(store, 'tmdb:movie:603', {
      service: 'simkl',
      progress: 20,
      pausedAt: '2026-12-28T09:00:00Z',
      updatedAt: now,
    });
    assert.equal(getSyncedProgress(store, 'tmdb:movie:603')?.service, 'trakt');
    assert.equal(getSyncedProgress(store, 'tmdb:movie:603')?.progress, 40);

    // Newer timestamp replaces it.
    saveSyncedProgress(store, 'tmdb:movie:603', {
      service: 'simkl',
      progress: 65,
      pausedAt: '2026-12-28T11:00:00Z',
      updatedAt: now,
    });
    assert.equal(getSyncedProgress(store, 'tmdb:movie:603')?.service, 'simkl');
    assert.equal(getSyncedProgress(store, 'tmdb:movie:603')?.progress, 65);
  });
});

describe('Trakt client', () => {
  it('runs device auth flow against auth.trakt.tv and handles polling statuses', async () => {
    const { transport, requests } = mockTransport(async (req) => {
      if (req.url.endsWith('/oauth/device/code')) {
        return {
          status: 200,
          bodyText: JSON.stringify({
            device_code: 'dev123',
            user_code: 'ABCD-1234',
            verification_url: 'https://auth.trakt.tv/activate',
            expires_in: 600,
            interval: 5,
          }),
        };
      }
      if (req.url.endsWith('/oauth/device/token')) {
        const body = JSON.parse(req.body ?? '{}') as { code?: string };
        if (body.code === 'pending') return { status: 400, bodyText: '' };
        if (body.code === 'slow') return { status: 429, bodyText: '' };
        if (body.code === 'expired') return { status: 410, bodyText: '' };
        if (body.code === 'denied') return { status: 418, bodyText: '' };
        return {
          status: 200,
          bodyText: JSON.stringify({
            access_token: 'tok-1',
            refresh_token: 'ref-1',
            expires_in: 604800,
            scope: 'public',
          }),
        };
      }
      return { status: 404, bodyText: '' };
    });

    const challenge = await requestTraktDeviceCode(transport, traktCreds);
    assert.equal(requests[0]?.url, 'https://auth.trakt.tv/oauth/device/code');
    assert.equal(challenge.userCode, 'ABCD-1234');
    assert.equal(challenge.verificationUrl, 'https://auth.trakt.tv/activate');

    assert.equal((await pollTraktDeviceToken(transport, traktCreds, { ...challenge, deviceCode: 'pending' })).status, 'pending');
    const slow = await pollTraktDeviceToken(transport, traktCreds, { ...challenge, deviceCode: 'slow' });
    assert.equal(slow.status, 'slow_down');
    assert.equal((await pollTraktDeviceToken(transport, traktCreds, { ...challenge, deviceCode: 'expired' })).status, 'expired');
    assert.equal((await pollTraktDeviceToken(transport, traktCreds, { ...challenge, deviceCode: 'denied' })).status, 'denied');

    const ok = await pollTraktDeviceToken(transport, traktLegacyCreds, challenge);
    assert.equal(ok.status, 'approved');
    if (ok.status === 'approved') {
      assert.equal(ok.auth.accessToken, 'tok-1');
      assert.equal(ok.auth.refreshToken, 'ref-1');
    }
    const lastBody = JSON.parse(requests.at(-1)?.body ?? '{}') as Record<string, string>;
    assert.equal(lastBody.client_secret, 'trakt-secret');
  });

  it('refreshes tokens, fetches profile/playback, and scrobbles to api.trakt.tv', async () => {
    const { transport, requests } = mockTransport(async (req) => {
      if (req.url === 'https://auth.trakt.tv/oauth/token') {
        return {
          status: 200,
          bodyText: JSON.stringify({ access_token: 'tok-2', refresh_token: 'ref-2', expires_in: 604800 }),
        };
      }
      if (req.url === 'https://api.trakt.tv/users/me') {
        return { status: 200, bodyText: JSON.stringify({ username: 'alice' }) };
      }
      if (req.url === 'https://api.trakt.tv/scrobble/start') {
        return { status: 201, bodyText: '{}' };
      }
      if (req.url === 'https://api.trakt.tv/scrobble/stop') {
        return { status: 409, bodyText: '{}' };
      }
      if (req.url === 'https://api.trakt.tv/sync/playback') {
        return {
          status: 200,
          bodyText: JSON.stringify([
            { id: 10, progress: 42.5, paused_at: '2026-12-28T10:00:00Z', type: 'movie', movie: { title: 'Inception', ids: { tmdb: 27205, imdb: 'tt1375666' } } },
          ]),
        };
      }
      return { status: 500, bodyText: '' };
    });

    const refreshed = await refreshTraktToken(transport, traktCreds, {
      accessToken: 'tok-1',
      refreshToken: 'ref-1',
      expiresAt: 1,
      scope: 'public',
      username: 'alice',
    });
    assert.equal(refreshed.accessToken, 'tok-2');
    assert.equal(refreshed.refreshToken, 'ref-2');
    assert.equal(refreshed.username, 'alice');

    assert.equal(await fetchTraktProfile(transport, traktCreds, 'tok-2'), 'alice');
    await scrobbleTrakt(transport, traktCreds, 'tok-2', 'start', movieMedia, 10, '0.1.0');
    await scrobbleTrakt(transport, traktCreds, 'tok-2', 'stop', movieMedia, 90, '0.1.0');
    const scrobbleReq = requests.find((r) => r.url.endsWith('/scrobble/start'))!;
    assert.equal(scrobbleReq.headers['trakt-api-version'], '2');
    assert.equal(scrobbleReq.headers['trakt-api-key'], 'trakt-id');
    assert.equal(scrobbleReq.headers.Authorization, 'Bearer tok-2');

    const playback = await fetchTraktPlayback(transport, traktCreds, 'tok-2');
    assert.equal(playback.length, 1);
    assert.equal(playback[0]?.tmdbId, 27205);
    assert.equal(playback[0]?.progress, 42.5);
  });
});

describe('Simkl AUTH V2 client', () => {
  it('uses form-encoded /oauth2/device and /oauth2/token with media:read media:write scope', async () => {
    const { transport, requests } = mockTransport(async (req) => {
      if (req.url === 'https://api.simkl.com/oauth2/device') {
        return {
          status: 200,
          bodyText: JSON.stringify({
            device_code: 'sd1',
            user_code: 'SIMK-99',
            verification_uri: 'https://simkl.com/pin',
            expires_in: 900,
            interval: 5,
          }),
        };
      }
      if (req.url === 'https://api.simkl.com/oauth2/token') {
        if (req.body?.includes('device_code=pending')) {
          return { status: 400, bodyText: JSON.stringify({ error: 'authorization_pending' }) };
        }
        if (req.body?.includes('device_code=slow')) {
          return { status: 400, bodyText: JSON.stringify({ error: 'slow_down' }) };
        }
        if (req.body?.includes('device_code=bad')) {
          return { status: 401, bodyText: JSON.stringify({ error: 'invalid_client' }) };
        }
        return {
          status: 200,
          bodyText: JSON.stringify({ access_token: 'st-1', refresh_token: 'sr-1', expires_in: 604800, scope: 'media:read media:write' }),
        };
      }
      return { status: 404, bodyText: '' };
    });

    const challenge = await requestSimklDeviceCode(transport, simklCreds, '0.1.0');
    assert.equal(requests[0]?.headers['Content-Type'], 'application/x-www-form-urlencoded');
    assert.equal(requests[0]?.headers['User-Agent'], 'nuvstream/0.1.0');
    assert.match(requests[0]?.body ?? '', /scope=media%3Aread\+media%3Awrite/);

    assert.equal((await pollSimklDeviceToken(transport, simklCreds, { ...challenge, deviceCode: 'pending' }, '0.1.0')).status, 'pending');
    assert.equal((await pollSimklDeviceToken(transport, simklCreds, { ...challenge, deviceCode: 'slow' }, '0.1.0')).status, 'slow_down');
    assert.equal((await pollSimklDeviceToken(transport, simklCreds, { ...challenge, deviceCode: 'bad' }, '0.1.0')).status, 'error');

    const approved = await pollSimklDeviceToken(transport, simklCreds, challenge, '0.1.0');
    assert.equal(approved.status, 'approved');
  });

  it('sends required query params and User-Agent on API requests', async () => {
    const { transport, requests } = mockTransport(async (req) => {
      if (req.url.includes('/oauth2/token')) {
        return { status: 200, bodyText: JSON.stringify({ access_token: 'st-2', refresh_token: 'sr-2', expires_in: 604800 }) };
      }
      if (req.url.includes('/users/settings')) {
        return { status: 200, bodyText: JSON.stringify({ user: { name: 'bob' } }) };
      }
      if (req.url.includes('/scrobble/start')) {
        return { status: 200, bodyText: '{"action":"start"}' };
      }
      if (req.url.includes('/sync/playback')) {
        return {
          status: 200,
          bodyText: JSON.stringify([
            { id: 7, progress: 55, paused_at: '2026-12-28T11:00:00Z', type: 'episode', anime: { title: 'Frieren', ids: { tmdb: '209867' } }, episode: { season: 1, number: 5 } },
          ]),
        };
      }
      return { status: 500, bodyText: '' };
    });

    const refreshed = await refreshSimklToken(transport, simklCreds, {
      accessToken: 'st-1',
      refreshToken: 'sr-1',
      expiresAt: 1,
      scope: 'media:read media:write',
      username: 'bob',
    }, '0.1.0');
    assert.equal(refreshed.accessToken, 'st-2');

    assert.equal(await fetchSimklProfile(transport, simklCreds, 'st-2', '0.1.0'), 'bob');
    await scrobbleSimkl(transport, simklCreds, 'st-2', 'start', episodeMedia, 15, '0.1.0');
    const scrobbleReq = requests.find((r) => r.url.includes('/scrobble/start'))!;
    assert.match(scrobbleReq.url, /client_id=simkl-id/);
    assert.match(scrobbleReq.url, /app-name=nuvstream/);
    assert.match(scrobbleReq.url, /app-version=0\.1\.0/);
    assert.equal(scrobbleReq.headers['User-Agent'], 'nuvstream/0.1.0');

    const playback = await fetchSimklPlayback(transport, simklCreds, 'st-2', '0.1.0');
    assert.equal(playback[0]?.tmdbId, 209867);
    assert.equal(playback[0]?.season, 1);
    assert.equal(playback[0]?.episode, 5);
  });
});

describe('PlaybackScrobbler & syncRemotePlaybackProgress', () => {
  it('deduplicates repeated actions, auto-refreshes on 401, and resets failures on cancel', async () => {
    const store = memoryStore();
    saveServiceClient(store, 'trakt', 'trakt-id', '');
    saveServiceAuth(store, 'trakt', {
      accessToken: 'expired-tok',
      refreshToken: 'ref-1',
      expiresAt: Date.now() + 3_600_000,
      scope: 'public',
      username: 'alice',
    });

    let failAll = false;
    const actions: string[] = [];
    const { transport } = mockTransport(async (req) => {
      if (req.url === 'https://auth.trakt.tv/oauth/token') {
        return {
          status: 200,
          bodyText: JSON.stringify({ access_token: 'fresh-tok', refresh_token: 'ref-2', expires_in: 604800 }),
        };
      }
      if (req.url.includes('/scrobble/')) {
        if (failAll) return { status: 500, bodyText: '' };
        if (req.headers.Authorization === 'Bearer expired-tok') {
          return { status: 401, bodyText: '' };
        }
        const action = req.url.split('/').pop()!;
        const body = JSON.parse(req.body ?? '{}') as { progress: number };
        actions.push(`${action}:${body.progress}`);
        return { status: 201, bodyText: '{}' };
      }
      return { status: 404, bodyText: '' };
    });

    const scrobbler = new PlaybackScrobbler({
      getStore: async () => store,
      transport,
      appVersion: '0.1.0',
    });

    await scrobbler.start(movieMedia, 0, 100);
    await scrobbler.start(movieMedia, 5, 100); // Duplicate start skipped.
    await scrobbler.pause(movieMedia, 40, 100);
    await scrobbler.pause(movieMedia, 40, 100); // Duplicate pause skipped.
    await scrobbler.stop(movieMedia, 90, 100, true); // Natural end reports 100%.
    await scrobbler.pause(movieMedia, 90, 100); // Pause after stop skipped.

    assert.deepEqual(actions, ['start:0', 'pause:40', 'stop:100']);
    assert.equal(getServiceSettings(store, 'trakt').auth?.accessToken, 'fresh-tok');
    assert.equal(getServiceSettings(store, 'trakt').auth?.refreshToken, 'ref-2');

    // Trigger 3 consecutive failures, then verify cancel() resets the counter.
    failAll = true;
    await scrobbler.start(episodeMedia, 0, 100);
    await scrobbler.pause(episodeMedia, 10, 100);
    await scrobbler.stop(episodeMedia, 20, 100);
    scrobbler.cancel();

    failAll = false;
    await scrobbler.start(episodeMedia, 20, 100);
    assert.equal(actions.at(-1), 'start:20');
  });

  it('syncs remote paused playbacks from connected services and records last sync metadata', async () => {
    const store = memoryStore();
    saveServiceClient(store, 'trakt', 'trakt-id', '');
    saveServiceAuth(store, 'trakt', {
      accessToken: 'tok',
      refreshToken: 'ref',
      expiresAt: Date.now() + 3_600_000,
      scope: 'public',
      username: 'alice',
    });

    const { transport } = mockTransport(async () => ({
      status: 200,
      bodyText: JSON.stringify([
        { id: 1, progress: 38, paused_at: '2026-12-28T10:00:00Z', type: 'movie', movie: { title: 'Matrix', ids: { tmdb: 603 } } },
        { id: 2, progress: 99, paused_at: '2026-12-28T10:00:00Z', type: 'movie', movie: { title: 'Done', ids: { tmdb: 999 } } },
      ]),
    }));

    const result = await syncRemotePlaybackProgress(store, transport, '0.1.0', 1_700_000_000_000);
    assert.equal(result.syncedCount, 1);
    assert.deepEqual(result.errors, []);
    assert.equal(getSyncedProgress(store, 'tmdb:movie:603')?.progress, 38);
    assert.equal(getSyncedProgress(store, 'tmdb:movie:999'), null);
    assert.equal(getLastSyncInfo(store).lastSyncCount, 1);
  });
});

describe('token refresh', () => {
  const rejected: HttpResponse = { status: 400, bodyText: JSON.stringify({ error: 'invalid_grant' }) };
  const tokens: HttpResponse = {
    status: 200,
    bodyText: JSON.stringify({ access_token: 'tok-2', refresh_token: 'ref-2', expires_in: 604800 }),
  };
  const oldAuth = {
    accessToken: 'tok-1',
    refreshToken: 'ref-1',
    expiresAt: Date.now() + 3_600_000,
    scope: null,
    username: 'alice',
  };
  const newerAuth = { ...oldAuth, accessToken: 'tok-9', refreshToken: 'ref-9' };
  const expiringAuth = { ...oldAuth, expiresAt: 1 };

  function signedIn(service: 'trakt' | 'simkl', auth = oldAuth): SettingStore {
    const store = memoryStore();
    saveServiceClient(store, service, `${service}-id`, '');
    saveServiceAuth(store, service, auth);
    return store;
  }

  function gate(): { wait: Promise<void>; open: () => void } {
    let open = () => {};
    const wait = new Promise<void>((resolve) => {
      open = resolve;
    });
    return { wait, open };
  }

  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  it('shares one refresh between concurrent callers', async () => {
    for (const service of ['trakt', 'simkl'] as const) {
      const store = signedIn(service, expiringAuth);
      let calls = 0;
      const { transport, requests } = mockTransport(async () => {
        calls += 1;
        if (calls === 1) return tokens;
        await tick();
        return rejected;
      });
      const run = () => withFreshToken(store, transport, service, '0.1.0', async (_c, token) => token);

      assert.deepEqual(await Promise.all([run(), run()]), ['tok-2', 'tok-2'], service);
      assert.equal(requests.length, 1, service);
      assert.equal(getServiceSettings(store, service).auth?.accessToken, 'tok-2', service);
      assert.equal(getServiceSettings(store, service).auth?.refreshToken, 'ref-2', service);
    }
  });

  it('uses the stored token when a late 401 arrives after another refresh', async () => {
    const store = signedIn('trakt');
    const held = gate();
    const { transport, requests } = mockTransport(async () => rejected);
    const used: string[] = [];
    const call = withFreshToken(store, transport, 'trakt', '0.1.0', async (_c, token) => {
      used.push(token);
      if (token === 'tok-1') {
        await held.wait;
        throw new SyncApiError('unauthorized', 401);
      }
      return token;
    });
    saveServiceAuth(store, 'trakt', newerAuth);
    held.open();

    assert.equal(await call, 'tok-9');
    assert.equal(requests.length, 0);
    assert.deepEqual(used, ['tok-1', 'tok-9']);
  });

  it('clears auth when the current refresh token is rejected', async () => {
    const store = signedIn('trakt', expiringAuth);
    const { transport } = mockTransport(async () => rejected);
    await assert.rejects(withFreshToken(store, transport, 'trakt', '0.1.0', async () => true));
    assert.equal(getServiceSettings(store, 'trakt').auth, null);
  });

  it('keeps newer auth when an old refresh is rejected', async () => {
    const store = signedIn('trakt', expiringAuth);
    const { transport } = mockTransport(async () => {
      saveServiceAuth(store, 'trakt', newerAuth);
      return rejected;
    });
    await assert.rejects(withFreshToken(store, transport, 'trakt', '0.1.0', async () => true));
    assert.equal(getServiceSettings(store, 'trakt').auth?.accessToken, 'tok-9');
  });

  it('clears local auth before revoking', async () => {
    for (const service of ['trakt', 'simkl'] as const) {
      const store = signedIn(service);
      const seen: unknown[] = [];
      const { transport, requests } = mockTransport(async () => {
        seen.push(getServiceSettings(store, service).auth);
        return { status: 200, bodyText: '' };
      });

      await signOutAndRevoke(store, transport, service, '0.1.0');
      assert.deepEqual(seen, [null], service);
      assert.match(requests[0]?.url ?? '', /revoke/, service);
      assert.match(requests[0]?.body ?? '', /tok-1/, service);
    }
  });

  it('stays signed out when revoke fails', async () => {
    const store = signedIn('trakt');
    const { transport } = mockTransport(async () => {
      throw new Error('offline');
    });
    await signOutAndRevoke(store, transport, 'trakt', '0.1.0');
    assert.equal(getServiceSettings(store, 'trakt').auth, null);
  });

  it('does not restore auth when a refresh finishes after sign-out', async () => {
    const store = signedIn('trakt', expiringAuth);
    const held = gate();
    const { transport } = mockTransport(async (req) => {
      if (req.url.includes('revoke')) return { status: 200, bodyText: '' };
      await held.wait;
      return tokens;
    });
    let ran = false;
    const call = withFreshToken(store, transport, 'trakt', '0.1.0', async () => {
      ran = true;
      return true;
    });

    await signOutAndRevoke(store, transport, 'trakt', '0.1.0');
    held.open();

    assert.equal(await call, null);
    assert.equal(ran, false);
    assert.equal(getServiceSettings(store, 'trakt').auth, null);
  });
});

describe('Simkl anime playback numbering', () => {
  async function fetchRow(row: Record<string, unknown>) {
    const { transport } = mockTransport(async () => ({
      status: 200,
      bodyText: JSON.stringify([{ id: 1, progress: 40, type: 'episode', ...row }]),
    }));
    const [item] = await fetchSimklPlayback(transport, simklCreds, 'st', '0.1.0');
    assert.ok(item);
    return item;
  }

  const anime = { title: 'Attack on Titan', ids: { tmdb: '1429' } };

  it('maps Simkl anime playback to TVDB numbering', async () => {
    const item = await fetchRow({ anime, episode: { season: 1, number: 1, tvdb_season: 3, tvdb_number: 13 } });
    assert.equal(item.season, 3);
    assert.equal(item.episode, 13);
    assert.equal(resumeKeyFromRemotePlayback(item), 'tmdb:tv:1429:s3e13');
  });

  it('falls back as a pair when TVDB numbering is incomplete', async () => {
    const item = await fetchRow({ anime, episode: { season: 1, number: 5, tvdb_season: 3 } });
    assert.equal(item.season, 1);
    assert.equal(item.episode, 5);
  });

  it('keeps season 0 for anime specials', async () => {
    const item = await fetchRow({ anime, episode: { season: 1, number: 1, tvdb_season: 0, tvdb_number: 2 } });
    assert.equal(item.season, 0);
    assert.equal(item.episode, 2);
  });

  it('ignores TVDB fields on ordinary shows', async () => {
    const item = await fetchRow({ show: anime, episode: { season: 1, number: 5, tvdb_season: 3, tvdb_number: 13 } });
    assert.equal(item.season, 1);
    assert.equal(item.episode, 5);
  });
});

describe('scrobbler stop guard', () => {
  function setup() {
    const store = memoryStore();
    saveServiceClient(store, 'trakt', 'trakt-id', '');
    saveServiceAuth(store, 'trakt', {
      accessToken: 'tok',
      refreshToken: 'ref',
      expiresAt: Date.now() + 3_600_000,
      scope: null,
      username: null,
    });
    const sent: string[] = [];
    const { transport } = mockTransport(async (req) => {
      const body = JSON.parse(req.body ?? '{}') as { progress: number; episode?: { number: number } };
      const episode = body.episode ? `e${body.episode.number}:` : '';
      sent.push(`${episode}${req.url.split('/').pop()}:${body.progress}`);
      return { status: 201, bodyText: '{}' };
    });
    const scrobbler = new PlaybackScrobbler({ getStore: async () => store, transport, appVersion: '0.1.0' });
    return { scrobbler, sent };
  }

  it('does not send stop for media that never started', async () => {
    const { scrobbler, sent } = setup();
    await scrobbler.stop(movieMedia, 0, 0);
    assert.deepEqual(sent, []);
  });

  it('does not stop the next episode with the previous duration', async () => {
    const { scrobbler, sent } = setup();
    await scrobbler.start(episodeMedia, 0, 1400);
    await scrobbler.stop(episodeMedia, 700, 1400);
    await scrobbler.stop({ ...episodeMedia, episode: 3 }, 0, 1400);
    assert.deepEqual(sent, ['e2:start:0', 'e2:stop:50']);
  });

  it('ignores a stop without a duration but still accepts a later valid stop', async () => {
    const { scrobbler, sent } = setup();
    await scrobbler.start(movieMedia, 0, 100);
    await scrobbler.stop(movieMedia, 0, 0);
    await scrobbler.stop(movieMedia, 50, 100);
    assert.deepEqual(sent, ['start:0', 'stop:50']);
  });
});
