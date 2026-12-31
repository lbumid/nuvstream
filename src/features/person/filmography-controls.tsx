import { Pressable, ScrollView, Text, View } from 'react-native';

import type { CatalogPersonCredit } from '@/shared/services/metadata/catalog.types';
import { type FilmDept, type FilmSort, filmography } from '@/shared/services/metadata/metadata.utils';
import { SectionHeader } from '@/shared/ui/section-header';

const DEPARTMENTS: [FilmDept, string][] = [
  ['all', 'All Works'],
  ['Acting', 'Acting'],
  ['Directing', 'Directing'],
  ['Writing', 'Writing'],
  ['Production', 'Production'],
];

const SORTS: [FilmSort, string][] = [
  ['popularity', 'Popular'],
  ['release_date', 'Newest'],
  ['vote_average', 'Top Rated'],
];

type Props = {
  credits: CatalogPersonCredit[];
  dept: FilmDept;
  sort: FilmSort;
  onDeptChange: (dept: FilmDept) => void;
  onSortChange: (sort: FilmSort) => void;
};

export function FilmographyControls({ credits, dept, sort, onDeptChange, onSortChange }: Props) {
  const tabs = DEPARTMENTS.map(([key, label]) => ({ key, label, count: filmography(credits, key, sort).length }));

  return (
    <View className="mt-6">
      <SectionHeader title={`All titles (${tabs[0]!.count})`} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {tabs
          .filter((tab) => tab.key === 'all' || tab.count > 0)
          .map((tab) => {
            const active = dept === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => onDeptChange(tab.key)}
                accessibilityState={{ selected: active }}
                className={`rounded-xl border px-3.5 py-2 active:opacity-80 ${active ? 'border-primary bg-primary' : 'border-border bg-grouped-card'}`}
              >
                <Text className={`font-t3-bold text-xs ${active ? 'text-primary-foreground' : 'text-foreground-muted'}`}>
                  {`${tab.label} (${tab.count})`}
                </Text>
              </Pressable>
            );
          })}
      </ScrollView>
      <View className="mt-3 flex-row items-center gap-2">
        <Text className="font-t3-medium text-[11px] text-foreground-muted">Sort by:</Text>
        <View className="flex-row rounded-xl bg-grouped-card p-0.5">
          {SORTS.map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => onSortChange(key)}
              accessibilityState={{ selected: sort === key }}
              className={`rounded-lg px-2.5 py-1 ${sort === key ? 'bg-card' : ''}`}
            >
              <Text className={`font-t3-bold text-[11px] ${sort === key ? 'text-primary-text' : 'text-foreground-muted'}`}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}
