import '../../global.css';

import { DMSans_400Regular, DMSans_500Medium, DMSans_700Bold, useFonts } from '@expo-google-fonts/dm-sans';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { getDownloadManager } from '@/features/downloads/platform';
import { getPluginManager } from '@/features/plugins/platform';
import { fonts, useColors } from '@/theme';

export default function RootLayout() {
  const colors = useColors();
  const base = useColorScheme() === 'dark' ? DarkTheme : DefaultTheme;
  const [fontsLoaded, fontError] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_700Bold });
  // Creating the manager continues downloads that were cut off when the app stopped.
  useEffect(() => {
    getDownloadManager().catch(() => undefined);
    // Does nothing unless automatic updates are turned on in Settings.
    getPluginManager()
      .then((manager) => manager.updateAll(true))
      .catch(() => undefined);
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: colors.primary,
          background: colors.screen,
          card: colors.screen,
          text: colors.foreground,
          border: colors.border,
        },
      }}
    >
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerTitle: 'Nuvstream',
          headerTitleStyle: { fontFamily: fonts.bold },
          headerShadowVisible: false,
        }}
      >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="details" options={{ headerTitle: 'Details' }} />
      <Stack.Screen name="library" options={{ headerTitle: 'Downloads' }} />
      <Stack.Screen name="browse" options={{ headerTitle: 'Browse' }} />
      <Stack.Screen name="provider" options={{ headerTitle: 'Provider' }} />
      <Stack.Screen name="plugin-settings" options={{ headerTitle: 'Plugin settings' }} />
      <Stack.Screen name="profiles" options={{ headerTitle: "Who's watching?", presentation: 'modal' }} />
      <Stack.Screen name="player" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
      <Stack.Screen name="phase0" options={{ headerTitle: 'Phase 0 Diagnostics' }} />
      </Stack>
    </ThemeProvider>
  );
}
