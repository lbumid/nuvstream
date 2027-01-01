import type { ReactNode } from 'react';
import { Modal, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { XIcon } from '@/shared/ui/icons';
import { useColors } from '@/shared/theme/index';
import { Pressable } from '@/shared/ui/pressable';

/** A full-screen overlay with a title bar and a close button. */
export function FullScreenModal({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-screen" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
          <Text className="font-t3-bold text-base text-foreground">{title}</Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={8}
            className="h-9 w-9 items-center justify-center rounded-full bg-grouped-card active:opacity-70"
          >
            <XIcon size={20} color={colors.foreground} />
          </Pressable>
        </View>
        {children}
      </View>
    </Modal>
  );
}
