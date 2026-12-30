export type ProgressSnapshot = {
  position: number;
  duration: number;
};

const COMPLETED_AT = 0.9;

function isFinished(p: ProgressSnapshot): boolean {
  return p.duration > 0 && p.position / p.duration >= COMPLETED_AT;
}

function episodeTag(season?: number | null, episode?: number | null): string | null {
  if (episode == null) return null;
  return season != null && season > 0 ? `S${season} E${episode}` : `E${episode}`;
}

/** Formats the primary Play button label to match NuvioMobile's details action row. */
export function resolvePlayLabel(input: {
  kind: 'movie' | 'series';
  season?: number | null;
  episode?: number | null;
  progress?: ProgressSnapshot | null;
  available?: boolean;
}): string {
  if (input.available === false) return 'Unavailable';
  const tag = input.kind === 'series' ? episodeTag(input.season, input.episode) : null;
  const suffix = tag ? ` ${tag}` : '';
  const p = input.progress;
  if (p && isFinished(p)) return `Watch again${suffix}`;
  if (p && p.position > 0) return `Resume${suffix}`;
  return `Play${suffix}`;
}
