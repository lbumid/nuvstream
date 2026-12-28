import '../../global.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { DMSans_400Regular, DMSans_500Medium, DMSans_700Bold, useFonts } from '@expo-google-fonts/dm-sans';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { queryClient } from '@/shared/query/client';
import { getDownloadManager } from '@/shared/services/downloads/platform';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { fonts, useColors } from '@/shared/ui/theme';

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
      <QueryClientProvider client={queryClient}>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerTitle: 'Nuvstream',
          headerTitleStyle: { fontFamily: fonts.bold },
          headerShadowVisible: false,
        }}
      >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="details/[type]/[id]/index" options={{ headerShown: false }} />
      <Stack.Screen name="person/[id]/index" options={{ headerShown: false }} />
      <Stack.Screen name="person/[id]/all" options={{ headerShown: false }} />
      <Stack.Screen name="catalog/[type]/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="library" options={{ headerTitle: 'Downloads' }} />
      <Stack.Screen name="browse" options={{ headerTitle: 'Browse' }} />
      <Stack.Screen name="provider" options={{ headerTitle: 'Provider' }} />
      <Stack.Screen name="plugin-settings" options={{ headerTitle: 'Plugin settings' }} />
      <Stack.Screen name="player/index" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
      <Stack.Screen name="phase0" options={{ headerTitle: 'Phase 0 Diagnostics' }} />
      </Stack>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
