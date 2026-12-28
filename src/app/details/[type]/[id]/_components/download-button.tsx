import { router } from 'expo-router';
import { Alert, type AlertButton, Pressable, Text } from 'react-native';

import { routes } from '@/shared/navigation/routes';
import { downloadErrorText } from '@/shared/services/downloads/download-error';
import { percent } from '@/shared/services/downloads/library';
import { getDownloadManager } from '@/shared/services/downloads/platform';
import type { DownloadRecord, DownloadStatus } from '@/shared/services/downloads/types';
import { useColors } from '@/shared/theme/index';

import {
  ArrowDownIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CirclePauseIcon,
  ClockIcon,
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

  /** CloudStream's download menu: the actions that fit the download's state. */
  const menu = (item: DownloadRecord) => {
    const remove = () =>
      void getDownloadManager()
        .then((dm) => dm.delete(item.id))
        .then(() => toast(item.status === 'completed' ? 'Download deleted' : 'Download canceled'))
        .catch(fail);
    const running = item.status === 'downloading' || item.status === 'queued';
    // Android shows at most three buttons: left, middle, then the main one on the right.
    const buttons: AlertButton[] = [
      {
        text: 'All downloads',
        onPress: () => router.push(routes.downloads(item.meta?.key ?? item.id)),
      },
      {
        text: running ? 'Cancel' : 'Delete',
        style: 'destructive',
        onPress: () =>
          item.status !== 'completed'
            ? remove()
            : Alert.alert('Delete download', `Delete ${item.title}?`, [
                { text: 'Keep', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: remove },
              ]),
      },
      item.status === 'completed'
        ? { text: 'Play', onPress: () => play(item) }
        : {
            text: running ? 'Pause' : item.status === 'paused' ? 'Resume' : 'Retry',
            onPress: () =>
              void getDownloadManager()
                .then((dm) => (running ? dm.pause(item.id) : dm.resume(item.id)))
                .catch(fail),
          },
    ];
    const reason = item.status === 'failed' && item.error ? downloadErrorText(item.error) : undefined;
    Alert.alert(item.title, reason, buttons, { cancelable: true });
  };

  const press = () => {
    if (!record) return onPick?.();
    // The wide button says "Play download", so it does that; holding it opens the menu.
    if (wide && done) return play(record);
    menu(record);
  };

  return (
    <Pressable
      onPress={press}
      onLongPress={record ? () => menu(record) : undefined}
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
  );
}
