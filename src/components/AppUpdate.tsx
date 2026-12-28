import BottomSheet, { BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { useDownloads } from '@/features/downloads/useDownloads';
import type { AppUpdate } from '@/features/updates/releases';
import {
  canUpdate,
  checkForUpdate,
  currentVersion,
  dismissUpdate,
  installUpdate,
  setAutoCheck,
  setChannel,
  useUpdater,
} from '@/features/updates/updater';
import { useColors } from '@/theme';

import { Button, Notice, SegmentedControl } from './ui';

function UpdateSheet({ update, onClose }: { update: AppUpdate; onClose: () => void }) {
  const colors = useColors();
  const { progress, error } = useUpdater();
  const downloading = useDownloads().some((d) => d.status === 'downloading' || d.status === 'queued');
  return (
    <BottomSheet
      snapPoints={['60%', '92%']}
      enableDynamicSizing={false}
      enablePanDownToClose
      onClose={onClose}
      backgroundStyle={{ backgroundColor: colors.card }}
    >
      <BottomSheetScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 12 }}>
        <Text className="font-t3-bold text-lg text-foreground">{`Nuvstream ${update.version}`}</Text>
        <Text className="font-t3-regular text-sm text-foreground-muted">
          {`You have ${currentVersion} · ${Math.round(update.apkSize / 1024 / 1024)} MB`}
        </Text>
        {downloading ? (
          <Notice tone="info" text="Installing closes the app. Your downloads continue when you open it again." />
        ) : null}
        {error ? <Notice text={error} /> : null}
        <Button
          label={progress === null ? 'Download and install' : `Downloading ${Math.round(progress * 100)}%`}
          disabled={progress !== null}
          onPress={() => void installUpdate(update)}
        />
        <Text className="font-t3-regular text-sm leading-5 text-foreground">
          {update.notes || 'No release notes.'}
        </Text>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

/** Shown on Home when a newer version is out. */
export function UpdateCard() {
  const { settings } = useUpdater();
  const [open, setOpen] = useState(false);
  const update = settings?.found;
  if (!update || (settings.dismissed === update.version && !open)) return null;
  return (
    <>
      <View className="flex-row items-center gap-2 rounded-[22px] bg-grouped-card p-3 pl-4">
        <Text className="flex-1 font-t3-medium text-sm text-foreground">{`Version ${update.version} is available`}</Text>
        <Button label="Later" variant="plain" onPress={() => void dismissUpdate(update.version)} />
        <Button label="View" onPress={() => setOpen(true)} />
      </View>
      {open ? <UpdateSheet update={update} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** The version, channel and update check in Settings. */
export function UpdatesSection() {
  const colors = useColors();
  const { settings, checking, error } = useUpdater();
  const [open, setOpen] = useState(false);

  if (!canUpdate || !settings) {
    return (
      <Text className="font-t3-regular text-sm text-foreground-muted">
        {`Version ${currentVersion}${canUpdate ? '' : '. Development builds do not update themselves.'}`}
      </Text>
    );
  }

  const { found, channel } = settings;
  const aheadOfStable = channel === 'stable' && currentVersion.includes('-beta.');
  return (
    <View className="gap-3">
      <Text className="font-t3-medium text-base text-foreground">{`Version ${currentVersion}`}</Text>
      <SegmentedControl
        options={[['stable', 'Stable'], ['beta', 'Beta']]}
        value={channel}
        onChange={(value) => void setChannel(value)}
      />
      <Text className="font-t3-regular text-sm text-foreground-muted">
        {channel === 'beta'
          ? 'Beta gets new features first and may have bugs.'
          : aheadOfStable
            ? 'You keep this beta until a newer stable version is out.'
            : 'Stable gets tested releases only.'}
      </Text>
      <View className="flex-row items-center gap-3">
        <Text className="flex-1 font-t3-medium text-base text-foreground">Check automatically</Text>
        <Switch
          value={settings.autoCheck}
          accessibilityLabel="Check for app updates automatically"
          trackColor={{ true: colors.primary }}
          thumbColor="#ffffff"
          onValueChange={(value) => void setAutoCheck(value)}
        />
      </View>
      {error && !open ? <Notice text={error} /> : null}
      {found ? (
        <Button label={`Update to ${found.version}`} onPress={() => setOpen(true)} />
      ) : (
        <Button
          label={checking ? 'Checking…' : 'Check now'}
          variant="secondary"
          disabled={checking}
          onPress={() => void checkForUpdate(true)}
        />
      )}
      {!found && !checking && !error && settings.lastCheckedAt > 0 ? (
        <Text className="font-t3-regular text-sm text-foreground-muted">No newer version found.</Text>
      ) : null}
      {found && open ? <UpdateSheet update={found} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}
