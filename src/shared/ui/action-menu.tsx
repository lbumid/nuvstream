import type { LucideIcon } from 'lucide-react-native';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from './theme';

export type MenuItem = { label: string; icon: LucideIcon; onPress: () => void };

/** A short list of actions that slides up from the bottom. Tapping outside closes it. */
export function ActionMenu({ visible, items, onClose }: { visible: boolean; items: MenuItem[]; onClose: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close menu" onPress={onClose} className="flex-1 justify-end bg-black/60">
        <View className="rounded-t-3xl bg-card pt-2" style={{ paddingBottom: insets.bottom + 8 }}>
          {items.map(({ label, icon: Icon, onPress }) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onPress();
              }}
              className="flex-row items-center gap-3 px-5 py-3.5 active:opacity-70"
            >
              <Icon size={20} color={colors.foreground} />
              <Text className="font-t3-medium text-base text-foreground">{label}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}
