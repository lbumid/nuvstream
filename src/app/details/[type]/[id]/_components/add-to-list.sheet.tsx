import { useState } from 'react';

import { FAVORITES_ID, type ListItem } from '@/shared/services/library/lists.repository';
import { hasTitle, useListsStore } from '@/shared/state/use-lists-store';
import { MultiSelectDialog, PromptDialog } from '@/shared/ui/dialogs';
import { BookmarkIcon, ListPlusIcon } from '@/shared/ui/icons';

/** Multi-select dialog for toggling title membership across lists, with a floating-label prompt to create a new list. */
export function AddToListSheet({ item, onClose }: { item: ListItem; onClose: () => void }) {
  const { lists, create, setMember } = useListsStore();
  const [creating, setCreating] = useState(false);

  const items = lists.map((list) => {
    const member = hasTitle(list, item);
    const count = list.items.length;
    return {
      id: list.id,
      label: list.name,
      subtitle: `${count} ${count === 1 ? 'title' : 'titles'}`,
      icon: list.id === FAVORITES_ID ? BookmarkIcon : ListPlusIcon,
      selected: member,
      onToggle: () => void setMember(list.id, item, !member),
    };
  });

  return (
    <>
      <MultiSelectDialog
        visible={!creating}
        title="Add to list"
        items={items}
        banner={{ label: '+ New list', onPress: () => setCreating(true) }}
        primaryAction={{ label: 'Done', tone: 'primary', onPress: onClose }}
        onClose={onClose}
      />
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
