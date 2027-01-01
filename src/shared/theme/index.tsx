import Storage from 'expo-sqlite/kv-store';
import { createContext, type ReactNode, use, useMemo, useState } from 'react';
import { Appearance } from 'react-native';
import { ScopedTheme, ScopedVariables, Uniwind, useCSSVariable } from 'uniwind';

import { DEFAULT_TEXT_SIZE, type FontId, fontFamilies, textSize, typographyVariables } from './typography';

export type ThemeId = 'dark' | 'amoled' | 'light' | 'custom';
export type ThemeAppearance = 'light' | 'dark';

export const THEMES: [ThemeId, string][] = [
  ['dark', 'Dark'],
  ['amoled', 'AMOLED'],
  ['light', 'Light'],
  ['custom', 'Custom'],
];

export const ACCENT_PRESETS: string[] = [
  '#FFFFFF',
  '#00E5FF',
  '#7297FF',
  '#B388FF',
  '#FF6FA8',
  '#F7A941',
  '#52DF93',
];

export const DEFAULT_ACCENT = ACCENT_PRESETS[0]!;

export const TABS = ['index', 'search', 'lists', 'extensions'] as const;
export type TabName = (typeof TABS)[number];
/** Home is where the app opens, so it stays. Settings is always last and is not listed. */
/** Extensions always lives in Settings, so it is never a bar tab. */
export const HIDEABLE_TABS: TabName[] = ['lists'];
export const DEFAULT_HIDDEN_TABS: TabName[] = ['extensions'];

/** Native is the system's own bar; the others are Nuvio's. */
export const NAV_STYLES = [
  ['native', 'Native', 'The system navigation bar'],
  ['adaptive', 'Adaptive', 'Floating, labels hide as you scroll down'],
  ['expanded', 'Expanded', 'Floating, always with labels'],
  ['compact', 'Compact', 'Floating, icons only'],
  ['classic', 'Classic', 'Flat, icons only'],
] as const;
export type NavStyle = (typeof NAV_STYLES)[number][0];

/** Rating stars are gold in every theme. */
export const STAR = '#eab308';

type SurfacePalette = {
  appearance: ThemeAppearance;
  screen: string;
  card: string;
  groupedCard: string;
  header: string;
  foreground: string;
  muted: string;
  border: string;
  subtle: string;
  subtleStrong: string;
  input: string;
  inputBorder: string;
  secondary: string;
  switchInactiveTrack: string;
  switchInactiveThumb: string;
  danger: string;
  dangerBorder: string;
  dangerForeground: string;
};

export const THEME_PALETTES: Record<ThemeId, SurfacePalette> = {
  dark: {
    appearance: 'dark',
    screen: '#0d0f14',
    card: '#151922',
    groupedCard: '#1c212c',
    header: '#10131a',
    foreground: '#f4f6fa',
    muted: '#9aa3b2',
    border: '#252b38',
    subtle: '#181c26',
    subtleStrong: '#222836',
    input: '#11151d',
    inputBorder: '#2c3445',
    secondary: '#1c212c',
    switchInactiveTrack: '#2a303d',
    switchInactiveThumb: '#9aa3b2',
    danger: '#3a161a',
    dangerBorder: '#7f1d1d',
    dangerForeground: '#fca5a5',
  },
  amoled: {
    appearance: 'dark',
    screen: '#000000',
    card: '#0b0c10',
    groupedCard: '#12141a',
    header: '#050608',
    foreground: '#ffffff',
    muted: '#98a1b0',
    border: '#1d2028',
    subtle: '#101218',
    subtleStrong: '#1c2029',
    input: '#08090c',
    inputBorder: '#272c37',
    secondary: '#14171f',
    switchInactiveTrack: '#232732',
    switchInactiveThumb: '#98a1b0',
    danger: '#341215',
    dangerBorder: '#7f1d1d',
    dangerForeground: '#fca5a5',
  },
  light: {
    appearance: 'light',
    screen: '#f8fafc',
    card: '#ffffff',
    groupedCard: '#f1f5f9',
    header: '#ffffff',
    foreground: '#0f172a',
    muted: '#64748b',
    border: '#e2e8f0',
    subtle: '#f8fafc',
    subtleStrong: '#e2e8f0',
    input: '#ffffff',
    inputBorder: '#cbd5e1',
    secondary: '#e2e8f0',
    switchInactiveTrack: '#cbd5e1',
    switchInactiveThumb: '#64748b',
    danger: '#fee2e2',
    dangerBorder: '#fca5a5',
    dangerForeground: '#b91c1c',
  },
  custom: {
    appearance: 'dark',
    screen: '#0b141c',
    card: '#121f2b',
    groupedCard: '#192a38',
    header: '#0e1923',
    foreground: '#eef5fa',
    muted: '#8ea4b5',
    border: '#243849',
    subtle: '#152330',
    subtleStrong: '#203344',
    input: '#0d1720',
    inputBorder: '#2c4457',
    secondary: '#192a38',
    switchInactiveTrack: '#283d4f',
    switchInactiveThumb: '#8ea4b5',
    danger: '#3a161a',
    dangerBorder: '#7f1d1d',
    dangerForeground: '#fca5a5',
  },
};

export function normalizeHex(value: string): string | null {
  const trimmed = value.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    const expanded = trimmed
      .split('')
      .map((ch) => `${ch}${ch}`)
      .join('')
      .toUpperCase();
    return `#${expanded}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toUpperCase()}`;
  }
  return null;
}

function rgbOf(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = rgbOf(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function darkenHex(hex: string, factor: number): string {
  const [r, g, b] = rgbOf(hex).map((channel) =>
    Math.max(0, Math.min(255, Math.round(channel * factor)))
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${r}${g}${b}`.toUpperCase();
}

function buildThemeVariables(id: ThemeId, accent: string): Record<string, string> {
  const p = THEME_PALETTES[id];
  const rawLum = relativeLuminance(accent);
  // Pure white accent stays crisp on dark/AMOLED/custom; on light surfaces use dark ink so controls stay visible.
  const effectiveAccent = p.appearance === 'light' && rawLum > 0.85 ? p.foreground : accent;
  const lum = relativeLuminance(effectiveAccent);
  const primaryForeground = lum > 0.45 ? '#071014' : '#ffffff';
  const primaryText = p.appearance === 'light' && lum > 0.42 ? darkenHex(effectiveAccent, 0.56) : effectiveAccent;
  const [r, g, b] = rgbOf(effectiveAccent);
  const updateBg = `rgba(${r}, ${g}, ${b}, ${p.appearance === 'light' ? '0.14' : '0.18'})`;

  return {
    '--color-screen': p.screen,
    '--color-card': p.card,
    '--color-grouped-card': p.groupedCard,
    '--color-foreground': p.foreground,
    '--color-foreground-muted': p.muted,
    '--color-border': p.border,
    '--color-subtle': p.subtle,
    '--color-subtle-strong': p.subtleStrong,
    '--color-primary': effectiveAccent,
    '--color-primary-foreground': primaryForeground,
    '--color-primary-text': primaryText,
    '--color-secondary': p.secondary,
    '--color-switch-active-track': effectiveAccent,
    '--color-switch-active-thumb': primaryForeground,
    '--color-switch-inactive-track': p.switchInactiveTrack,
    '--color-switch-inactive-thumb': p.switchInactiveThumb,
    '--color-danger': p.danger,
    '--color-danger-border': p.dangerBorder,
    '--color-danger-foreground': p.dangerForeground,
    '--color-update': updateBg,
    '--color-update-foreground': primaryText,
    '--color-input': p.input,
    '--color-input-border': p.inputBorder,
    '--color-header': p.header,
    '--color-header-foreground': p.foreground,
    '--color-user-bubble': updateBg,
  };
}

type Preferences = {
  theme: ThemeId;
  accent: string;
  textSize: number;
  font: FontId;
  tabOrder: TabName[];
  hiddenTabs: TabName[];
  navStyle: NavStyle;
};

const KEY = 'appearance';
const DEFAULTS: Preferences = {
  theme: 'dark',
  accent: DEFAULT_ACCENT,
  textSize: DEFAULT_TEXT_SIZE,
  font: 'dm-sans',
  tabOrder: [...TABS],
  hiddenTabs: [...DEFAULT_HIDDEN_TABS],
  navStyle: 'native',
};

function applyAppearance(appearance: ThemeAppearance) {
  Appearance.setColorScheme(appearance);
}

function applyTypography(size: number, font: FontId) {
  const variables = typographyVariables(size, font);
  Uniwind.updateCSSVariables('light', variables);
  Uniwind.updateCSSVariables('dark', variables);
}

/** Read synchronously, so the first frame already looks as chosen. */
function loadPreferences(): Preferences {
  let stored: Record<string, unknown> = {};
  try {
    stored = JSON.parse(Storage.getItemSync(KEY) ?? '{}') as Record<string, unknown>;
  } catch {
    // Damaged stored data falls back to defaults.
  }

  const rawTheme = stored.theme;
  const legacyMode = stored.mode;
  const theme: ThemeId =
    rawTheme === 'dark' || rawTheme === 'amoled' || rawTheme === 'light' || rawTheme === 'custom'
      ? rawTheme
      : legacyMode === 'light'
        ? 'light'
        : DEFAULTS.theme;

  const accent = typeof stored.accent === 'string' ? (normalizeHex(stored.accent) ?? DEFAULT_ACCENT) : DEFAULT_ACCENT;
  const tabs = (value: unknown) => (Array.isArray(value) ? TABS.filter((t) => value.includes(t)) : []);
  const order = Array.isArray(stored.tabOrder) ? stored.tabOrder.filter((t) => TABS.includes(t as TabName)) : [];

  const preferences: Preferences = {
    theme,
    accent,
    textSize: textSize(typeof stored.textSize === 'number' ? stored.textSize : undefined),
    font: stored.font === 'system' ? 'system' : 'dm-sans',
    tabOrder: [...new Set([...(order as TabName[]), ...TABS])],
    hiddenTabs: tabs(stored.hiddenTabs).filter((t) => HIDEABLE_TABS.includes(t)),
    navStyle: NAV_STYLES.find(([id]) => id === stored.navStyle)?.[0] ?? DEFAULTS.navStyle,
  };

  applyAppearance(THEME_PALETTES[preferences.theme].appearance);
  applyTypography(preferences.textSize, preferences.font);
  return preferences;
}

/** Draws its children using the specified Nuvstream theme preset and accent color. */
export function ThemeScope({
  id,
  accent,
  children,
}: {
  id: ThemeId;
  accent: string;
  children: ReactNode;
}) {
  const appearance = THEME_PALETTES[id].appearance;
  const variables = useMemo(() => buildThemeVariables(id, accent), [id, accent]);
  return (
    <ScopedTheme theme={appearance}>
      <ScopedVariables variables={variables}>{children}</ScopedVariables>
    </ScopedTheme>
  );
}

type ThemeState = Preferences & {
  appearance: ThemeAppearance;
  setTheme: (id: ThemeId) => void;
  setAccent: (hex: string) => void;
  setTextSize: (size: number) => void;
  setFont: (font: FontId) => void;
  setTabs: (changes: Partial<Pick<Preferences, 'tabOrder' | 'hiddenTabs' | 'navStyle'>>) => void;
};

const ThemeContext = createContext<ThemeState | null>(null);

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(loadPreferences);
  const appearance = THEME_PALETTES[preferences.theme].appearance;

  const save = (changes: Partial<Preferences>) => {
    const next = { ...preferences, ...changes };
    setPreferences(next);
    Storage.setItemSync(KEY, JSON.stringify(next));
  };

  const value: ThemeState = {
    ...preferences,
    appearance,
    setTheme: (theme) => {
      applyAppearance(THEME_PALETTES[theme].appearance);
      save({ theme });
    },
    setAccent: (hex) => {
      const normalized = normalizeHex(hex);
      if (normalized) save({ accent: normalized });
    },
    setTextSize: (size) => {
      const clamped = textSize(size);
      applyTypography(clamped, preferences.font);
      save({ textSize: clamped });
    },
    setFont: (font) => {
      applyTypography(preferences.textSize, font);
      save({ font });
    },
    setTabs: save,
  };

  return (
    <ThemeContext value={value}>
      <ThemeScope id={preferences.theme} accent={preferences.accent}>
        {children}
      </ThemeScope>
    </ThemeContext>
  );
}

export function useAppTheme(): ThemeState {
  const theme = use(ThemeContext);
  if (!theme) throw new Error('useAppTheme needs AppThemeProvider');
  return theme;
}

/** For native views, which take a font family and size instead of a class. */
export function useTypography() {
  const { textSize: size, font } = useAppTheme();
  return { scale: size / DEFAULT_TEXT_SIZE, fonts: fontFamilies(font) };
}

const COLORS = {
  screen: '--color-screen',
  card: '--color-card',
  groupedCard: '--color-grouped-card',
  foreground: '--color-foreground',
  muted: '--color-foreground-muted',
  border: '--color-border',
  inputBorder: '--color-input-border',
  primary: '--color-primary',
  primaryForeground: '--color-primary-foreground',
  secondary: '--color-secondary',
  subtleStrong: '--color-subtle-strong',
  header: '--color-header',
  headerForeground: '--color-header-foreground',
  switchTrackOn: '--color-switch-active-track',
  switchThumbOn: '--color-switch-active-thumb',
  switchTrackOff: '--color-switch-inactive-track',
  switchThumbOff: '--color-switch-inactive-thumb',
} as const;

const VARIABLES = Object.values(COLORS);

/** The current theme's colors, for props that take a color instead of a class. */
export function useColors(): Record<keyof typeof COLORS, string> {
  const values = useCSSVariable(VARIABLES) as string[];
  return Object.fromEntries(Object.keys(COLORS).map((key, i) => [key, values[i]])) as Record<keyof typeof COLORS, string>;
}
