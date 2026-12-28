// Downloads the native libraries that are not on Maven, and checks them. Both are GPL-3.0, from github.com/NuvioMedia.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIBRARIES = [
  {
    // The torrent engine.
    name: 'nuvio-engine-android-0.1.9.aar',
    url: 'https://github.com/NuvioMedia/nuvio-engine/releases/download/v0.1.9/nuvio-engine-android-0.1.9.aar',
    sha256: 'cdfc993c98a6cd9c28b6807ffddcde8aed7bcc5574ef68040f086de744559c23',
  },
  {
    // libass for ExoPlayer, as NuvioMobile ships it.
    name: 'nuvio-libass-c607973.aar',
    url: 'https://raw.githubusercontent.com/NuvioMedia/NuvioMobile/c6079736356ff3294dc3fb44216215f82eada23d/composeApp/libs/nuvio-libass-release.aar',
    sha256: 'e83c95740f24cd0ac60e4eb5f238f9b3e8a82ebc740b63ad4fafae50af282fc3',
  },
];

const checksum = (data) => createHash('sha256').update(data).digest('hex');

for (const { name, url, sha256 } of LIBRARIES) {
  const target = fileURLToPath(new URL(`../modules/engine/android/libs/${name}`, import.meta.url));
  if (existsSync(target) && checksum(readFileSync(target)) === sha256) continue;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${name}: HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (checksum(data) !== sha256) throw new Error(`${name} does not match its expected checksum`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, data);
  console.log(`Fetched ${name}`);
}
