// The type scale of the T3 Code mobile app (MIT; see T3CODE-LICENSE).
export type FontId = 'dm-sans' | 'system';

export const DEFAULT_TEXT_SIZE = 16;
export const MIN_TEXT_SIZE = 11;
export const MAX_TEXT_SIZE = 22;

// Font size and line height at the default text size. global.css has the same values.
const SCALE = {
  '3xs': [11, 14],
  '2xs': [12, 16],
  xs: [13, 17],
  sm: [14, 19],
  base: [16, 23],
  lg: [18, 23],
  xl: [21, 28],
  '2xl': [26, 32],
  '3xl': [30, 36],
} as const;

export function textSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_TEXT_SIZE;
  return Math.min(MAX_TEXT_SIZE, Math.max(MIN_TEXT_SIZE, Math.round(value)));
}

export function fontFamilies(font: FontId) {
  return font === 'system'
    ? { regular: 'sans-serif', medium: 'sans-serif', bold: 'sans-serif' }
    : { regular: 'DMSans_400Regular', medium: 'DMSans_500Medium', bold: 'DMSans_700Bold' };
}

export function typographyVariables(size: number, font: FontId): Record<string, string | number> {
  const scale = size / DEFAULT_TEXT_SIZE;
  const families = fontFamilies(font);
  const variables: Record<string, string | number> = {
    '--font-sans': families.regular,
    '--font-medium': families.medium,
    '--font-bold': families.bold,
  };
  for (const [name, [fontSize, lineHeight]] of Object.entries(SCALE)) {
    variables[`--text-${name}`] = Math.max(8, Math.round(fontSize * scale));
    variables[`--text-${name}--line-height`] = Math.round(lineHeight * scale);
  }
  return variables;
}
