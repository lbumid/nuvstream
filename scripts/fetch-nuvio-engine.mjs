// Downloads the torrent engine (GPL-3.0-or-later, github.com/NuvioMedia/nuvio-engine) and checks it.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '0.1.9';
const SHA256 = 'cdfc993c98a6cd9c28b6807ffddcde8aed7bcc5574ef68040f086de744559c23';
const name = `nuvio-engine-android-${VERSION}.aar`;
const target = fileURLToPath(new URL(`../modules/engine/android/libs/${name}`, import.meta.url));
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

if (!existsSync(target) || sha256(readFileSync(target)) !== SHA256) {
  const response = await fetch(`https://github.com/NuvioMedia/nuvio-engine/releases/download/v${VERSION}/${name}`);
  if (!response.ok) throw new Error(`Could not download ${name}: HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (sha256(data) !== SHA256) throw new Error(`${name} does not match its expected checksum`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, data);
  console.log(`Fetched ${name}`);
}
