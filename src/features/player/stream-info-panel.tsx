import { ScrollView, Text, View } from 'react-native';

import { XIcon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';
import { IconButton } from './parts';

export type InfoSection = { title: string; rows: [string, string | null | undefined][] };

/** What is playing: source, video, audio and subtitle details. Unknown values are left out. */
export function StreamInfoPanel(props: { sections: InfoSection[]; onClose(): void }) {
  return (
    <View className="absolute inset-0 flex-row">
      <Pressable className="flex-1" onPress={props.onClose} accessibilityLabel="Close panel" />
      <View className="w-1/2 bg-black/90 p-4" style={{ maxWidth: 520, minWidth: 260 }}>
        <View className="flex-row items-center">
          <Text className="flex-1 font-t3-bold text-lg text-white">Stream info</Text>
          <IconButton icon={XIcon} label="Close" onPress={props.onClose} />
        </View>
        <ScrollView contentContainerStyle={{ gap: 14, paddingVertical: 8 }}>
          {props.sections.map((section) => {
            const rows = section.rows.filter(([, value]) => value);
            return rows.length === 0 ? null : (
              <View key={section.title} className="gap-1">
                <Text className="font-t3-bold text-sm text-white">{section.title}</Text>
                {rows.map(([label, value]) => (
                  <View key={label} className="flex-row gap-3">
                    <Text className="w-24 font-t3-regular text-xs text-white/60">{label}</Text>
                    <Text className="flex-1 font-t3-regular text-xs text-white">{value}</Text>
                  </View>
                ))}
              </View>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}
