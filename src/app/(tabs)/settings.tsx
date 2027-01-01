import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { Text, View } from 'react-native';

import {
  ArrowUpDownIcon,
  BugIcon,
  DownloadIcon,
  InfoIcon,
  KeyRoundIcon,
  LayoutGridIcon,
  PaletteIcon,
  PanelBottomIcon,
  PlayIcon,
  PuzzleIcon,
  RefreshCwIcon,
  RocketIcon,
  SendIcon,
  SettingsIcon,
  ShieldPlusIcon,
} from '@/shared/ui/icons';
import { ListRow, ListSection, ListToggleRow, SettingsPage } from '@/shared/ui/list';
import { ProfileAvatar } from '@/shared/ui/profile-avatar';
import { Screen } from '@/shared/ui/screen';
import { useErrorReports } from '@/shared/services/errorReports/platform';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { DEFAULT_AVATAR_ID, getCharacterAvatar } from '@/shared/services/profiles/avatars';
import { getShareDownloads, setShareDownloads } from '@/shared/services/profiles/profile-store';
import { setLayout, useLayoutStore } from '@/shared/state/use-layout-store';
import { useProfiles } from '@/shared/services/profiles/use-profiles';
import { describeConnectedServices, refreshSyncState, useSyncState } from '@/shared/services/sync/service';
import { getTorrentSettings } from '@/shared/services/torrent/settings';
import { currentVersion } from '@/shared/services/updates/updater';
import { THEMES, useAppTheme } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

export default function SettingsScreen() {
  const theme = useAppTheme();
  const reports = useErrorReports();
  const syncState = useSyncState();
  const { activeProfile, profiles } = useProfiles();
  const [autoUpdate, setAutoUpdate] = useState(false);
  const [safeMode, setSafeMode] = useState(false);
  const [p2p, setP2p] = useState(false);
  const [shareDownloads, setShare] = useState(true);
  const dataSaver = useLayoutStore((s) => s.dataSaver);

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

  const themeLabel = THEMES.find(([id]) => id === theme.theme)?.[1] ?? 'Dark';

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
              avatarId={activeProfile?.avatarId ?? DEFAULT_AVATAR_ID}
              size={48}
              isKids={activeProfile?.isKids}
              isLocked={Boolean(activeProfile?.pin)}
            />
            <View className="flex-1 gap-0.5">
              <Text className="font-t3-bold text-base text-foreground">{activeProfile?.name ?? 'Profile 1'}</Text>
              <Text className="font-t3-regular text-xs text-foreground-muted">
                {getCharacterAvatar(activeProfile?.avatarId ?? DEFAULT_AVATAR_ID).name} · {profiles.length}{' '}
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

        <ListSection title="Data">
          <ListToggleRow
            icon={RefreshCwIcon}
            label="Data saver on mobile data"
            description="No trailers over backdrops, and smaller images."
            value={dataSaver}
            onValueChange={(value) => setLayout({ dataSaver: value })}
          />
        </ListSection>

        <ListSection>
          <ListRow icon={PuzzleIcon} label="Extensions" onPress={() => router.push('/all-extensions')} />
        </ListSection>

        <ListSection>
          <ListRow
            icon={SettingsIcon}
            label="General"
            description="Languages, NSFW and downloads"
            onPress={() => router.push('/general')}
          />
          <ListRow
            icon={PaletteIcon}
            label="Appearance"
            description={`${themeLabel} · ${theme.accent}`}
            onPress={() => router.push('/appearance')}
          />
          <ListRow
            icon={LayoutGridIcon}
            label="Layout"
            description="Home, posters and detail page"
            onPress={() => router.push('/layout-settings')}
          />
          <ListRow icon={PlayIcon} label="Player" onPress={() => router.push('/player-settings')} />
          <ListRow icon={PanelBottomIcon} label="Navigation bar" onPress={() => router.push('/navigation')} />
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
          <ListRow
            icon={KeyRoundIcon}
            label="API keys"
            description="TMDB & OMDb"
            onPress={() => router.push('/tmdb')}
          />
          <ListRow icon={DownloadIcon} label="Import from CloudStream" onPress={() => router.push('/import-cloudstream')} />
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
