/** The content warnings Nuvio shows when playback starts, from the same service. */

import ky from 'ky';

const BASE_URL = 'https://api.tiffara.com';

const CATEGORIES: Record<string, string> = {
  SEXUAL_CONTENT: 'Sex and nudity',
  VIOLENCE: 'Violence',
  PROFANITY: 'Profanity',
  ALCOHOL_DRUGS: 'Alcohol and drugs',
  FRIGHTENING_INTENSE_SCENES: 'Frightening scenes',
};
const RANK: Record<string, number> = { severe: 0, moderate: 1, mild: 2 };

export type ParentalWarning = { label: string; severity: 'severe' | 'moderate' | 'mild' };

type Response = {
  parentsGuide?: { category?: string; severityBreakdowns?: { severityLevel: string; voteCount: number }[] }[];
};

/** Each category's most voted level, left out when "none" has at least as many votes. */
export function parentalWarnings(response: Response): ParentalWarning[] {
  const warnings: ParentalWarning[] = [];
  for (const { category, severityBreakdowns = [] } of response.parentsGuide ?? []) {
    const label = CATEGORIES[category?.toUpperCase() ?? ''];
    const votes = severityBreakdowns.map((b) => ({ level: b.severityLevel.toLowerCase(), count: b.voteCount }));
    const top = votes.filter((v) => v.level in RANK).sort((a, b) => b.count - a.count)[0];
    const none = votes.find((v) => v.level === 'none')?.count ?? 0;
    if (label && top && top.count > none) warnings.push({ label, severity: top.level as ParentalWarning['severity'] });
  }
  return warnings.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}

/** Empty when the service has nothing or cannot be reached. Only the IMDb id is sent. */
export async function fetchParentalWarnings(imdbId: string, signal?: AbortSignal): Promise<ParentalWarning[]> {
  if (!/^tt\d+$/.test(imdbId)) return [];
  try {
    return parentalWarnings(await ky.get(`${BASE_URL}/titles/${imdbId}/parentsGuide`, { signal, timeout: 10_000 }).json<Response>());
  } catch {
    return [];
  }
}
