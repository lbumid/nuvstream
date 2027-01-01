import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { routes } from '@/shared/navigation/routes';
import { FAVORITES_ID, WATCH_LATER_ID } from '@/shared/services/library/lists.repository';
import { type ListWithItems, useListsStore } from '@/shared/state/use-lists-store';
import { useColors } from '@/shared/theme/index';
import { PromptDialog } from '@/shared/ui/dialogs';
import { ArrowUpDownIcon, PlusIcon } from '@/shared/ui/icons';
import { useNavBarInset, useNavBarScroll } from '@/shared/ui/nav-bar-state';
import { Screen } from '@/shared/ui/screen';
import { StackedPosters } from '@/shared/ui/stacked-posters';
import { Pressable } from '@/shared/ui/pressable';

type ListSort = 'created' | 'name' | 'items';

const SORT_LABELS: Record<ListSort, string> = {
  created: 'Recent',
  name: 'Name',
  items: 'Most items',
};
const SORT_ORDER: ListSort[] = ['created', 'name', 'items'];

function subtitleFor(list: ListWithItems): string {
  if (list.items.length === 0) {
    if (list.id === WATCH_LATER_ID) return 'Titles saved to watch later';
    if (list.id === FAVORITES_ID) return 'Titles you favorite';
    return 'Empty list · tap to open';
  }
  return list.items
    .slice(0, 2)
    .map((item) => item.title)
    .join(' · ');
}

/** Lists overview screen displaying each saved list with fanned stacked poster thumbnails and a + New list FAB. */
export default function ListsRoute() {
  return <ListsScreen />;
}

/** Also the Lists tab in the bottom bar, which has no back button. */
export function ListsScreen({ back = true, embedded = false }: { back?: boolean; embedded?: boolean }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const navScroll = useNavBarScroll();
  const bottom = Math.max(insets.bottom, useNavBarInset());
  const { lists, load, create } = useListsStore();
  const [sort, setSort] = useState<ListSort>('created');
  const [creating, setCreating] = useState(false);

  useFocusEffect(useCallback(() => void load(), [load]));

  const sorted = useMemo(() => {
    const copy = [...lists];
    if (sort === 'name') copy.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'items') copy.sort((a, b) => b.items.length - a.items.length);
    return copy;
  }, [lists, sort]);

  const cycleSort = () => {
    const next = SORT_ORDER[(SORT_ORDER.indexOf(sort) + 1) % SORT_ORDER.length]!;
    setSort(next);
  };

  return (
    <Screen title="Lists" back={back} embedded={embedded}>
      <View className="flex-1">
        <View className="flex-row items-center justify-between px-4 pb-2 pt-3">
          <Text className="font-t3-regular text-xs text-foreground-muted">
            {lists.length} {lists.length === 1 ? 'list' : 'lists'} · {SORT_LABELS[sort]}
          </Text>
          <Pressable
            onPress={cycleSort}
            accessibilityRole="button"
            accessibilityLabel={`Sort lists, currently ${SORT_LABELS[sort]}`}
            hitSlop={8}
            className="flex-row items-center gap-1.5 rounded-full border border-border bg-grouped-card px-2.5 py-1 active:opacity-75"
          >
            <ArrowUpDownIcon size={13} color={colors.foreground} />
            <Text className="font-t3-medium text-xs text-foreground">{SORT_LABELS[sort]}</Text>
          </Pressable>
        </View>

        <ScrollView
          onScroll={navScroll}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 96 + bottom, gap: 12 }}
          showsVerticalScrollIndicator={false}
        >
          {sorted.map((list, index) => {
            const count = list.items.length;
            const badge = list.id === WATCH_LATER_ID ? 'DEFAULT' : list.id === FAVORITES_ID ? 'FAVORITES' : 'CUSTOM';
            return (
              <Pressable
                key={list.id}
                onPress={() => router.push(routes.list(list.id, list.name))}
                accessibilityRole="button"
                accessibilityLabel={`${list.name}, ${count} ${count === 1 ? 'item' : 'items'}`}
                className="flex-row items-center gap-4 rounded-[20px] border border-border bg-card p-3.5 active:opacity-85"
              >
                <StackedPosters posters={list.items.map((item) => item.posterPath)} seed={index} />
                <View className="flex-1 gap-1.5">
                  <Text numberOfLines={1} className="font-t3-bold text-[17px] text-foreground">
                    {list.name}
                  </Text>
                  <Text numberOfLines={1} className="font-t3-regular text-xs text-foreground-muted">
                    {subtitleFor(list)}
                  </Text>
                  <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
                    <View className="rounded-md bg-grouped-card px-2 py-0.5">
                      <Text className="font-t3-bold text-[10px] tracking-wide text-foreground-muted">
                        {badge}
                      </Text>
                    </View>
                    <View className="rounded-md bg-update px-2 py-0.5">
                      <Text className="font-t3-bold text-[10px] tracking-wide text-primary-text">
                        {count} {count === 1 ? 'ITEM' : 'ITEMS'}
                      </Text>
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          onPress={() => setCreating(true)}
          accessibilityRole="button"
          accessibilityLabel="New list"
          style={{
            position: 'absolute',
            right: 16,
            bottom: 20 + bottom,
            backgroundColor: colors.primary,
          }}
          className="flex-row items-center gap-2 rounded-full px-5 py-3.5 active:opacity-85"
        >
          <PlusIcon size={18} color={colors.primaryForeground} />
          <Text className="font-t3-bold text-sm" style={{ color: colors.primaryForeground }}>
            New list
          </Text>
        </Pressable>
      </View>

      <PromptDialog
        visible={creating}
        label="New list"
        placeholder="List name"
        confirmLabel="Create"
        onConfirm={(name) => void create(name)}
        onClose={() => setCreating(false)}
      />
    </Screen>
  );
}
