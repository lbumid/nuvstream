import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';

import { haptic } from '@/shared/ui/haptics';
import { routes } from '@/shared/navigation/routes';
import { downloadErrorText } from '@/shared/services/downloads/download-error';
import { percent } from '@/shared/services/downloads/library';
import { getDownloadManager } from '@/shared/services/downloads/platform';
import type { DownloadRecord, DownloadStatus } from '@/shared/services/downloads/types';
import { useColors } from '@/shared/theme/index';
import { type DialogOption, InfoDialog, OptionPickerDialog } from '@/shared/ui/dialogs';

import {
  ArrowDownIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CirclePauseIcon,
  ClockIcon,
  DeleteIcon,
  DownloadIcon,
  type Icon,
  LoaderIcon,
  PauseIcon,
} from '@/shared/ui/icons';
import { ProgressRing } from '@/shared/ui/download-progress';
import { toast } from '@/shared/ui/toast';

type Props = {
  record: DownloadRecord | null;
  onPlay: (record: DownloadRecord) => Promise<void>;
  /** Shown when there is no download yet. */
  onPick?: () => void;
  wide?: boolean;
};

const ICONS: Record<DownloadStatus, Icon> = {
  queued: ClockIcon,
  downloading: LoaderIcon,
  paused: CirclePauseIcon,
  completed: CircleCheckIcon,
  failed: CircleAlertIcon,
  canceled: CircleAlertIcon,
};

const fail = (err: unknown) => toast(err instanceof Error ? err.message : String(err));

/** The state of one movie's or episode's download, and the next thing to do with it. */
export function DownloadButton({ record, onPlay, onPick, wide }: Props) {
  const colors = useColors();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!record && !onPick) return null;

  const done = record?.status === 'completed';
  const pct = record ? percent(record) : null;
  const StatusIcon = record ? ICONS[record.status] : DownloadIcon;
  const ring = pct !== null && (record?.status === 'downloading' || record?.status === 'paused');
  const RingIcon = record?.status === 'paused' ? PauseIcon : ArrowDownIcon;
  const label = !record
    ? 'Download'
    : done
      ? 'Play download'
      : record.status === 'downloading' && pct !== null
        ? `${pct}%`
        : record.status.charAt(0).toUpperCase() + record.status.slice(1);

  const play = (item: DownloadRecord) => void onPlay(item).catch(fail);

  const remove = (item: DownloadRecord) =>
    void getDownloadManager()
      .then((dm) => dm.delete(item.id))
      .then(() => toast(item.status === 'completed' ? 'Download deleted' : 'Download canceled'))
      .catch(fail);

  const optionsFor = (item: DownloadRecord): DialogOption[] => {
    const running = item.status === 'downloading' || item.status === 'queued';
    return [
      item.status === 'completed'
        ? { value: 'play', label: 'Play', tone: 'primary', onPress: () => play(item) }
        : {
            value: 'toggle',
            label: running ? 'Pause' : item.status === 'paused' ? 'Resume' : 'Retry',
            tone: 'primary',
            onPress: () =>
              void getDownloadManager()
                .then((dm) => (running ? dm.pause(item.id) : dm.resume(item.id)))
                .catch(fail),
          },
      {
        value: 'all',
        label: 'All downloads',
        onPress: () => router.push(routes.downloads(item.meta?.key ?? item.id)),
      },
      {
        value: 'remove',
        label: running ? 'Cancel download' : 'Delete',
        tone: 'danger',
        onPress: () => {
          if (item.status !== 'completed') remove(item);
          else setConfirmDelete(true);
        },
      },
    ];
  };

  const press = () => {
    if (!record) return onPick?.();
    // The wide button says "Play download", so it does that; holding it opens the menu.
    if (wide && done) return play(record);
    setMenuOpen(true);
  };

  return (
    <>
      <Pressable
        onPress={() => {
          haptic();
          press();
        }}
        onLongPress={
          record
            ? () => {
                haptic();
                setMenuOpen(true);
              }
            : undefined
        }
        accessibilityRole="button"
        accessibilityLabel={label}
        className={`items-center justify-center active:opacity-60 ${wide ? 'flex-row gap-2 rounded-full border border-border bg-secondary py-2.5' : 'min-w-12 py-1'}`}
      >
        {ring ? (
          <ProgressRing value={pct / 100} size={wide ? 24 : 28} color={record?.status === 'downloading' ? colors.primary : colors.muted}>
            <RingIcon size={wide ? 12 : 14} color={colors.muted} />
          </ProgressRing>
        ) : (
          <StatusIcon size={wide ? 18 : 22} color={done ? colors.primary : colors.muted} />
        )}
        {wide || record ? (
          <Text className={`font-t3-medium ${wide ? 'text-sm text-foreground' : 'text-xs text-foreground-muted'}`}>
            {!wide && done ? 'Saved' : label}
          </Text>
        ) : null}
      </Pressable>
      {record ? (
        <>
          <OptionPickerDialog
            visible={menuOpen}
            title={record.title}
            message={record.status === 'failed' && record.error ? downloadErrorText(record.error) : undefined}
            options={optionsFor(record)}
            onClose={() => setMenuOpen(false)}
          />
          <InfoDialog
            visible={confirmDelete}
            title="Delete download"
            icon={DeleteIcon}
            paragraphs={[`Delete "${record.title}" from this device?`]}
            cancelAction={{ label: 'Keep', onPress: () => setConfirmDelete(false) }}
            confirmAction={{
              label: 'Delete',
              tone: 'danger',
              onPress: () => {
                setConfirmDelete(false);
                remove(record);
              },
            }}
            onClose={() => setConfirmDelete(false)}
          />
        </>
      ) : null}
    </>
  );
}
