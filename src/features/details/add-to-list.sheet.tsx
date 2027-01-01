import { BottomSheet, type BottomSheetMethods } from '@expo/ui/community/bottom-sheet';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ListItem } from '@/shared/services/library/lists.repository';
import { hasTitle, useListsStore } from '@/shared/state/use-lists-store';
import { useColors } from '@/shared/theme/index';
import { PromptDialog } from '@/shared/ui/dialogs';
import { CheckIcon, PlusIcon, XIcon } from '@/shared/ui/icons';
import { StackedPosters } from '@/shared/ui/stacked-posters';

/** Bottom sheet for ticking the lists a title belongs to, and for making a new one. */
export function AddToListSheet({ item, onClose }: { item: ListItem; onClose: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { lists, create, setMember } = useListsStore();
  const [creating, setCreating] = useState(false);
  const sheet = useRef<BottomSheetMethods>(null);
  // Slides the sheet down first; `onClose` follows.
  const dismiss = () => sheet.current?.close();

  return (
    <>
      <BottomSheet ref={sheet} enablePanDownToClose onClose={onClose} backgroundStyle={{ backgroundColor: colors.card }}>
        <View className="px-4" style={{ paddingBottom: insets.bottom + 16 }}>
          <View className="flex-row items-center gap-3 pb-2">
            <View className="flex-1">
              <Text className="font-t3-bold text-xl text-foreground">Add to lists</Text>
              <Text numberOfLines={1} className="font-t3-regular text-sm text-foreground-muted">
                {item.title}
              </Text>
            </View>
            <Pressable
              onPress={dismiss}
              accessibilityRole="button"
              accessibilityLabel="Close"
              className="h-10 w-10 items-center justify-center rounded-full bg-grouped-card active:opacity-70"
            >
              <XIcon size={20} color={colors.foreground} />
            </Pressable>
          </View>

          <ScrollView nestedScrollEnabled style={{ maxHeight: height * 0.45 }}>
            {lists.map((list, index) => {
              const member = hasTitle(list, item);
              const count = list.items.length;
              return (
                <Pressable
                  key={list.id}
                  onPress={() => void setMember(list.id, item, !member)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: member }}
                  className="mb-3 flex-row items-center gap-4 rounded-[20px] border border-border bg-grouped-card p-3.5 active:opacity-70"
                >
                  <StackedPosters posters={list.items.map((entry) => entry.posterPath)} seed={index} />
                  <View
                    className={`h-6 w-6 items-center justify-center rounded-md border-2 ${member ? 'border-primary bg-primary' : 'border-foreground-muted'}`}
                  >
                    {member ? <CheckIcon size={16} color={colors.primaryForeground} /> : null}
                  </View>
                  <View className="flex-1">
                    <Text numberOfLines={1} className="font-t3-bold text-[17px] text-foreground">
                      {list.name}
                    </Text>
                    <Text className="font-t3-regular text-sm text-foreground-muted">
                      {count} {count === 1 ? 'item' : 'items'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            onPress={() => setCreating(true)}
            accessibilityRole="button"
            className="flex-row items-center gap-3 py-4 active:opacity-70"
          >
            <PlusIcon size={20} color={colors.primary} />
            <Text className="font-t3-bold text-base text-primary-text">Create new list</Text>
          </Pressable>

          <Pressable
            onPress={dismiss}
            accessibilityRole="button"
            className="h-[52px] items-center justify-center rounded-2xl bg-primary active:opacity-80"
          >
            <Text className="font-t3-bold text-base text-primary-foreground">Done</Text>
          </Pressable>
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
