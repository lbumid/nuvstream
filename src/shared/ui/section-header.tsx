import { Text, View } from 'react-native';

import { Pressable } from '@/shared/ui/pressable';

type Props = {
  title: string;
  action?: { label: string; onPress: () => void };
  className?: string;
};

/** The one heading style for a section of a content page. */
export function SectionHeader({ title, action, className = 'mb-3.5' }: Props) {
  return (
    <View className={`flex-row items-center justify-between ${className}`}>
      <View className="mr-2.5 h-5 w-1 rounded-full bg-primary" />
      <Text className="flex-1 font-t3-bold text-lg text-foreground" numberOfLines={1}>
        {title}
      </Text>
      {action ? (
        <Pressable onPress={action.onPress} hitSlop={8} className="px-1 py-0.5 active:opacity-70">
          <Text className="font-t3-medium text-sm text-primary-text">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
