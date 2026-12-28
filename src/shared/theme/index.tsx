// Theme management after the T3 Code mobile app (MIT; see T3CODE-LICENSE).
import { getMaterialColors, isDynamicColorAvailable } from '@expo/ui/jetpack-compose';
import Storage from 'expo-sqlite/kv-store';
import { createContext, type ReactNode, use, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { ScopedTheme, ScopedVariables, Uniwind, useCSSVariable } from 'uniwind';

import { DEFAULT_TEXT_SIZE, type FontId, fontFamilies, textSize, typographyVariables } from './typography';

export const THEMES: [ThemeId, string][] = [
  ['t3code', 'T3 Code'],
  ['t3-chat', 'T3 Chat'],
  ['grove', 'Grove'],
  ['ocean', 'Ocean'],
  ['ember', 'Ember'],
  ['iris', 'Iris'],
  // The wallpaper's colors, on Android 12 and later.
  ...(isDynamicColorAvailable ? [['material-you', 'Material You'] as [ThemeId, string]] : []),
];

const CSS_THEMES = ['t3-chat', 'grove', 'ocean', 'ember', 'iris'] as const;

export type ThemeId = 't3code' | (typeof CSS_THEMES)[number] | 'material-you';
export type ThemeMode = 'system' | 'light' | 'dark';
export type ThemeAppearance = 'light' | 'dark';

export const TABS = ['index', 'search', 'downloads', 'extensions'] as const;
export type TabName = (typeof TABS)[number];
/** Home is where the app opens, so it stays. Settings is always last and is not listed. */
export const HIDEABLE_TABS: TabName[] = ['downloads', 'extensions'];

/** Rating stars are gold in every theme. */
export const STAR = '#eab308';

type Preferences = {
  mode: ThemeMode;
  light: ThemeId;
  dark: ThemeId;
  textSize: number;
  font: FontId;
  tabOrder: TabName[];
  hiddenTabs: TabName[];
};

const KEY = 'appearance';
const DEFAULTS: Preferences = {
  mode: 'system',
  light: 't3code',
  dark: 't3code',
  textSize: DEFAULT_TEXT_SIZE,
  font: 'dm-sans',
  tabOrder: [...TABS],
  hiddenTabs: [],
};

function applyMode(mode: ThemeMode) {
  // Also switches what Android draws itself: alerts, the keyboard and the status bar.
  Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode);
}

function applyTypography(size: number, font: FontId) {
  const variables = typographyVariables(size, font);
  for (const theme of ['light', 'dark', ...CSS_THEMES.flatMap((id) => [`${id}-light`, `${id}-dark`])]) {
    Uniwind.updateCSSVariables(theme as 'light', variables);
  }
}

/** Read synchronously, so the first frame already looks as chosen. */
function loadPreferences(): Preferences {
  let stored: Partial<Preferences> = {};
  try {
    stored = JSON.parse(Storage.getItemSync(KEY) ?? '{}') as Partial<Preferences>;
  } catch {
    // A damaged value falls back to the defaults.
  }
  const theme = (value: unknown) => THEMES.find(([known]) => known === value)?.[0] ?? DEFAULTS.light;
  const tabs = (value: unknown) => (Array.isArray(value) ? TABS.filter((t) => value.includes(t)) : []);
  const order = Array.isArray(stored.tabOrder) ? stored.tabOrder.filter((t) => TABS.includes(t)) : [];
  const preferences: Preferences = {
    mode: stored.mode === 'light' || stored.mode === 'dark' ? stored.mode : 'system',
    light: theme(stored.light),
    dark: theme(stored.dark),
    textSize: textSize(stored.textSize),
    font: stored.font === 'system' ? 'system' : 'dm-sans',
    tabOrder: [...new Set([...order, ...TABS])],
    hiddenTabs: tabs(stored.hiddenTabs).filter((t) => HIDEABLE_TABS.includes(t)),
  };
  applyMode(preferences.mode);
  applyTypography(preferences.textSize, preferences.font);
  return preferences;
}

/** Material You's roles under the names the app's classes use. */
function materialVariables(appearance: ThemeAppearance): Record<string, string> {
  const c = getMaterialColors({ scheme: appearance });
  return {
    '--color-screen': c.surface,
    '--color-card': c.surfaceContainer,
    '--color-grouped-card': c.surfaceContainer,
    '--color-foreground': c.onSurface,
    '--color-foreground-muted': c.onSurfaceVariant,
    '--color-border': c.outlineVariant,
    '--color-subtle': c.surfaceContainerHigh,
    '--color-subtle-strong': c.surfaceContainerHighest,
    '--color-primary': c.primary,
    '--color-primary-foreground': c.onPrimary,
    '--color-primary-text': c.primary,
    '--color-secondary': c.secondaryContainer,
    '--color-switch-active-track': c.primary,
    '--color-switch-active-thumb': c.onPrimary,
    '--color-switch-inactive-track': c.surfaceContainerHighest,
    '--color-switch-inactive-thumb': c.outline,
    '--color-danger': c.errorContainer,
    '--color-danger-border': c.error,
    '--color-danger-foreground': c.onErrorContainer,
    '--color-update': c.primaryContainer,
    '--color-update-foreground': c.onPrimaryContainer,
    '--color-input': c.surfaceContainerLowest,
    '--color-input-border': c.outline,
    '--color-header': c.surfaceContainerHigh,
    '--color-header-foreground': c.onSurface,
    '--color-user-bubble': c.primaryContainer,
  };
}

const NO_VARIABLES: Record<string, string> = {};

/** Draws its children in one theme, whichever is active around it. */
export function ThemeScope(props: { id: ThemeId; appearance: ThemeAppearance; children: ReactNode }) {
  const { id, appearance } = props;
  const material = id === 'material-you';
  const name = id === 't3code' || material ? appearance : (`${id}-${appearance}` as const);
  return (
    <ScopedTheme theme={name}>
      <ScopedVariables variables={material ? materialVariables(appearance) : NO_VARIABLES}>
        {props.children}
      </ScopedVariables>
    </ScopedTheme>
  );
}

type ThemeState = Preferences & {
  appearance: ThemeAppearance;
  setMode: (mode: ThemeMode) => void;
  setTheme: (id: ThemeId, appearance?: ThemeAppearance) => void;
  setTextSize: (size: number) => void;
  setFont: (font: FontId) => void;
  setTabs: (changes: Partial<Pick<Preferences, 'tabOrder' | 'hiddenTabs'>>) => void;
};

const ThemeContext = createContext<ThemeState | null>(null);

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(loadPreferences);
  const system = useColorScheme() === 'dark' ? 'dark' : 'light';
  const appearance = preferences.mode === 'system' ? system : preferences.mode;

  const save = (changes: Partial<Preferences>) => {
    const next = { ...preferences, ...changes };
    setPreferences(next);
    Storage.setItemSync(KEY, JSON.stringify(next));
  };

  const value: ThemeState = {
    ...preferences,
    appearance,
    setMode: (mode) => {
      applyMode(mode);
      save({ mode });
    },
    // Without an appearance, the theme is used for both light and dark.
    setTheme: (id, only) => save(only ? { [only]: id } : { light: id, dark: id }),
    setTextSize: (size) => {
      applyTypography(textSize(size), preferences.font);
      save({ textSize: textSize(size) });
    },
    setFont: (font) => {
      applyTypography(preferences.textSize, font);
      save({ font });
    },
    setTabs: save,
  };

  return (
    <ThemeContext value={value}>
      <ThemeScope id={preferences[appearance]} appearance={appearance}>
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
