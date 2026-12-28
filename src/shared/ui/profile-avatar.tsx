import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Text, View } from 'react-native';

import { getCharacterAvatar } from '@/shared/services/profiles/avatars';
import { useColors } from '@/shared/theme/index';
import { AVATAR_IMAGES } from '@/shared/ui/avatar-images';
import { CheckIcon, LockIcon } from '@/shared/ui/icons';

type ProfileAvatarProps = {
  avatarId: string;
  size?: number;
  isKids?: boolean;
  isLocked?: boolean;
  selected?: boolean;
  rounded?: 'squircle' | 'circle';
};

export function ProfileAvatar({
  avatarId,
  size = 64,
  isKids = false,
  isLocked = false,
  selected = false,
  rounded = 'squircle',
}: ProfileAvatarProps) {
  const colors = useColors();
  const avatar = getCharacterAvatar(avatarId);
  const radius = rounded === 'circle' ? size / 2 : Math.round(size * 0.28);
  // A selected ring is thicker and carries a check mark, so it does not rely on color.
  const ring = selected ? Math.max(3, Math.round(size * 0.07)) : Math.max(1.5, Math.round(size * 0.035));
  const badge = Math.max(18, Math.round(size * 0.28));

  return (
    <View style={{ width: size, height: size, position: 'relative' }}>
      <LinearGradient
        colors={avatar.ring}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ width: size, height: size, borderRadius: radius, padding: ring }}
      >
        <Image
          source={AVATAR_IMAGES[avatar.id]}
          contentFit="cover"
          accessible={false}
          style={{ flex: 1, borderRadius: Math.max(0, radius - ring) }}
        />
      </LinearGradient>

      {selected && size >= 44 ? (
        <View
          className="absolute items-center justify-center rounded-full border-2 border-screen bg-primary"
          style={{ top: -3, left: -3, width: badge, height: badge }}
        >
          <CheckIcon size={Math.max(10, Math.round(size * 0.16))} color={colors.primaryForeground} />
        </View>
      ) : null}

      {isKids && size >= 44 ? (
        <View
          style={{
            position: 'absolute',
            bottom: -4,
            alignSelf: 'center',
            backgroundColor: '#0284c7',
            paddingHorizontal: 6,
            paddingVertical: 1.5,
            borderRadius: 999,
            borderWidth: 1.5,
            borderColor: '#0a0a0a',
          }}
        >
          <Text style={{ color: '#ffffff', fontSize: Math.max(8, Math.round(size * 0.13)), fontWeight: '700' }}>
            KIDS
          </Text>
        </View>
      ) : null}

      {isLocked && size >= 44 ? (
        <View
          style={{
            position: 'absolute',
            top: -3,
            right: -3,
            width: badge,
            height: badge,
            borderRadius: 999,
            backgroundColor: '#18181b',
            borderWidth: 1.5,
            borderColor: '#3f3f46',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <LockIcon size={Math.max(10, Math.round(size * 0.16))} color="#f4f4f5" />
        </View>
      ) : null}
    </View>
  );
}
