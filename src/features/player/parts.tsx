import type { ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { CheckIcon, type Icon, XIcon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';

export function IconButton(props: { icon: Icon; label: string; size?: number; onPress(): void; children?: ReactNode }) {
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      className="h-14 min-w-14 items-center justify-center rounded-full active:bg-white/20"
    >
      {props.children ?? <props.icon size={props.size ?? 26} color="#ffffff" />}
    </Pressable>
  );
}

export function ActionButton(props: { icon: Icon; label: string; onPress(): void; onLongPress?(): void }) {
  return (
    <Pressable
      onPress={props.onPress}
      onLongPress={props.onLongPress}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      className="flex-row items-center gap-1.5 rounded-full px-3 py-2 active:bg-white/20"
    >
      <props.icon size={18} color="#ffffff" />
      <Text className="font-t3-medium text-xs text-white">{props.label}</Text>
    </Pressable>
  );
}

/** The frame of the panels on the right. */
export function PanelFrame(props: { title: string; gap?: number; onClose(): void; children: ReactNode }) {
  return (
    <View className="absolute inset-0 flex-row">
      <Pressable className="flex-1" onPress={props.onClose} accessibilityLabel="Close panel" />
      <View className="w-1/2 bg-black/90 p-4" style={{ maxWidth: 520, minWidth: 260 }}>
        <View className="flex-row items-center">
          <Text className="flex-1 font-t3-bold text-lg text-white">{props.title}</Text>
          <IconButton icon={XIcon} label="Close" onPress={props.onClose} />
        </View>
        <ScrollView contentContainerStyle={{ gap: props.gap ?? 14, paddingVertical: 8 }}>{props.children}</ScrollView>
      </View>
    </View>
  );
}

export function PanelChip(props: { label: string; accessibilityLabel?: string; selected?: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      accessibilityState={{ selected: props.selected }}
      onPress={props.onPress}
      className={`rounded-full px-4 py-2 ${props.selected ? 'bg-primary' : 'bg-white/15'}`}
    >
      <Text className={`font-t3-medium text-xs ${props.selected ? 'text-primary-foreground' : 'text-white'}`}>{props.label}</Text>
    </Pressable>
  );
}

export function PanelRow({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      {label ? <Text className="font-t3-medium text-xs text-white/70">{label}</Text> : null}
      <View className="flex-row flex-wrap items-center gap-2">{children}</View>
    </View>
  );
}

/** A value with a minus and a plus. */
export function PanelStepper(props: { label: string; value: string; onLess(): void; onMore(): void }) {
  return (
    <PanelRow label={props.label}>
      <PanelChip label="−" accessibilityLabel={`${props.label}: less`} onPress={props.onLess} />
      <Text className="min-w-16 text-center font-t3-bold text-sm text-white">{props.value}</Text>
      <PanelChip label="+" accessibilityLabel={`${props.label}: more`} onPress={props.onMore} />
    </PanelRow>
  );
}

export type Choice = { key: string; label: string; selected: boolean; onPress(): void };

/** One line of a list to pick from. */
export function ChoiceRow({ choice }: { choice: Choice }) {
  return (
    <Pressable
      onPress={choice.onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: choice.selected }}
      className={`flex-row items-center gap-2 rounded-xl px-3 py-3 ${choice.selected ? 'bg-white/25' : 'bg-white/10'}`}
    >
      <Text className="flex-1 font-t3-regular text-sm text-white">{choice.label}</Text>
      {choice.selected ? <CheckIcon size={18} color="#ffffff" /> : null}
    </Pressable>
  );
}

/** The right-hand panel for picking one of a list. */
export function SidePanel(props: { title: string; choices: Choice[]; empty: string; onClose(): void }) {
  return (
    <PanelFrame title={props.title} gap={6} onClose={props.onClose}>
      {props.choices.map((choice) => (
        <ChoiceRow key={choice.key} choice={choice} />
      ))}
      {props.choices.length === 0 ? <Text className="text-sm text-white/70">{props.empty}</Text> : null}
    </PanelFrame>
  );
}
