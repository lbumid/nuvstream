// Bundles the JavaScript that every Nuvio plugin runs on into one file the Android module loads.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const engine = resolve(fileURLToPath(new URL('../modules/engine', import.meta.url)));

await build({
  entryPoints: [join(engine, 'nuvio-runtime', 'index.js')],
  outfile: join(engine, 'android/src/main/resources/nuvstream/nuvio/runtime.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  charset: 'ascii',
  define: { 'process.env.NODE_ENV': '"production"' },
  // crypto-js falls back to Node's crypto only when globalThis.crypto is missing.
  external: ['crypto'],
  legalComments: 'eof',
  logLevel: 'info',
});
