import { BottomSheet } from '@expo/ui/community/bottom-sheet';
import { useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatListMeta, type ListItem } from '@/shared/services/library/lists.repository';
import { hasTitle, useListsStore } from '@/shared/state/use-lists-store';
import { useColors } from '@/shared/theme/index';
import { PromptDialog } from '@/shared/ui/dialogs';
import { CheckIcon, PlusIcon } from '@/shared/ui/icons';
import { StackedPosters } from '@/shared/ui/stacked-posters';
import { Pressable } from '@/shared/ui/pressable';

/** Bottom sheet for ticking the lists a title belongs to, and for making a new one. */
export function AddToListSheet({ item, onClose }: { item: ListItem; onClose: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { lists, create, setMember } = useListsStore();
  const [creating, setCreating] = useState(false);

  return (
    <>
      <BottomSheet enablePanDownToClose onClose={onClose} backgroundStyle={{ backgroundColor: colors.card }}>
        <View className="px-4" style={{ paddingBottom: insets.bottom + 16 }}>
          <View className="flex-row items-center gap-3 pb-3">
            <View className="flex-1">
              <Text className="font-t3-bold text-xl text-foreground">Add to lists</Text>
              <Text numberOfLines={1} className="font-t3-regular text-sm text-foreground-muted">
                {item.title}
              </Text>
            </View>
            <Pressable
              onPress={() => setCreating(true)}
              accessibilityRole="button"
              accessibilityLabel="Create new list"
              className="h-10 w-10 items-center justify-center rounded-full bg-grouped-card active:opacity-70"
            >
              <PlusIcon size={20} color={colors.foreground} />
            </Pressable>
          </View>

          <ScrollView nestedScrollEnabled style={{ maxHeight: height * 0.55 }}>
            {lists.map((list, index) => {
              const member = hasTitle(list, item);
              const meta = formatListMeta(list.items, list.lastUpdatedAt);
              return (
                <Pressable
                  key={list.id}
                  onPress={() => void setMember(list.id, item, !member)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: member }}
                  className="mb-3 flex-row items-center gap-4 rounded-[20px] border border-border bg-grouped-card p-3.5 active:opacity-80"
                >
                  <StackedPosters
                    posters={list.items.map((entry) => entry.posterPath)}
                    seed={index}
                    scale={1.25}
                    interactive
                  />
                  <View className="flex-1 gap-1">
                    <Text numberOfLines={1} className="font-t3-bold text-xl text-foreground">
                      {list.name}
                    </Text>
                    <Text numberOfLines={2} className="font-t3-regular text-xs text-foreground-muted">
                      {meta}
                    </Text>
                  </View>
                  <View
                    className={`h-6 w-6 items-center justify-center rounded-md border-2 ${member ? 'border-primary bg-primary' : 'border-foreground-muted'}`}
                  >
                    {member ? <CheckIcon size={16} color={colors.primaryForeground} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </BottomSheet>
      <PromptDialog
        visible={creating}
        label="New list"
        placeholder="List name"
        confirmLabel="Create"
        onConfirm={(name) => void create(name)}
        onClose={() => setCreating(false)}
      />
    </>
  );
}
