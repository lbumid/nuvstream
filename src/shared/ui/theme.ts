import { useColorScheme } from 'react-native';

// The same values as global.css, for props that take a color instead of a class.
const light = {
  screen: '#fcfcfc',
  card: '#ffffff',
  groupedCard: '#f4f4f5',
  foreground: '#27272a',
  muted: '#6f6f79',
  border: '#e4e4e7',
  primary: '#1b4ed8',
  primaryForeground: '#ffffff',
};

const dark: typeof light = {
  screen: '#0a0a0a',
  card: '#111111',
  groupedCard: '#1a1b1b',
  foreground: '#f5f5f5',
  muted: '#838383',
  border: '#191919',
  primary: '#346bf1',
  primaryForeground: '#ffffff',
};

export const fonts = { regular: 'DMSans_400Regular', medium: 'DMSans_500Medium', bold: 'DMSans_700Bold' };

/** Rating stars are gold in both themes. */
export const STAR = '#eab308';

export function useColors() {
  return useColorScheme() === 'dark' ? dark : light;
}
