/** Track and subtitle languages, named and remembered the way CloudStream does it. */

// Two-letter code, English name, then the three-letter codes and other spellings plugins use.
const LANGUAGES: [string, string, ...string[]][] = [
  ['ar', 'Arabic', 'ara'],
  ['bg', 'Bulgarian', 'bul'],
  ['bn', 'Bengali', 'ben', 'bangla'],
  ['cs', 'Czech', 'ces', 'cze'],
  ['da', 'Danish', 'dan'],
  ['de', 'German', 'deu', 'ger', 'deutsch'],
  ['el', 'Greek', 'ell', 'gre'],
  ['en', 'English', 'eng'],
  ['es', 'Spanish', 'spa', 'espanol', 'español'],
  ['fa', 'Persian', 'fas', 'per', 'farsi'],
  ['fi', 'Finnish', 'fin'],
  ['fr', 'French', 'fra', 'fre', 'francais', 'français'],
  ['he', 'Hebrew', 'heb', 'iw'],
  ['hi', 'Hindi', 'hin'],
  ['hr', 'Croatian', 'hrv'],
  ['hu', 'Hungarian', 'hun'],
  ['id', 'Indonesian', 'ind', 'in'],
  ['it', 'Italian', 'ita'],
  ['ja', 'Japanese', 'jpn'],
  ['kn', 'Kannada', 'kan'],
  ['ko', 'Korean', 'kor'],
  ['ml', 'Malayalam', 'mal'],
  ['mr', 'Marathi', 'mar'],
  ['ms', 'Malay', 'msa', 'may'],
  ['nl', 'Dutch', 'nld', 'dut'],
  ['no', 'Norwegian', 'nor', 'nb', 'nob'],
  ['pa', 'Punjabi', 'pan'],
  ['pl', 'Polish', 'pol'],
  ['pt', 'Portuguese', 'por'],
  ['ro', 'Romanian', 'ron', 'rum'],
  ['ru', 'Russian', 'rus'],
  ['sv', 'Swedish', 'swe'],
  ['ta', 'Tamil', 'tam'],
  ['te', 'Telugu', 'tel'],
  ['th', 'Thai', 'tha'],
  ['tl', 'Filipino', 'fil', 'tgl', 'tagalog'],
  ['tr', 'Turkish', 'tur'],
  ['uk', 'Ukrainian', 'ukr'],
  ['ur', 'Urdu', 'urd'],
  ['vi', 'Vietnamese', 'vie'],
  ['zh', 'Chinese', 'zho', 'chi'],
];

const BY_ALIAS = new Map(
  LANGUAGES.flatMap(([code, name, ...others]) => [code, name.toLowerCase(), ...others].map((alias) => [alias, code] as const)),
);
const NAMES = new Map(LANGUAGES.map(([code, name]) => [code, name]));
export const LANGUAGE_NAMES = [...NAMES.values()].sort((a, b) => a.localeCompare(b));

/** The two-letter code for "en", "eng", "en-US" or "English [SDH]", or null when unknown. */
export function languageCode(raw: string | null | undefined): string | null {
  const first = raw?.trim().toLowerCase().split(/[\s\-_.([]+/)[0];
  return first ? (BY_ALIAS.get(first) ?? null) : null;
}

export function languageName(raw: string | null | undefined): string {
  const code = languageCode(raw);
  if (code) return NAMES.get(code)!;
  const text = raw?.trim();
  return text && text !== 'und' ? text : 'Unknown';
}

export type LanguageGroup<T> = { name: string; options: T[] };

/** One entry per language, in name order. A language's options keep the order they came in. */
export function groupByLanguage<T extends { language: string }>(options: T[]): LanguageGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const option of options) {
    const name = languageName(option.language);
    groups.set(name, [...(groups.get(name) ?? []), option]);
  }
  return [...groups].map(([name, grouped]) => ({ name, options: grouped })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The first option in the preferred language. */
export function findLanguage<T extends { language: string }>(options: T[], preferred: string): T | null {
  return options.find((option) => languageName(option.language) === languageName(preferred)) ?? null;
}

/** "English", or "English 1" and "English 2" when names would otherwise repeat. */
export function numberRepeats(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    if (names.indexOf(name) === names.lastIndexOf(name)) return name;
    const next = (seen.get(name) ?? 0) + 1;
    seen.set(name, next);
    return `${name} ${next}`;
  });
}
