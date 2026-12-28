import { Pressable, ScrollView, Text, View } from 'react-native';

import type { PlayerPreferences } from '@/shared/services/player/preferences';

import { XIcon } from '@/shared/ui/icons';
import { IconButton } from './parts';

const COLORS = ['#ffffff', '#ffeb3b', '#4ade80', '#60a5fa', '#f87171'];

function Chip(props: { label: string; selected?: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: props.selected }}
      onPress={props.onPress}
      className={`rounded-full px-4 py-2 ${props.selected ? 'bg-white' : 'bg-white/15'}`}
    >
      <Text className={`font-t3-medium text-xs ${props.selected ? 'text-black' : 'text-white'}`}>{props.label}</Text>
    </Pressable>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="gap-2">
      <Text className="font-t3-medium text-xs text-white/70">{label}</Text>
      <View className="flex-row flex-wrap items-center gap-2">{children}</View>
    </View>
  );
}

/** Looks and timing of subtitles that come with a source. Ones inside the video keep their own. */
export function SubtitleStylePanel(props: {
  preferences: PlayerPreferences;
  onChange(change: Partial<PlayerPreferences>): void;
  /** Seconds the subtitles are shown late (or early, when negative). */
  delay: number;
  onDelay(seconds: number): void;
  onClose(): void;
}) {
  const { preferences: p, onChange, delay } = props;
  const step = (label: string, value: string, less: () => void, more: () => void) => (
    <Row label={label}>
      <Chip label="−" onPress={less} />
      <Text className="min-w-16 text-center font-t3-bold text-sm text-white">{value}</Text>
      <Chip label="+" onPress={more} />
    </Row>
  );
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  return (
    <View className="absolute inset-0 flex-row">
      <Pressable className="flex-1" onPress={props.onClose} accessibilityLabel="Close panel" />
      <View className="w-1/2 bg-black/90 p-4" style={{ maxWidth: 520, minWidth: 260 }}>
        <View className="flex-row items-center">
          <Text className="flex-1 font-t3-bold text-lg text-white">Subtitle style</Text>
          <IconButton icon={XIcon} label="Close" onPress={props.onClose} />
        </View>
        <ScrollView contentContainerStyle={{ gap: 14, paddingVertical: 8 }}>
          {step('Delay', `${delay > 0 ? '+' : ''}${delay.toFixed(2)}s`, () => props.onDelay(delay - 0.25), () => props.onDelay(delay + 0.25))}
          {step('Size', String(p.subtitleSize), () => onChange({ subtitleSize: clamp(p.subtitleSize - 2, 12, 36) }), () => onChange({ subtitleSize: clamp(p.subtitleSize + 2, 12, 36) }))}
          {step('Height', String(p.subtitleLift), () => onChange({ subtitleLift: clamp(p.subtitleLift - 12, 0, 180) }), () => onChange({ subtitleLift: clamp(p.subtitleLift + 12, 0, 180) }))}
          <Row label="Color">
            {COLORS.map((color) => (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={`Subtitle color ${color}`}
                accessibilityState={{ selected: p.subtitleColor === color }}
                onPress={() => onChange({ subtitleColor: color })}
                className={`h-9 w-9 rounded-full ${p.subtitleColor === color ? 'border-4 border-white/60' : ''}`}
                style={{ backgroundColor: color }}
              />
            ))}
          </Row>
          <Row label="Style">
            <Chip label="Background" selected={p.subtitleBackground} onPress={() => onChange({ subtitleBackground: !p.subtitleBackground })} />
            <Chip label="Bold" selected={p.subtitleBold} onPress={() => onChange({ subtitleBold: !p.subtitleBold })} />
          </Row>
          <Row label="">
            <Chip
              label="Reset"
              onPress={() => {
                props.onDelay(0);
                onChange({ subtitleSize: 18, subtitleColor: '#ffffff', subtitleBackground: true, subtitleBold: false, subtitleLift: 0 });
              }}
            />
          </Row>
        </ScrollView>
      </View>
    </View>
  );
}
