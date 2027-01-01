import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { View } from 'react-native';

import { CHARACTER_AVATARS, getCharacterAvatar } from '@/shared/services/profiles/avatars';
import { useColors } from '@/shared/theme/index';
import { AVATAR_IMAGES } from '@/shared/ui/avatar-images';
import { Pressable } from '@/shared/ui/pressable';

type AvatarPickerProps = {
  /** The stored ID, which may be an old or unknown one. */
  value: string;
  onChange: (avatarId: string) => void;
};

const SPACING = 10;
const MIN_AVATAR_SIZE = 58;

/** Nuvio-style responsive circular avatar grid; selected avatar carries a crisp primary ring. */
export function AvatarPicker({ value, onChange }: AvatarPickerProps) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const shownId = getCharacterAvatar(value).id;
  const columns = width > 0 ? Math.max(1, Math.floor((width + SPACING) / (MIN_AVATAR_SIZE + SPACING))) : 4;
  const size = width > 0 ? Math.floor((width - SPACING * (columns - 1)) / columns) : MIN_AVATAR_SIZE;

  const rows: (typeof CHARACTER_AVATARS)[number][][] = [];
  for (let i = 0; i < CHARACTER_AVATARS.length; i += columns) {
    rows.push(CHARACTER_AVATARS.slice(i, i + columns));
  }

  return (
    <View
      accessibilityRole="radiogroup"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ gap: SPACING }}
    >
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} className="flex-row" style={{ gap: SPACING }}>
          {row.map((item) => {
            const selected = item.id === shownId;
            return (
              <Pressable
                key={item.id}
                onPress={() => onChange(item.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected, checked: selected }}
                accessibilityLabel={`${item.name}, ${item.description}`}
                style={{
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  borderWidth: selected ? 3 : 1,
                  borderColor: selected ? colors.primary : colors.border,
                  overflow: 'hidden',
                }}
                className="active:opacity-75"
              >
                <LinearGradient
                  colors={item.ring}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ flex: 1 }}
                >
                  <Image
                    source={AVATAR_IMAGES[item.id]}
                    contentFit="cover"
                    accessible={false}
                    style={{ width: '100%', height: '100%' }}
                  />
                </LinearGradient>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
