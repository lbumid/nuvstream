import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { ProfileAvatar } from '@/components/ProfileAvatar';
import { useProfiles } from '@/features/profiles/useProfiles';
import { useColors } from '@/theme';

export function ProfileHeaderButton() {
  const colors = useColors();
  const { activeProfile } = useProfiles();

  return (
    <Pressable
      onPress={() => router.push('/profiles')}
      accessibilityRole="button"
      accessibilityLabel={activeProfile ? `Switch profile, current ${activeProfile.name}` : 'Switch profile'}
      className="mr-3 flex-row items-center gap-2 rounded-full border border-border bg-grouped-card py-1 pl-1 pr-2.5 active:opacity-75"
    >
      <ProfileAvatar
        avatarId={activeProfile?.avatarId ?? 'heisenberg'}
        size={26}
        rounded="circle"
      />
      <Text numberOfLines={1} className="max-w-[92px] font-t3-medium text-xs text-foreground">
        {activeProfile?.name ?? 'Profile'}
      </Text>
      <MaterialIcons name="keyboard-arrow-down" size={16} color={colors.muted} />
    </Pressable>
  );
}
