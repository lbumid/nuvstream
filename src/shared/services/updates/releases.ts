import { compareVersions } from '../plugins/update-rules.ts';

export const REPOSITORY = 'lbumid/nuvstream';

export type UpdateChannel = 'stable' | 'beta';

export type AppUpdate = {
  version: string;
  notes: string;
  apkUrl: string;
  apkName: string;
  apkSize: number;
};

/** The parts used from GitHub's release API. */
export type GithubRelease = {
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  body?: string | null;
  assets: { name: string; size: number; browser_download_url: string }[];
};

const TAG = /^v(\d+\.\d+\.\d+(?:-beta\.\d+)?)$/;

/** The latest stable release has its own address, so a long run of betas cannot hide it. */
export function releasesUrl(channel: UpdateChannel): string {
  const base = `https://api.github.com/repos/${REPOSITORY}/releases`;
  return channel === 'stable' ? `${base}/latest` : `${base}?per_page=30`;
}

/** The newest release this phone can install, or null when there is nothing newer. */
export function selectUpdate(
  releases: GithubRelease[],
  options: { channel: UpdateChannel; currentVersion: string; abis: string[] },
): AppUpdate | null {
  let best: AppUpdate | null = null;
  for (const release of releases) {
    const version = TAG.exec(release.tag_name)?.[1];
    if (!version || release.draft) continue;
    if (options.channel === 'stable' && (release.prerelease || version.includes('-'))) continue;
    if (compareVersions(version, best?.version ?? options.currentVersion) <= 0) continue;
    const asset = options.abis
      .map((abi) => release.assets.find((a) => a.name.endsWith(`-${abi}.apk`)))
      .find((a) => a !== undefined);
    if (!asset?.browser_download_url.startsWith(`https://github.com/${REPOSITORY}/releases/download/`)) continue;
    best = {
      version,
      notes: plainNotes(release.body ?? ''),
      apkUrl: asset.browser_download_url,
      apkName: asset.name,
      apkSize: asset.size,
    };
  }
  return best;
}

/** GitHub's generated notes as plain text. */
export function plainNotes(markdown: string): string {
  return markdown
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\*\*Full Changelog\*\*.*$/gm, '')
    .replace(/ by @\S+ in https:\/\/\S+$/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/^[*-]\s+/gm, '• ')
    .replace(/\*\*|`/g, '')
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
