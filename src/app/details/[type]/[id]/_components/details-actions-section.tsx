import { type ReactNode, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { BookmarkIcon, type Icon, MoreHorizontalIcon, PlayIcon } from '@/shared/ui/icons';
import { ActionMenu, type MenuItem } from '@/shared/ui/action-menu';
import { useColors } from '@/shared/theme/index';

type Props = {
  onPlay: () => void;
  favorite?: { saved: boolean; toggle: () => void };
  /** Less common actions, kept behind the "more" button. */
  menu?: MenuItem[];
  /** The movie's download button, placed after Play. */
  download?: ReactNode;
};

function IconAction({
  label,
  icon: ActionIcon,
  onPress,
  active,
}: {
  label: string;
  icon: Icon;
  onPress: () => void;
  active?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      className={`h-12 w-12 items-center justify-center rounded-full active:opacity-70 ${active ? 'bg-update' : 'bg-grouped-card'}`}
    >
      <ActionIcon size={21} color={active ? colors.primary : colors.foreground} fill={active ? colors.primary : 'none'} />
    </Pressable>
  );
}

export function DetailsActionsSection({ onPlay, favorite, menu = [], download }: Props) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View className="mt-4 flex-row items-center gap-2.5 px-4">
      <Pressable
        onPress={onPlay}
        accessibilityRole="button"
        accessibilityLabel="Play"
        className="h-12 flex-1 flex-row items-center justify-center gap-2 rounded-full bg-foreground active:opacity-80"
      >
        <PlayIcon size={18} color={colors.screen} fill={colors.screen} />
        <Text className="font-t3-bold text-base text-screen">Play</Text>
      </Pressable>
      {download}
      {favorite ? (
        <IconAction
          label={favorite.saved ? 'Remove from favorites' : 'Add to favorites'}
          icon={BookmarkIcon}
          active={favorite.saved}
          onPress={favorite.toggle}
        />
      ) : null}
      {menu.length > 0 ? (
        <>
          <IconAction label="More actions" icon={MoreHorizontalIcon} onPress={() => setOpen(true)} />
          <ActionMenu visible={open} items={menu} onClose={() => setOpen(false)} />
        </>
      ) : null}
    </View>
  );
}
