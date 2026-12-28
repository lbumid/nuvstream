import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

type IconName = ComponentProps<typeof MaterialIcons>['name'];

export function IconButton(props: { icon: IconName; label: string; size?: number; onPress(): void; children?: ReactNode }) {
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      className="h-14 min-w-14 items-center justify-center rounded-full active:bg-white/20"
    >
      {props.children ?? <MaterialIcons name={props.icon} size={props.size ?? 28} color="#ffffff" />}
    </Pressable>
  );
}

export function ActionButton(props: { icon: IconName; label: string; onPress(): void; onLongPress?(): void }) {
  return (
    <Pressable
      onPress={props.onPress}
      onLongPress={props.onLongPress}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      className="flex-row items-center gap-1.5 rounded-full px-3 py-2 active:bg-white/20"
    >
      <MaterialIcons name={props.icon} size={20} color="#ffffff" />
      <Text className="font-t3-medium text-xs text-white">{props.label}</Text>
    </Pressable>
  );
}

export type Choice = { key: string; label: string; selected: boolean; onPress(): void };

/** The right-hand panel for picking a track. */
export function SidePanel(props: { title: string; choices: Choice[]; empty: string; onClose(): void }) {
  return (
    <View className="absolute inset-0 flex-row">
      <Pressable className="flex-1" onPress={props.onClose} accessibilityLabel="Close panel" />
      <View className="w-1/2 bg-black/90 p-4" style={{ maxWidth: 520, minWidth: 260 }}>
        <View className="flex-row items-center">
          <Text className="flex-1 font-t3-bold text-lg text-white">{props.title}</Text>
          <IconButton icon="close" label="Close" onPress={props.onClose} />
        </View>
        <ScrollView contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
          {props.choices.map((choice) => (
            <Pressable
              key={choice.key}
              onPress={choice.onPress}
              accessibilityRole="radio"
              accessibilityState={{ checked: choice.selected }}
              className={`flex-row items-center gap-2 rounded-xl px-3 py-3 ${choice.selected ? 'bg-white/25' : 'bg-white/10'}`}
            >
              <Text className="flex-1 font-t3-regular text-sm text-white">{choice.label}</Text>
              {choice.selected ? <MaterialIcons name="check" size={18} color="#ffffff" /> : null}
            </Pressable>
          ))}
          {props.choices.length === 0 ? <Text className="text-sm text-white/70">{props.empty}</Text> : null}
        </ScrollView>
      </View>
    </View>
  );
}
