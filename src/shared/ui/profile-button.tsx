import { ChevronDownIcon } from '@/shared/ui/icons';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { ProfileAvatar } from '@/shared/ui/profile-avatar';
import { DEFAULT_AVATAR_ID } from '@/shared/services/profiles/avatars';
import { useProfiles } from '@/shared/services/profiles/use-profiles';
import { useColors } from '@/shared/theme/index';

export function ProfileHeaderButton() {
  const colors = useColors();
  const { activeProfile } = useProfiles();

  return (
    <Pressable
      onPress={() => router.push('/profiles')}
      accessibilityRole="button"
      accessibilityLabel={activeProfile ? `Switch profile, current ${activeProfile.name}` : 'Switch profile'}
      className="flex-row items-center gap-2 rounded-full border border-border bg-grouped-card py-1 pl-1 pr-2.5 active:opacity-75"
    >
      <ProfileAvatar
        avatarId={activeProfile?.avatarId ?? DEFAULT_AVATAR_ID}
        size={26}
        rounded="circle"
      />
      <Text numberOfLines={1} className="max-w-[92px] font-t3-medium text-xs text-foreground">
        {activeProfile?.name ?? 'Profile'}
      </Text>
      <ChevronDownIcon size={16} color={colors.muted} />
    </Pressable>
  );
}
