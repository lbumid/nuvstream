import { Bookmark, type LucideIcon, MoreHorizontal, Play } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ActionMenu, type MenuItem } from '@/shared/ui/action-menu';
import { useColors } from '@/shared/ui/theme';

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
  icon: Icon,
  onPress,
  active,
}: {
  label: string;
  icon: LucideIcon;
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
      <Icon size={21} color={active ? colors.primary : colors.foreground} fill={active ? colors.primary : 'none'} />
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
        <Play size={18} color={colors.screen} fill={colors.screen} />
        <Text className="font-t3-bold text-base text-screen">Play</Text>
      </Pressable>
      {download}
      {favorite ? (
        <IconAction
          label={favorite.saved ? 'Remove from favorites' : 'Add to favorites'}
          icon={Bookmark}
          active={favorite.saved}
          onPress={favorite.toggle}
        />
      ) : null}
      {menu.length > 0 ? (
        <>
          <IconAction label="More actions" icon={MoreHorizontal} onPress={() => setOpen(true)} />
          <ActionMenu visible={open} items={menu} onClose={() => setOpen(false)} />
        </>
      ) : null}
    </View>
  );
}
