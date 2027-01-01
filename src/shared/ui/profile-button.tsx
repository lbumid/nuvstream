import { router } from 'expo-router';

import { DEFAULT_AVATAR_ID } from '@/shared/services/profiles/avatars';
import { useProfiles } from '@/shared/services/profiles/use-profiles';
import { ProfileAvatar } from '@/shared/ui/profile-avatar';
import { Pressable } from '@/shared/ui/pressable';

/** Just the active profile's round avatar, like CloudStream's header button. */
export function ProfileHeaderButton() {
  const { activeProfile } = useProfiles();

  return (
    <Pressable
      onPress={() => router.push('/profiles')}
      accessibilityRole="button"
      accessibilityLabel={activeProfile ? `Switch profile, current ${activeProfile.name}` : 'Switch profile'}
      hitSlop={6}
      className="rounded-full active:opacity-75"
    >
      <ProfileAvatar
        avatarId={activeProfile?.avatarId ?? DEFAULT_AVATAR_ID}
        size={38}
        rounded="circle"
      />
    </Pressable>
  );
}
