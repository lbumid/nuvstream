import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { Pressable } from '@/shared/ui/pressable';

export type DetailsTab = { key: string; title: string; content: ReactNode };

/** Related sections that share one heading row, so only one of them is on screen at a time. */
export function DetailsTabs({ tabs, selected, onSelect }: { tabs: DetailsTab[]; selected?: string; onSelect: (key: string) => void }) {
  const active = tabs.find((t) => t.key === selected) ?? tabs[0];
  if (!active) return null;
  return (
    <View className="mt-7">
      <View className="mb-3.5 flex-row flex-wrap items-center px-4">
        {tabs.map((tab, i) => (
          <View key={tab.key} className="flex-row items-center">
            {i > 0 ? <Text className="px-2.5 font-t3-regular text-lg text-foreground-muted opacity-50">|</Text> : null}
            <Pressable
              onPress={() => onSelect(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === active }}
              hitSlop={8}
            >
              <Text className={`font-t3-bold text-lg ${tab === active ? 'text-foreground' : 'text-foreground-muted'}`}>
                {tab.title}
              </Text>
            </Pressable>
          </View>
        ))}
      </View>
      {active.content}
    </View>
  );
}
