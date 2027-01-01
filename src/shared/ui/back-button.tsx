import { router } from 'expo-router';

import { ChevronLeftIcon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';

/** The round back button used on the details page. Floats over imagery, so it stays dark translucent. */
export function BackButton({ onPress = () => router.back() }: { onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Back"
      className="h-10 w-10 items-center justify-center rounded-full bg-black/45 active:opacity-80"
    >
      <ChevronLeftIcon size={22} color="#ffffff" />
    </Pressable>
  );
}
