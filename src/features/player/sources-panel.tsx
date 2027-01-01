import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { groupByLanguage, numberRepeats } from '@/shared/services/player/languages';

import { CheckIcon } from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';

export type SourceRow = { index: number; label: string; detail: string; failed: boolean };
export type SubtitleRow = { key: string; language: string; detail: string };

function Row(props: { label: string; detail?: string; selected: boolean; onPress(): void }) {
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: props.selected }}
      className={`flex-row items-center gap-2 rounded-xl px-3 py-2.5 ${props.selected ? 'bg-white/25' : 'bg-white/10'}`}
    >
      <View className="flex-1">
        <Text className="font-t3-medium text-sm text-white">{props.label}</Text>
        {props.detail ? <Text className="font-t3-regular text-xs text-white/60">{props.detail}</Text> : null}
      </View>
      {props.selected ? <CheckIcon size={18} color="#ffffff" /> : null}
    </Pressable>
  );
}

function Column(props: { title: string; children: React.ReactNode }) {
  return (
    <View className="flex-1">
      <Text className="pb-2 font-t3-bold text-base text-white">{props.title}</Text>
      <ScrollView contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>{props.children}</ScrollView>
    </View>
  );
}

/**
 * CloudStream's "Sources and subtitles": pick both, then apply them together.
 * `subtitleKey` null means no subtitles.
 */
export function SourcesPanel(props: {
  sources: SourceRow[];
  activeIndex: number;
  subtitles: SubtitleRow[];
  subtitleKey: string | null;
  onApply(sourceIndex: number, subtitleKey: string | null): void;
  onClose(): void;
}) {
  const [source, setSource] = useState(props.activeIndex);
  const [subtitle, setSubtitle] = useState(props.subtitleKey);
  const groups = groupByLanguage(props.subtitles);
  const group = groups.find((g) => g.options.some((option) => option.key === subtitle));
  const variants = group && group.options.length > 1 ? group.options : null;
  const variantNames = variants ? numberRepeats(variants.map((option) => option.detail)) : [];

  return (
    <View className="absolute inset-0 bg-black/90 px-8 py-4">
      <View className="flex-1 flex-row gap-4">
        <Column title="Sources">
          {props.sources.map((row) => (
            <Row
              key={row.index}
              label={row.label}
              detail={row.failed ? `${row.detail} · failed` : row.detail}
              selected={row.index === source}
              onPress={() => setSource(row.index)}
            />
          ))}
        </Column>
        <Column title="Subtitles">
          <Row label="No subtitles" selected={subtitle === null} onPress={() => setSubtitle(null)} />
          {groups.map((g) => (
            <Row
              key={g.name}
              label={g.name}
              detail={g.options.length > 1 ? `${g.options.length} options` : g.options[0].detail}
              selected={g === group}
              onPress={() => {
                if (g !== group) setSubtitle(g.options[0].key);
              }}
            />
          ))}
        </Column>
        {variants ? (
          <Column title={group!.name}>
            {variants.map((option, i) => (
              <Row key={option.key} label={variantNames[i]} selected={option.key === subtitle} onPress={() => setSubtitle(option.key)} />
            ))}
          </Column>
        ) : null}
      </View>
      <View className="flex-row justify-end gap-3 pt-3">
        <Pressable onPress={props.onClose} accessibilityRole="button" className="rounded-full bg-white/15 px-6 py-2.5">
          <Text className="font-t3-medium text-sm text-white">Cancel</Text>
        </Pressable>
        <Pressable onPress={() => props.onApply(source, subtitle)} accessibilityRole="button" className="rounded-full bg-primary px-6 py-2.5">
          <Text className="font-t3-bold text-sm text-primary-foreground">Apply</Text>
        </Pressable>
      </View>
    </View>
  );
}
