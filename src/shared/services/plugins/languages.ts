/** A catalog entry's language may name several, such as "en, hi". */
export function splitLanguages(language: string | null): string[] {
  return (language ?? '').split(',').map((part) => part.trim()).filter(Boolean);
}
