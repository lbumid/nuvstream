import { BottomSheet, BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useCallback } from 'react';
import { ScrollView, Text, View } from 'react-native';

import {
  activeFilterCount,
  type CatalogFilters,
  EMPTY_CATALOG_FILTERS,
  type SortField,
  type SortOrder,
} from '@/shared/services/metadata/metadata.utils';
import { useColors } from '@/shared/theme/index';
import { Button, Chip } from '@/shared/ui/controls';
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  Grid2x2Icon,
  LayoutPanelLeftIcon,
  SlidersHorizontalIcon,
  XIcon,
} from '@/shared/ui/icons';
import { Pressable } from '@/shared/ui/pressable';

export type ViewMode = 'grid' | 'mosaic';

export type FilterOptions = {
  years: string[];
  genres: { id: number; name: string }[];
};

type Props = {
  sortBy: SortField;
  sortOrder: SortOrder;
  onSortChange: (field: SortField, order: SortOrder) => void;
  /** Left out while there is nothing to count. */
  totalCount?: number;
  /** One button that steps through the sorts, as on Collections, in place of the row of chips. */
  toggle?: boolean;
  /** Sits after the sort button when `toggle` is on. */
  trailing?: React.ReactNode;
  filterCount?: number;
  onOpenFilters?: () => void;
};

const SORT_OPTIONS: [SortField, string][] = [
  ['default', 'Default'],
  ['rating', 'Rating'],
  ['year', 'Year'],
  ['title', 'Title'],
];

const RATING_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'Any' },
  { value: 5, label: '5+' },
  { value: 6, label: '6+' },
  { value: 7, label: '7+' },
  { value: 8, label: '8+' },
];

const TYPE_OPTIONS: { value: 'all' | 'movie' | 'tv'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'movie', label: 'Movies' },
  { value: 'tv', label: 'TV Series' },
];

export function FilterSortBar({
  sortBy,
  sortOrder,
  onSortChange,
  totalCount,
  toggle = false,
  trailing,
  filterCount = 0,
  onOpenFilters,
}: Props) {
  const colors = useColors();
  const current = SORT_OPTIONS.findIndex(([field]) => field === sortBy);
  const sortLabel = SORT_OPTIONS[current]![1];
  const cycleSort = () => {
    const [next] = SORT_OPTIONS[(current + 1) % SORT_OPTIONS.length]!;
    // Titles read A to Z; ratings and years are best first.
    onSortChange(next, next === 'title' ? 'asc' : 'desc');
  };

  return (
    <View className="flex-row items-center gap-2 border-b border-border px-4 py-2">
      {onOpenFilters ? (
        <Pressable
          onPress={onOpenFilters}
          accessibilityRole="button"
          accessibilityLabel={filterCount > 0 ? `Filters, ${filterCount} active` : 'Filters'}
          accessibilityState={{ selected: filterCount > 0 }}
          className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1 ${filterCount > 0 ? 'border-primary bg-update' : 'border-border bg-grouped-card'}`}
        >
          <SlidersHorizontalIcon size={12} color={filterCount > 0 ? colors.primary : colors.foreground} />
          <Text className={`font-t3-medium text-xs ${filterCount > 0 ? 'text-primary-text' : 'text-foreground'}`}>
            {filterCount > 0 ? `Filter (${filterCount})` : 'Filter'}
          </Text>
        </Pressable>
      ) : null}
      {totalCount === undefined ? null : (
        <Text className="font-t3-regular text-xs text-foreground-muted">{totalCount} items</Text>
      )}

      {toggle ? (
        <Pressable
          onPress={cycleSort}
          accessibilityRole="button"
          accessibilityLabel={`Sort results, currently ${sortLabel}`}
          hitSlop={8}
          className="ml-auto flex-row items-center gap-1.5 rounded-full border border-border bg-grouped-card px-2.5 py-1 active:opacity-75"
        >
          <ArrowUpDownIcon size={13} color={colors.foreground} />
          <Text className="font-t3-medium text-xs text-foreground">{sortLabel}</Text>
        </Pressable>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="flex-1"
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', alignItems: 'center', gap: 6 }}
        >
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
        </ScrollView>
      )}
      {toggle ? trailing : null}
    </View>
  );
}

const VIEWS = [
  ['grid', Grid2x2Icon, 'Grid view'],
  ['mosaic', LayoutPanelLeftIcon, 'Mosaic view'],
] as const;

/** One button that steps between grid and mosaic, and shows the current one. */
export function ViewModeToggle({ value, onChange }: { value: ViewMode; onChange: (mode: ViewMode) => void }) {
  const colors = useColors();
  const current = VIEWS.findIndex(([mode]) => mode === value);
  const [, Icon, label] = VIEWS[current]!;
  return (
    <Pressable
      onPress={() => onChange(VIEWS[(current + 1) % VIEWS.length]![0])}
      accessibilityRole="button"
      accessibilityLabel={`Change layout, currently ${label}`}
      hitSlop={8}
      className="rounded-full border border-border bg-grouped-card p-1.5 active:opacity-75"
    >
      <Icon size={15} color={colors.foreground} />
    </Pressable>
  );
}

/** Grid or mosaic, for the right side of a page's header. */
export function ViewModeSwitch({ value, onChange }: { value: ViewMode; onChange: (mode: ViewMode) => void }) {
  const colors = useColors();
  return (
    <View className="flex-row items-center rounded-xl bg-grouped-card p-1">
      {VIEWS.map(([mode, Icon, label]) => (
        <Pressable
          key={mode}
          onPress={() => onChange(mode)}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ selected: value === mode }}
          hitSlop={4}
          className={`rounded-lg p-2 ${value === mode ? 'bg-card' : ''}`}
        >
          <Icon size={17} color={value === mode ? colors.primary : colors.foreground} />
        </Pressable>
      ))}
    </View>
  );
}

/** Modal bottom sheet with Year, Genre, Rating (and optional Type) filters for Search and Catalog pages. */
export function FilterSheet({
  filters,
  options,
  resultCount,
  showMediaType = false,
  onChange,
  onClose,
}: {
  filters: CatalogFilters;
  options: FilterOptions;
  resultCount: number;
  showMediaType?: boolean;
  onChange: (next: CatalogFilters) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const count = activeFilterCount(filters, showMediaType);
  const reset = () =>
    onChange(showMediaType ? { ...EMPTY_CATALOG_FILTERS, mediaType: 'all' } : { ...EMPTY_CATALOG_FILTERS });

  const renderBackdrop = useCallback(
    () => (
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close filters"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' }}
      />
    ),
    [onClose],
  );

  const hasExtraOptions = options.years.length > 0 || options.genres.length > 0;

  return (
    <BottomSheet
      snapPoints={['55%', '88%']}
      enableDynamicSizing={false}
      enablePanDownToClose
      onClose={onClose}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: colors.card }}
    >
      <BottomSheetScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <Text className="font-t3-bold text-lg text-foreground">Filters</Text>
            {count > 0 ? (
              <View className="rounded-full bg-update px-2 py-0.5">
                <Text className="font-t3-medium text-xs text-primary-text">{count} active</Text>
              </View>
            ) : null}
          </View>
          <View className="flex-row items-center gap-2">
            {count > 0 ? <Button label="Reset" variant="plain" onPress={reset} /> : null}
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close filters"
              hitSlop={8}
              className="h-9 w-9 items-center justify-center rounded-full active:bg-grouped-card"
            >
              <XIcon size={20} color={colors.foreground} />
            </Pressable>
          </View>
        </View>

        {showMediaType ? (
          <View className="gap-2.5">
            <Text className="font-t3-bold text-sm text-foreground">Type</Text>
            <View className="flex-row flex-wrap gap-2">
              {TYPE_OPTIONS.map((option) => (
                <Chip
                  key={option.value}
                  label={option.label}
                  selected={(filters.mediaType ?? 'all') === option.value}
                  onPress={() => onChange({ ...filters, mediaType: option.value })}
                />
              ))}
            </View>
          </View>
        ) : null}

        {options.years.length > 0 ? (
          <View className="gap-2.5">
            <Text className="font-t3-bold text-sm text-foreground">Year</Text>
            <View className="flex-row flex-wrap gap-2">
              <Chip label="All" selected={filters.year === null} onPress={() => onChange({ ...filters, year: null })} />
              {options.years.map((year) => (
                <Chip
                  key={year}
                  label={year}
                  selected={filters.year === year}
                  onPress={() => onChange({ ...filters, year: filters.year === year ? null : year })}
                />
              ))}
            </View>
          </View>
        ) : null}

        {options.genres.length > 0 ? (
          <View className="gap-2.5">
            <Text className="font-t3-bold text-sm text-foreground">Genre</Text>
            <View className="flex-row flex-wrap gap-2">
              <Chip
                label="All"
                selected={filters.genreId === null}
                onPress={() => onChange({ ...filters, genreId: null })}
              />
              {options.genres.map((genre) => (
                <Chip
                  key={genre.id}
                  label={genre.name}
                  selected={filters.genreId === genre.id}
                  onPress={() => onChange({ ...filters, genreId: filters.genreId === genre.id ? null : genre.id })}
                />
              ))}
            </View>
          </View>
        ) : null}

        <View className="gap-2.5">
          <Text className="font-t3-bold text-sm text-foreground">Minimum rating</Text>
          <View className="flex-row flex-wrap gap-2">
            {RATING_OPTIONS.map((option) => (
              <Chip
                key={option.label}
                label={option.label}
                selected={filters.minRating === option.value}
                onPress={() => onChange({ ...filters, minRating: option.value })}
              />
            ))}
          </View>
        </View>

        {!hasExtraOptions ? (
          <Text className="font-t3-regular text-xs text-foreground-muted">
            Year and genre details aren&apos;t available for these items yet.
          </Text>
        ) : null}

        <View className="flex-row gap-2 pt-2">
          <Button label={`Show ${resultCount} ${resultCount === 1 ? 'item' : 'items'}`} onPress={onClose} />
        </View>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
