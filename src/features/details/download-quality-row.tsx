import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { getDownloadManager, requestDownloadNotifications } from '@/shared/services/downloads/platform';
import {
  buildAudioOptions,
  buildDownloadQualityOptions,
  type DownloadQualityOption,
} from '@/shared/services/downloads/quality-options';
import type { DownloadRecord } from '@/shared/services/downloads/types';
import type { SourceCacheSnapshot } from '@/shared/services/sources/source-cache';
import { useColors } from '@/shared/theme/index';
import { OptionPickerDialog } from '@/shared/ui/dialogs';
import { ChevronDownIcon, DownloadIcon, GlobeIcon, SlidersHorizontalIcon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';
import { toast } from '@/shared/ui/toast';

import { DownloadButton } from './download-button';
import type { PlayTarget } from './use-source-picker';

type Props = {
  target: PlayTarget;
  /** Label shown beside the icon when not downloaded yet (e.g. "Download" or "Download S1 E1"). */
  label?: string;
  record: DownloadRecord | null;
  onPlayDownload: (record: DownloadRecord) => Promise<void>;
  sourcesState: SourceCacheSnapshot | null;
  onRetry: () => void;
};

/**
 * Shown directly after the Play row on details pages.
 * Offers two side-by-side dropdowns (Audio and Quality) filtered to usable download sizes,
 * with a one-tap Download button for the selected option.
 */
export function DownloadQualityRow({
  target,
  label = 'Download',
  record,
  onPlayDownload,
  sourcesState,
  onRetry,
}: Props) {
  const colors = useColors();
  const [selectedAudio, setSelectedAudio] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<'audio' | 'quality' | null>(null);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);

  const audioOptions = useMemo(
    () => (sourcesState ? buildAudioOptions(sourcesState.sources) : []),
    [sourcesState],
  );
  const activeAudio =
    selectedAudio && audioOptions.includes(selectedAudio) ? selectedAudio : (audioOptions[0] ?? null);

  const options = useMemo(
    () =>
      sourcesState
        ? buildDownloadQualityOptions(
            sourcesState.sources,
            sourcesState.latencies,
            audioOptions.length > 1 ? activeAudio : null,
          )
        : [],
    [sourcesState, audioOptions.length, activeAudio],
  );

  const selectedOption: DownloadQualityOption | null =
    options.find((o) => o.key === selectedKey) ?? options[0] ?? null;

  if (record) {
    return (
      <View className="mt-3 w-full max-w-[420px] self-center px-4">
        <DownloadButton wide record={record} onPlay={onPlayDownload} />
      </View>
    );
  }

  const fetching = !sourcesState || sourcesState.status === 'idle' || sourcesState.status === 'fetching';

  const startDownload = async (option: DownloadQualityOption) => {
    if (addingRef.current) return;
    addingRef.current = true;
    setAdding(true);
    try {
      const manager = await getDownloadManager();
      await requestDownloadNotifications();
      await manager.enqueue(target.heading, option.source, target.ref, target.meta);
      toast(`Download started (${option.label})`);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  };

  if (options.length === 0) {
    return (
      <View className="mt-3 w-full max-w-[420px] self-center px-4">
        {fetching ? (
          <View className="flex-row items-center justify-center gap-2 rounded-full border border-border bg-secondary py-2.5 px-4">
            <ActivityIndicator size="small" color={colors.primary} />
            <Text className="font-t3-medium text-sm text-foreground-muted">Finding download qualities…</Text>
          </View>
        ) : (
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            accessibilityLabel="Retry finding downloads"
            className="flex-row items-center justify-center gap-2 rounded-full border border-border bg-secondary py-2.5 px-4 active:opacity-70"
          >
            <DownloadIcon size={16} color={colors.muted} />
            <Text className="font-t3-medium text-sm text-foreground-muted">No downloads available · Tap to retry</Text>
          </Pressable>
        )}
      </View>
    );
  }

  const qualityDisplay = selectedOption
    ? [selectedOption.label, selectedOption.detail].filter(Boolean).join(' · ')
    : 'Select';
  const audioDisplay = activeAudio ?? 'Default';

  return (
    <View className="mt-3 w-full max-w-[420px] gap-2.5 self-center px-4">
      <View className="flex-row gap-2.5">
        <Pressable
          onPress={() => setOpenMenu('audio')}
          accessibilityRole="button"
          accessibilityLabel={`Audio: ${audioDisplay}`}
          className="flex-1 flex-row items-center gap-2.5 rounded-2xl border border-border bg-grouped-card px-3 py-2.5 active:opacity-75"
        >
          <GlobeIcon size={16} color={colors.primary} />
          <View className="min-w-0 flex-1">
            <Text className="font-t3-regular text-[11px] text-foreground-muted" numberOfLines={1}>
              Audio
            </Text>
            <Text className="font-t3-bold text-xs text-foreground" numberOfLines={1}>
              {audioDisplay}
            </Text>
          </View>
          <ChevronDownIcon size={15} color={colors.muted} />
        </Pressable>

        <Pressable
          onPress={() => setOpenMenu('quality')}
          accessibilityRole="button"
          accessibilityLabel={`Quality (${options.length}): ${qualityDisplay}`}
          style={{ borderColor: openMenu === 'quality' ? colors.primary : colors.border }}
          className="flex-[1.35] flex-row items-center gap-2.5 rounded-2xl border bg-grouped-card px-3 py-2.5 active:opacity-75"
        >
          <SlidersHorizontalIcon size={16} color={colors.primary} />
          <View className="min-w-0 flex-1">
            <Text className="font-t3-regular text-[11px] text-foreground-muted" numberOfLines={1}>
              {`Quality (${options.length})${fetching ? '…' : ''}`}
            </Text>
            <Text className="font-t3-bold text-xs text-foreground" numberOfLines={1}>
              {qualityDisplay}
            </Text>
          </View>
          <ChevronDownIcon size={15} color={colors.muted} />
        </Pressable>
      </View>

      <Pressable
        disabled={adding || !selectedOption}
        onPress={() => selectedOption && void startDownload(selectedOption)}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${qualityDisplay}`}
        className={`flex-row items-center justify-center gap-2 rounded-full border border-border bg-secondary py-2.5 px-4 active:opacity-75 ${
          adding ? 'opacity-60' : ''
        }`}
      >
        {adding ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <DownloadIcon size={16} color={colors.foreground} />
        )}
        <Text className="font-t3-medium text-sm text-foreground" numberOfLines={1}>
          {selectedOption ? `${label} · ${selectedOption.label}` : label}
        </Text>
      </Pressable>

      <OptionPickerDialog
        visible={openMenu === 'audio'}
        title="Audio"
        selected={activeAudio ?? undefined}
        options={audioOptions.map((audio) => ({
          value: audio,
          label: audio,
          onPress: () => {
            setSelectedAudio(audio);
            setSelectedKey(null);
            setOpenMenu(null);
          },
        }))}
        onClose={() => setOpenMenu(null)}
      />

      <OptionPickerDialog
        visible={openMenu === 'quality'}
        title={`Quality (${options.length})`}
        selected={selectedOption?.key}
        options={options.map((option) => ({
          value: option.key,
          label: [option.label, option.detail].filter(Boolean).join(' · '),
          onPress: () => {
            setSelectedKey(option.key);
            setOpenMenu(null);
          },
        }))}
        onClose={() => setOpenMenu(null)}
      />
    </View>
  );
}
