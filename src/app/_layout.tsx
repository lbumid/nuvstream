import '../../global.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { DMSans_400Regular, DMSans_500Medium, DMSans_700Bold, useFonts } from '@expo-google-fonts/dm-sans';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { queryClient } from '@/shared/query/client';
import { ErrorBoundary } from '@/shared/ui/error-boundary';
import { toast } from '@/shared/ui/toast';
import { getDownloadManager, subscribeDownloadNotices } from '@/shared/services/downloads/platform';
import { installGlobalErrorHandlers } from '@/shared/services/errorReports/platform';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { maybeAutoSyncPlayback } from '@/shared/services/sync/service';
import { startUpdater } from '@/shared/services/updates/updater';
import { AppThemeProvider, useAppTheme, useColors } from '@/shared/theme/index';

installGlobalErrorHandlers();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_700Bold });
  useEffect(() => subscribeDownloadNotices(toast), []);
  // Creating the manager continues downloads that were cut off when the app stopped.
  useEffect(() => {
    getDownloadManager().catch(() => undefined);
    // Does nothing unless automatic updates are turned on in Settings.
    getPluginManager()
      .then((manager) => manager.updateAll(true))
      .catch(() => undefined);
    startUpdater().catch(() => undefined);
    maybeAutoSyncPlayback().catch(() => undefined);
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <AppThemeProvider>
      <Navigation />
    </AppThemeProvider>
  );
}

function Navigation() {
  const colors = useColors();
  const { appearance } = useAppTheme();
  const base = appearance === 'dark' ? DarkTheme : DefaultTheme;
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
      <StatusBar style={appearance === 'dark' ? 'light' : 'dark'} />
      <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        {/* Screens draw their own header (components/Screen). */}
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="profiles" options={{ presentation: 'modal' }} />
          <Stack.Screen name="player/index" options={{ presentation: 'fullScreenModal' }} />
        </Stack>
      </ErrorBoundary>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
