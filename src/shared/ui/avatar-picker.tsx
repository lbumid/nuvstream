import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { CHARACTER_AVATARS, getCharacterAvatar } from '@/shared/services/profiles/avatars';
import { ProfileAvatar } from '@/shared/ui/profile-avatar';

type AvatarPickerProps = {
  /** The stored ID, which may be an old or unknown one. */
  value: string;
  onChange: (avatarId: string) => void;
};

/** Every avatar as a radio button, three to a row, or five on a wide screen. */
export function AvatarPicker({ value, onChange }: AvatarPickerProps) {
  const { width } = useWindowDimensions();
  const columns = width >= 600 ? 5 : 3;
  const shownId = getCharacterAvatar(value).id;

  return (
    <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-y-2">
      {CHARACTER_AVATARS.map((item) => {
        const selected = item.id === shownId;
        return (
          <Pressable
            key={item.id}
            onPress={() => onChange(item.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected, checked: selected }}
            accessibilityLabel={`${item.name}, ${item.description}`}
            style={{ width: `${100 / columns}%` }}
            className="items-center gap-1.5 py-2 active:opacity-75"
          >
            <ProfileAvatar avatarId={item.id} size={80} selected={selected} />
            <Text numberOfLines={2} className="text-center font-t3-medium text-xs text-foreground">
              {item.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
