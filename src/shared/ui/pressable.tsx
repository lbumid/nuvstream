import { type ComponentRef, forwardRef } from 'react';
import { type GestureResponderEvent, Pressable as NativePressable, type PressableProps } from 'react-native';

import { haptic } from './haptics';

/**
 * React Native's Pressable with a light tick on every tap, so each button, row and switch
 * answers the finger. Long presses keep their own `haptic()` call in the handler.
 * Honours the Settings toggle through `haptic()`.
 */
export const Pressable = forwardRef<ComponentRef<typeof NativePressable>, PressableProps>(function Pressable(
  { onPress, ...props },
  ref,
) {
  return (
    <NativePressable
      ref={ref}
      {...props}
      // Without an onPress, a tap is not an action, so it stays silent.
      onPress={
        onPress
          ? (event: GestureResponderEvent) => {
              haptic('tick');
              onPress(event);
            }
          : undefined
      }
    />
  );
});
