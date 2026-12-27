import { useColorScheme } from 'react-native';

// The same values as global.css, for props that take a color instead of a class.
const light = {
  screen: '#fcfcfc',
  card: '#ffffff',
  foreground: '#27272a',
  muted: '#6f6f79',
  border: '#e4e4e7',
  primary: '#1b4ed8',
};

const dark: typeof light = {
  screen: '#0a0a0a',
  card: '#111111',
  foreground: '#f5f5f5',
  muted: '#838383',
  border: '#191919',
  primary: '#346bf1',
};

export const fonts = { regular: 'DMSans_400Regular', medium: 'DMSans_500Medium', bold: 'DMSans_700Bold' };

export function useColors() {
  return useColorScheme() === 'dark' ? dark : light;
}
