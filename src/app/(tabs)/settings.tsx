import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { Pressable, Text, View } from 'react-native';

import {
  ArrowUpDownIcon,
  BugIcon,
  DownloadIcon,
  InfoIcon,
  KeyRoundIcon,
  PaletteIcon,
  PanelBottomIcon,
  PlayIcon,
  PuzzleIcon,
  RefreshCwIcon,
  RocketIcon,
  SendIcon,
  ShieldPlusIcon,
} from '@/components/icons';
import { ListRow, ListSection, ListToggleRow, SettingsPage } from '@/components/list';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { Screen } from '@/components/Screen';
import { useErrorReports } from '@/features/errorReports/platform';
import { getPluginManager } from '@/features/plugins/platform';
import { getCharacterAvatar } from '@/features/profiles/avatars';
import { getShareDownloads, setShareDownloads } from '@/features/profiles/profileStore';
import { useProfiles } from '@/features/profiles/useProfiles';
import { describeConnectedServices, refreshSyncState, useSyncState } from '@/features/sync/service';
import { getTorrentSettings } from '@/features/torrent/settings';
import { currentVersion } from '@/features/updates/updater';
import { THEMES, useAppTheme } from '@/theme';

const MODES = { system: 'System', light: 'Light', dark: 'Dark' };

export default function SettingsScreen() {
  const theme = useAppTheme();
  const reports = useErrorReports();
  const syncState = useSyncState();
  const { activeProfile, profiles } = useProfiles();
  const [autoUpdate, setAutoUpdate] = useState(false);
  const [safeMode, setSafeMode] = useState(false);
  const [p2p, setP2p] = useState(false);
  const [shareDownloads, setShare] = useState(true);

  useFocusEffect(
    useCallback(() => {
      void refreshSyncState();
      void getPluginManager().then(async (manager) => {
        setAutoUpdate(manager.getSettings().autoUpdateEnabled);
        setP2p(getTorrentSettings(manager.store).enabled);
        setShare(getShareDownloads(manager.store));
        setSafeMode((await manager.getSafeModeState()).active);
      });
    }, []),
  );

  const toggleAutoUpdate = async (value: boolean) => {
    (await getPluginManager()).setAutoUpdateEnabled(value);
    setAutoUpdate(value);
  };

  const toggleShareDownloads = async (value: boolean) => {
    setShareDownloads((await getPluginManager()).store, value);
    setShare(value);
  };

  const exitSafeMode = async () => {
    await (await getPluginManager()).exitSafeMode();
    setSafeMode(false);
  };

  const themeLabel = THEMES.find(([id]) => id === theme[theme.appearance])?.[1];

  return (
    <Screen title="Settings" back={false}>
      <SettingsPage>
        <ListSection title="Profiles">
          <Pressable
            onPress={() => router.push('/profiles')}
            accessibilityRole="button"
            className="flex-row items-center gap-3.5 px-4 py-3.5 active:opacity-75"
          >
            <ProfileAvatar
              avatarId={activeProfile?.avatarId ?? 'heisenberg'}
              size={48}
              isKids={activeProfile?.isKids}
              isLocked={Boolean(activeProfile?.pin)}
            />
            <View className="flex-1 gap-0.5">
              <Text className="font-t3-bold text-base text-foreground">{activeProfile?.name ?? 'Profile 1'}</Text>
              <Text className="font-t3-regular text-xs text-foreground-muted">
                {getCharacterAvatar(activeProfile?.avatarId ?? 'heisenberg').name} · {profiles.length}{' '}
                {profiles.length === 1 ? 'profile' : 'profiles'} · Tap to switch or manage
              </Text>
            </View>
          </Pressable>
          <ListToggleRow
            icon={DownloadIcon}
            label="Share downloads"
            description={shareDownloads ? 'Every profile sees all downloads' : 'Each profile sees only its own'}
            value={shareDownloads}
            onValueChange={(value) => void toggleShareDownloads(value)}
          />
        </ListSection>

        {theme.hiddenTabs.length > 0 ? (
          <ListSection>
            {theme.hiddenTabs.includes('downloads') ? (
              <ListRow icon={DownloadIcon} label="Downloads" onPress={() => router.push('/all-downloads')} />
            ) : null}
            {theme.hiddenTabs.includes('extensions') ? (
              <ListRow icon={PuzzleIcon} label="Extensions" onPress={() => router.push('/all-extensions')} />
            ) : null}
          </ListSection>
        ) : null}

        <ListSection>
          <ListRow
            icon={PaletteIcon}
            label="Appearance"
            description={`${MODES[theme.mode]} · ${themeLabel}`}
            onPress={() => router.push('/appearance')}
          />
          <ListRow icon={PlayIcon} label="Player" onPress={() => router.push('/player-settings')} />
          <ListRow icon={PanelBottomIcon} label="Navigation tabs" onPress={() => router.push('/navigation')} />
          <ListRow
            icon={ArrowUpDownIcon}
            label="P2P streaming"
            description={p2p ? 'On' : 'Off'}
            onPress={() => router.push('/p2p')}
          />
          <ListRow
            icon={RefreshCwIcon}
            label="Watch history sync"
            description={describeConnectedServices(syncState)}
            onPress={() => router.push('/watch-sync')}
          />
          <ListRow icon={KeyRoundIcon} label="TMDB API key" onPress={() => router.push('/tmdb')} />
        </ListSection>

        <ListSection title="Extensions">
          <ListToggleRow
            icon={RefreshCwIcon}
            label="Automatic updates"
            description="Safe mode turns on after two crashes within 60 seconds."
            value={autoUpdate}
            onValueChange={(value) => void toggleAutoUpdate(value)}
          />
          {safeMode ? (
            <ListRow
              icon={ShieldPlusIcon}
              label="Exit safe mode"
              description="All plugins are disabled after repeated crashes."
              onPress={() => void exitSafeMode()}
            />
          ) : null}
        </ListSection>

        <ListSection title="Error reports & AI fix">
          <ListRow
            icon={BugIcon}
            label="Error reports"
            description={reports.length === 0 ? 'No errors captured yet' : `${reports.length} captured`}
            onPress={() => router.push('/error-reports')}
          />
          <ListRow
            icon={SendIcon}
            label="Report delivery"
            description="GitHub Issues or a webhook"
            onPress={() => router.push('/report-delivery')}
          />
        </ListSection>

        <ListSection>
          <ListRow
            icon={RocketIcon}
            label="App updates"
            description={`Version ${currentVersion}`}
            onPress={() => router.push('/updates')}
          />
          <ListRow icon={InfoIcon} label="About" onPress={() => router.push('/about')} />
        </ListSection>
      </SettingsPage>
    </Screen>
  );
}
