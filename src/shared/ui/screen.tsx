import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Screen background with the top safe area, for screens without a header. */
export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View className={`flex-1 bg-screen ${className}`} style={{ paddingTop: insets.top }}>
      {children}
    </View>
  );
}
