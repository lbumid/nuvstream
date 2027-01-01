import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import { useLayoutStore } from '@/shared/state/use-layout-store';

/**
 * Nuvio's two vibrations: `press` for actions and long presses, `tick` for small steps such as
 * opening a menu, moving a row or typing a PIN digit.
 */
export function haptic(kind: 'press' | 'tick' = 'press'): void {
  // The Settings switch turns every vibration off, not just the new ones.
  if (!useLayoutStore.getState().hapticFeedback) return;
  // An app built before this module was added stays quiet instead of crashing.
  if (!requireOptionalNativeModule('ExpoHaptics')) return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Haptics = require('expo-haptics') as typeof import('expo-haptics');
  if (Platform.OS === 'android') {
    const { Long_Press, Text_Handle_Move } = Haptics.AndroidHaptics;
    void Haptics.performAndroidHapticsAsync(kind === 'press' ? Long_Press : Text_Handle_Move).catch(() => undefined);
  } else void Haptics.selectionAsync().catch(() => undefined);
}
