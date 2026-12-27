// Runs the Phase 0 checks (T0.2, T0.3) in a release APK on a connected device or emulator.
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const PORT = 8787;
const BASE = `http://127.0.0.1:${PORT}`;
const PACKAGE = 'app.nuvstream';
const root = new URL('../', import.meta.url);
const apk = process.argv[2] ?? new URL('android/app/build/outputs/apk/release/app-release.apk', root).pathname.replace(/^\/(\w:)/, '$1');
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' });

const fixture = readFileSync(new URL('fixtures/plugins/nuvio-good.js', root), 'utf8').replaceAll('__BASE_URL__', BASE);
const files = [{ path: '/a.mp4', quality: '1080p' }, { path: '/b.m3u8', quality: '720p' }];
const seen = [];
const server = createServer((req, res) => {
  seen.push(`${req.url} x-test=${req.headers['x-test'] ?? '-'}`);
  if (req.url === '/ping') res.end('pong');
  else if (req.url === '/nuvio-good.js') res.end(fixture);
  else if (req.url === '/tv/1396') res.end(JSON.stringify({ files }));
  else res.writeHead(404).end();
}).listen(PORT, '127.0.0.1');

// Must equal the JSON asserted by NuvioRuntimeTest on the JVM.
const nuvio = JSON.stringify(files.map(({ path, quality }) => ({
  name: 'Fixture', title: 'S1E2', url: BASE + path, quality, headers: { Referer: 'https://example.test/' },
})));
const expected = {
  reactNativeFetch: (v) => v === 'pong',
  nuvio: (v) => v === nuvio && seen.includes('/tv/1396 x-test=yes'),
  cloudstream: (v) => v?.status === 206 && v.contentType?.startsWith('video/') && v.links > 0,
};

const results = {};
let log;
try {
  adb('reverse', `tcp:${PORT}`, `tcp:${PORT}`);
  adb('install', '-r', apk);
  adb('logcat', '-c');
  adb('shell', 'am', 'force-stop', PACKAGE);
  log = spawn('adb', ['logcat', '-v', 'raw', '-s', 'ReactNativeJS:V', 'AndroidRuntime:E']);
  const done = new Promise((resolve) => {
    let buffer = '';
    log.stdout.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const match = line.match(/NUVPROBE (\{.*\})/);
        if (match) {
          const result = JSON.parse(match[1]);
          results[result.name] = result;
          if (Object.keys(results).length === Object.keys(expected).length) resolve();
        } else if (line.trim() && !line.startsWith('---------')) console.log(line.trimEnd());
      }
    });
    setTimeout(resolve, 100_000);
  });
  adb('shell', 'am', 'start', '-W', '-n', `${PACKAGE}/.MainActivity`);
  await done;
} finally {
  log?.kill();
  server.close();
  server.closeAllConnections();
}

let failed = false;
for (const [name, check] of Object.entries(expected)) {
  const result = results[name];
  const ok = Boolean(result?.ok && check(result.value));
  failed ||= !ok;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(result?.value ?? 'no result')}`);
}
process.exit(failed ? 1 : 0);
