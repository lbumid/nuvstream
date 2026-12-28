import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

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
} from '@/shared/ui/icons';
import { ListRow, ListSection, ListToggleRow, SettingsPage } from '@/shared/ui/list';
import { Screen } from '@/shared/ui/screen';
import { useErrorReports } from '@/shared/services/errorReports/platform';
import { getPluginManager } from '@/shared/services/plugins/platform';
import { getTorrentSettings } from '@/shared/services/torrent/settings';
import { currentVersion } from '@/shared/services/updates/updater';
import { THEMES, useAppTheme } from '@/shared/theme/index';

const MODES = { system: 'System', light: 'Light', dark: 'Dark' };

export default function SettingsScreen() {
  const theme = useAppTheme();
  const reports = useErrorReports();
  const [autoUpdate, setAutoUpdate] = useState(false);
  const [safeMode, setSafeMode] = useState(false);
  const [p2p, setP2p] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void getPluginManager().then(async (manager) => {
        setAutoUpdate(manager.getSettings().autoUpdateEnabled);
        setP2p(getTorrentSettings(manager.store).enabled);
        setSafeMode((await manager.getSafeModeState()).active);
      });
    }, []),
  );

  const toggleAutoUpdate = async (value: boolean) => {
    (await getPluginManager()).setAutoUpdateEnabled(value);
    setAutoUpdate(value);
  };

  const exitSafeMode = async () => {
    await (await getPluginManager()).exitSafeMode();
    setSafeMode(false);
  };

  const themeLabel = THEMES.find(([id]) => id === theme[theme.appearance])?.[1];

  return (
    <Screen title="Settings" back={false}>
      <SettingsPage>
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
