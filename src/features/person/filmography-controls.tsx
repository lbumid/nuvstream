import { ScrollView, Text, View } from 'react-native';

import type { CatalogPersonCredit } from '@/shared/services/metadata/catalog.types';
import { type FilmDept, type FilmSort, filmography } from '@/shared/services/metadata/metadata.utils';
import { useColors } from '@/shared/theme/index';
import { ViewModeToggle, type ViewMode } from '@/shared/ui/filter-sort-bar';
import { ArrowUpDownIcon } from '@/shared/ui/icons';
import { SectionHeader } from '@/shared/ui/section-header';
import { Pressable } from '@/shared/ui/pressable';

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
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
};

export function FilmographyControls({ credits, dept, sort, onDeptChange, onSortChange, viewMode, onViewModeChange }: Props) {
  const colors = useColors();
  const tabs = DEPARTMENTS.map(([key, label]) => ({ key, label, count: filmography(credits, key, sort).length }));
  const sortIndex = SORTS.findIndex(([key]) => key === sort);
  const sortLabel = SORTS[sortIndex]![1];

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
      <View className="mt-3 flex-row items-center justify-end gap-2">
        <Pressable
          onPress={() => onSortChange(SORTS[(sortIndex + 1) % SORTS.length]![0])}
          accessibilityRole="button"
          accessibilityLabel={`Sort titles, currently ${sortLabel}`}
          hitSlop={8}
          className="flex-row items-center gap-1.5 rounded-full border border-border bg-grouped-card px-2.5 py-1 active:opacity-75"
        >
          <ArrowUpDownIcon size={13} color={colors.foreground} />
          <Text className="font-t3-medium text-xs text-foreground">{sortLabel}</Text>
        </Pressable>
        <ViewModeToggle value={viewMode} onChange={onViewModeChange} />
      </View>
    </View>
  );
}
