import { Host, Text as UIText } from '@expo/ui';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';

import engine from './modules/engine';

// Phase 0 checks. scripts/phase0-android.mjs serves the fixtures and reads the results from logcat.
const BASE = 'http://127.0.0.1:8787';
const CS3_URL =
  'https://raw.githubusercontent.com/recloudstream/extensions/fcb6101ce646951f5055a6aff67ee2e9f3e1fd54/InternetArchiveProvider.cs3';
const CS3_SHA256 = '54f3de560bebeff2e4a10d1163f6146313c59061d21c3a230125611f01b531eb';

// On a phone without the PC test server, the first two checks use public archive.org data instead.
const hasTestServer = () =>
  fetch(`${BASE}/ping`)
    .then((response) => response.ok)
    .catch(() => false);

const SEARCH_URL =
  'https://archive.org/advancedsearch.php?q=title%3A%28%22Night+of+the+Living+Dead%22%29+AND+format%3AMPEG4&fl%5B%5D=identifier&rows=3&output=json';

const STANDALONE_PLUGIN = `
async function getStreams() {
  const response = await fetch("${SEARCH_URL}");
  const data = await response.json();
  return data.response.docs.map((doc) => ({ name: "Archive", url: "https://archive.org/details/" + doc.identifier }));
}
module.exports = { getStreams };
`;

const checks: Record<string, () => Promise<unknown>> = {
  reactNativeFetch: async () => {
    if (await hasTestServer()) return (await fetch(`${BASE}/ping`)).text();
    return `HTTP ${(await fetch(SEARCH_URL)).status}`;
  },
  nuvio: async () => {
    const code = (await hasTestServer())
      ? await (await fetch(`${BASE}/nuvio-good.js`)).text()
      : STANDALONE_PLUGIN;
    return engine.getNuvioStreams(code, '1396', 'tv', 1, 2);
  },
  cloudstream: () =>
    engine.probeCloudstream(CS3_URL, CS3_SHA256, 'title:("Night of the Living Dead") AND format:MPEG4'),
};

export default function App() {
  const [results, setResults] = useState<Record<string, string>>({});

  useEffect(() => {
    for (const [name, run] of Object.entries(checks)) {
      run()
        .then((value) => ({ name, ok: true, value }))
        .catch((error: unknown) => ({ name, ok: false, value: String(error) }))
        .then((result) => {
          console.log(`NUVPROBE ${JSON.stringify(result)}`);
          setResults((current) => ({
            ...current,
            [name]: `${result.ok ? 'PASS' : 'FAIL'} ${JSON.stringify(result.value)}`,
          }));
        });
    }
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Host matchContents>
        <UIText>Nuvstream Phase 0 (Expo UI)</UIText>
      </Host>
      {Object.keys(checks).map((name) => (
        <Text key={name}>
          {name}: {results[name] ?? 'running'}
        </Text>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16, padding: 24, paddingTop: 64 },
});
