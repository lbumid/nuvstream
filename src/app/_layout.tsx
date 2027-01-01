import '../../global.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { DMSans_400Regular, DMSans_500Medium, DMSans_700Bold, useFonts } from '@expo-google-fonts/dm-sans';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { queryClient } from '@/shared/query/client';
import { startNetworkWatch } from '@/shared/state/use-network-store';
import { AlertHost } from '@/shared/ui/alert-dialog';
import { AppUpdateHost } from '@/shared/ui/app-update';
import { ErrorBoundary } from '@/shared/ui/error-boundary';
import { TitleMenuHost } from '@/shared/ui/title-menu';
import { toast } from '@/shared/ui/toast';
import { getDownloadManager, subscribeDownloadNotices } from '@/shared/services/downloads/platform';
import { installGlobalErrorHandlers } from '@/shared/services/errorReports/platform';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { maybeAutoSyncPlayback } from '@/shared/services/sync/service';
import { startUpdater } from '@/shared/services/updates/updater';
import { AppThemeProvider, useAppTheme, useColors } from '@/shared/theme/index';

installGlobalErrorHandlers();

// A link that opens a page directly still has the tabs below it to go back to.
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_700Bold });
  useEffect(() => subscribeDownloadNotices(toast), []);
  // Creating the manager continues downloads that were cut off when the app stopped.
  useEffect(() => {
    startNetworkWatch();
  }, []);

  useEffect(() => {
    getDownloadManager().catch(() => undefined);
    // Does nothing unless automatic updates are turned on in Settings.
    getPluginManager()
      .then((manager) => manager.updateAll(true))
      .catch(() => undefined);
    startUpdater().catch(() => undefined);
    maybeAutoSyncPlayback().catch(() => undefined);
    // Again on return to the app, which the sync itself holds to once in 15 minutes.
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') maybeAutoSyncPlayback().catch(() => undefined);
    });
    return () => foreground.remove();
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppThemeProvider>
        <Navigation />
      </AppThemeProvider>
    </GestureHandlerRootView>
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
        <AppUpdateHost>
          {/* Screens draw their own header (components/Screen). */}
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            {/* Details dissolves in and out instead of sliding from the side. */}
            <Stack.Screen name="details/[type]/[id]/index" options={{ animation: 'fade' }} />
            <Stack.Screen name="profiles" options={{ presentation: 'modal' }} />
            <Stack.Screen name="player/index" options={{ presentation: 'fullScreenModal' }} />
          </Stack>
          <TitleMenuHost />
          <AlertHost />
        </AppUpdateHost>
      </ErrorBoundary>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
