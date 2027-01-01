import { BottomSheet, BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { usePathname } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, LayoutAnimation, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAllDownloads } from '@/shared/services/downloads/use-downloads';
import { type UpdateBannerModel, getUpdateBannerModel } from '@/shared/services/updates/banner';
import type { AppUpdate } from '@/shared/services/updates/releases';
import {
  canUpdate,
  checkForUpdate,
  closeChangelog,
  currentVersion,
  dismissUpdate,
  installUpdate,
  openChangelog,
  setAutoCheck,
  setChannel,
  useUpdater,
} from '@/shared/services/updates/updater';
import { useAppTheme, useColors } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

import { Button, Notice, SegmentedControl } from './controls';
import { DownloadIcon, InfoIcon, XIcon } from './icons';
import { ThemedSwitch } from './themed-switch';

function ChangelogSheet({ update, onClose }: { update: AppUpdate; onClose: () => void }) {
  const colors = useColors();
  return (
    <BottomSheet
      snapPoints={['50%', '90%']}
      enableDynamicSizing={false}
      enablePanDownToClose
      onClose={onClose}
      backgroundStyle={{ backgroundColor: colors.card }}
    >
      <BottomSheetScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 12 }}>
        <View className="flex-row items-center gap-3">
          <View className="flex-1 gap-0.5">
            <Text className="font-t3-bold text-lg text-foreground">Changelog</Text>
            <Text className="font-t3-regular text-sm text-foreground-muted" numberOfLines={1}>
              {`Nuvstream ${update.version}`}
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close changelog"
            hitSlop={8}
            className="h-9 w-9 items-center justify-center rounded-full active:opacity-60"
          >
            <XIcon size={20} color={colors.foreground} />
          </Pressable>
        </View>
        <View className="h-px bg-border" />
        <Text className="font-t3-regular text-sm leading-5 text-foreground">
          {update.notes || 'No release notes.'}
        </Text>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

function AppUpdateBanner({
  update,
  model,
  topInset,
}: {
  update: AppUpdate;
  model: UpdateBannerModel;
  topInset: number;
}) {
  const colors = useColors();
  const { appearance } = useAppTheme();
  const [fill] = useState(() => new Animated.Value(model.progress));

  useEffect(() => {
    Animated.timing(fill, {
      toValue: model.progress,
      duration: 180,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [fill, model.progress]);

  const fillStyle = {
    transform: [{ scaleX: fill }],
    transformOrigin: 'left' as const,
  };

  return (
    <View
      className="overflow-hidden bg-header"
      style={{ paddingTop: topInset }}
      accessibilityRole={model.isDownloading ? 'progressbar' : undefined}
      accessibilityValue={
        model.isDownloading && model.progress > 0
          ? { min: 0, max: 100, now: Math.round(model.progress * 100) }
          : undefined
      }
    >
      {/* Background progress fill spanning the full topbar height, including the status bar. */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          fillStyle,
          { backgroundColor: colors.primary, opacity: appearance === 'dark' ? 0.3 : 0.18 },
        ]}
      />
      <View className="min-h-16 flex-row items-center gap-2 px-4 py-2">
        <DownloadIcon size={22} color={colors.headerForeground} />
        <View className="flex-1 gap-0.5">
          <Text className="font-t3-bold text-sm text-header-foreground" numberOfLines={1}>
            {model.title}
          </Text>
          <Text
            className={`font-t3-regular text-xs ${
              model.isError
                ? 'text-danger-foreground'
                : model.isDownloading
                  ? 'text-header-foreground'
                  : 'text-foreground-muted'
            }`}
            numberOfLines={2}
          >
            {model.subtitle}
          </Text>
        </View>
        <Pressable
          onPress={openChangelog}
          disabled={!model.hasNotes}
          accessibilityRole="button"
          accessibilityLabel="Release notes"
          accessibilityState={{ disabled: !model.hasNotes }}
          hitSlop={4}
          className={`h-10 w-10 items-center justify-center rounded-full active:opacity-60 ${
            model.hasNotes ? '' : 'opacity-35'
          }`}
        >
          <InfoIcon size={20} color={colors.headerForeground} />
        </Pressable>
        {model.showAction ? (
          <Button label={model.actionLabel} onPress={() => void installUpdate(update)} />
        ) : null}
        {model.showClose ? (
          <Pressable
            onPress={() => void dismissUpdate(update.version)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss update"
            hitSlop={4}
            className="h-10 w-10 items-center justify-center rounded-full active:opacity-60"
          >
            <XIcon size={20} color={colors.headerForeground} />
          </Pressable>
        ) : null}
      </View>
      <View className="h-px bg-border" />
      <Animated.View
        pointerEvents="none"
        style={[
          { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, backgroundColor: colors.primary },
          fillStyle,
        ]}
      />
    </View>
  );
}

/** Wraps app content so an available update pushes screens down from the top bar, like Nuvio. */
export function AppUpdateHost({ children }: { children: ReactNode }) {
  const state = useUpdater();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const update = state.settings?.found ?? null;
  const inPlayer = pathname === '/player' || pathname.startsWith('/player/');

  const model = getUpdateBannerModel({
    canUpdate,
    inPlayer,
    update,
    dismissed: state.settings?.dismissed ?? null,
    downloading: state.downloading,
    progress: state.progress,
    downloadedVersion: state.downloadedVersion,
    error: state.error,
  });

  const visible = model !== null;
  const prevVisible = useRef(visible);
  useEffect(() => {
    if (prevVisible.current !== visible) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      prevVisible.current = visible;
    }
  }, [visible]);

  const contentInsets = useMemo(() => (visible ? { ...insets, top: 0 } : insets), [insets, visible]);

  return (
    <View className="flex-1 bg-header">
      {update && model ? (
        <AppUpdateBanner key={update.version} update={update} model={model} topInset={insets.top} />
      ) : null}
      <SafeAreaInsetsContext.Provider value={contentInsets}>
        <View className="flex-1">{children}</View>
      </SafeAreaInsetsContext.Provider>
      {state.changelogOpen && update ? <ChangelogSheet update={update} onClose={closeChangelog} /> : null}
    </View>
  );
}

/** The version, channel and update check in Settings. */
export function UpdatesSection() {
  const { settings, checking, downloading, progress, downloadedVersion, error } = useUpdater();
  const activeDownloads = useAllDownloads().some((d) => d.status === 'downloading' || d.status === 'queued');

  if (!canUpdate || !settings) {
    return (
      <Text className="font-t3-regular text-sm text-foreground-muted">
        {`Version ${currentVersion}${canUpdate ? '' : '. Development builds do not update themselves.'}`}
      </Text>
    );
  }

  const { found, channel } = settings;
  const aheadOfStable = channel === 'stable' && currentVersion.includes('-beta.');
  const isReady = found !== null && !downloading && downloadedVersion === found.version;
  const pct = progress === null ? null : Math.min(100, Math.max(0, Math.floor(progress * 100)));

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
        <ThemedSwitch
          value={settings.autoCheck}
          accessibilityLabel="Check for app updates automatically"
          onValueChange={(value) => void setAutoCheck(value)}
        />
      </View>
      {found && activeDownloads ? (
        <Notice tone="info" text="Installing closes the app. Your downloads continue when you open it again." />
      ) : null}
      {error ? <Notice text={error} /> : null}
      {found ? (
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button
              label={
                downloading
                  ? pct !== null
                    ? `Downloading ${pct}%`
                    : 'Preparing…'
                  : isReady
                    ? `Install ${found.version}`
                    : error
                      ? 'Retry update'
                      : `Update to ${found.version}`
              }
              disabled={downloading}
              onPress={() => void installUpdate(found)}
            />
          </View>
          <Button label="Changelog" variant="secondary" onPress={openChangelog} />
        </View>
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
    </View>
  );
}
