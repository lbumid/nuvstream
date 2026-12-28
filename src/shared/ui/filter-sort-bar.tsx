import { Pressable, Text, View } from 'react-native';

import { ArrowDownIcon, ArrowUpIcon, Grid2x2Icon, LayoutListIcon } from '@/shared/ui/icons';
import type { SortField, SortOrder } from '@/shared/services/metadata/metadata.utils';

import { useColors } from '@/shared/theme/index';

export type ViewMode = 'grid' | 'fullWidth';

type Props = {
  sortBy: SortField;
  sortOrder: SortOrder;
  onSortChange: (field: SortField, order: SortOrder) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  totalCount: number;
};

const SORT_OPTIONS: [SortField, string][] = [
  ['default', 'Default'],
  ['rating', 'Rating'],
  ['year', 'Year'],
  ['title', 'Title'],
];

export function FilterSortBar({ sortBy, sortOrder, onSortChange, viewMode, onViewModeChange, totalCount }: Props) {
  const colors = useColors();
  const views = [
    ['grid', Grid2x2Icon, 'Grid view'],
    ['fullWidth', LayoutListIcon, 'List view'],
  ] as const;

  return (
    <View className="flex-row items-center justify-between border-b border-border px-4 py-2">
      <View className="mr-2 flex-1 flex-row flex-wrap items-center gap-1.5">
        {SORT_OPTIONS.map(([field, label]) => {
          const active = sortBy === field;
          return (
            <Pressable
              key={field}
              onPress={() => onSortChange(field, active && sortOrder === 'desc' ? 'asc' : 'desc')}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              className={`flex-row items-center gap-1 rounded-full border px-2.5 py-1 ${active ? 'border-primary bg-update' : 'border-transparent bg-grouped-card'}`}
            >
              <Text className={`font-t3-medium text-xs ${active ? 'text-primary-text' : 'text-foreground-muted'}`}>
                {label}
              </Text>
              {active && field !== 'default' ? (
                sortOrder === 'asc' ? (
                  <ArrowUpIcon size={11} color={colors.primary} />
                ) : (
                  <ArrowDownIcon size={11} color={colors.primary} />
                )
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row items-center gap-2">
        <Text className="font-t3-regular text-xs text-foreground-muted">{totalCount} items</Text>
        <View className="flex-row items-center rounded-lg bg-grouped-card p-0.5">
          {views.map(([mode, Icon, label]) => (
            <Pressable
              key={mode}
              onPress={() => onViewModeChange(mode)}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected: viewMode === mode }}
              hitSlop={4}
              className={`rounded-md p-1.5 ${viewMode === mode ? 'bg-card' : ''}`}
            >
              <Icon size={15} color={viewMode === mode ? colors.primary : colors.foreground} />
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}
