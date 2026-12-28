import engine from '@engine';

import { ARCHIVE_SEARCH_URL, CS3_QUERY, CS3_SHA256, CS3_URL, TEST_SERVER } from '@/shared/constants/phase0';

import { STANDALONE_PLUGIN } from './standalone-plugin';

const hasTestServer = () =>
  fetch(`${TEST_SERVER}/ping`)
    .then((response) => response.ok)
    .catch(() => false);

/** Phase 0 checks. scripts/phase0-android.mjs serves fixtures and reads the results from logcat. */
export const checks: Record<string, () => Promise<unknown>> = {
  reactNativeFetch: async () => {
    if (await hasTestServer()) return (await fetch(`${TEST_SERVER}/ping`)).text();
    return `HTTP ${(await fetch(ARCHIVE_SEARCH_URL)).status}`;
  },
  nuvio: async () => {
    const code = (await hasTestServer())
      ? await (await fetch(`${TEST_SERVER}/nuvio-good.js`)).text()
      : STANDALONE_PLUGIN;
    return engine.getNuvioStreams(code, '1396', 'tv', 1, 2, '{}', { scraperId: '', tmdbApiKey: '' });
  },
  cloudstream: () => engine.probeCloudstream(CS3_URL, CS3_SHA256, CS3_QUERY),
};
