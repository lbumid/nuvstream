import BottomSheet, { BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CheckIcon, PlusIcon } from '@/shared/ui/icons';
import type { ListItem } from '@/shared/services/library/lists.repository';
import { hasTitle, useListsStore } from '@/shared/state/use-lists-store';
import { Button, Input } from '@/shared/ui/controls';
import { useColors } from '@/shared/theme/index';

export function AddToListSheet({ item, onClose }: { item: ListItem; onClose: () => void }) {
  const colors = useColors();
  const { lists, create, setMember } = useListsStore();
  const [name, setName] = useState('');

  const add = async () => {
    if (!name.trim()) return;
    await create(name.trim());
    setName('');
  };

  return (
    <BottomSheet
      snapPoints={['60%']}
      enableDynamicSizing={false}
      enablePanDownToClose
      onClose={onClose}
      backgroundStyle={{ backgroundColor: colors.card }}
    >
      <BottomSheetScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 4 }}>
        <Text className="mb-2 font-t3-bold text-lg text-foreground">Add to list</Text>
        {lists.map((list) => {
          const member = hasTitle(list, item);
          return (
            <Pressable
              key={list.id}
              onPress={() => void setMember(list.id, item, !member)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: member }}
              className="flex-row items-center justify-between py-3 active:opacity-70"
            >
              <Text className="font-t3-regular text-base text-foreground">{list.name}</Text>
              {member ? <CheckIcon size={18} color={colors.primary} /> : <PlusIcon size={18} color={colors.muted} />}
            </Pressable>
          );
        })}
        <View className="mt-3 flex-row items-center gap-2">
          <Input value={name} onChangeText={setName} placeholder="New list name" className="flex-1" />
          <Button label="Create" onPress={() => void add()} />
        </View>
      </BottomSheetScrollView>
    </BottomSheet>
  );
}
