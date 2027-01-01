import { create } from 'zustand';

import {
  type List,
  type ListItem,
  addListItem,
  createList,
  getListItems,
  getListLastAddedAt,
  getLists,
  removeListItem,
} from '@/shared/services/library/lists.repository';
import { getDatabase } from '@/shared/services/plugins/platform';
import { onLibrarySynced, pushToSimkl } from '@/shared/services/sync/service';
import { SIMKL_LIST_ID } from '@/shared/services/sync/simkl-library';

export type ListWithItems = List & { items: ListItem[]; lastUpdatedAt: number | null };

type ListsState = {
  lists: ListWithItems[];
  load: () => Promise<void>;
  create: (name: string) => Promise<void>;
  setMember: (listId: string, item: ListItem, member: boolean) => Promise<void>;
};

export const useListsStore = create<ListsState>((set, get) => ({
  lists: [],
  load: async () => {
    const db = await getDatabase();
    set({
      lists: getLists(db).map((list) => ({
        ...list,
        items: getListItems(db, list.id),
        lastUpdatedAt: getListLastAddedAt(db, list.id) ?? (list.createdAt > 1 ? list.createdAt : null),
      })),
    });
  },
  create: async (name) => {
    createList(await getDatabase(), name);
    await get().load();
  },
  setMember: async (listId, item, member) => {
    const db = await getDatabase();
    if (member) {
      getLists(db);
      addListItem(db, listId, item);
    } else removeListItem(db, listId, item);
    await get().load();
    if (listId === SIMKL_LIST_ID) {
      void pushToSimkl({ kind: 'watchlist', mediaType: item.mediaType, titleId: item.titleId, member });
    }
  },
}));

onLibrarySynced(() => void useListsStore.getState().load());

export const hasTitle = (list: ListWithItems | undefined, item: Pick<ListItem, 'titleId' | 'mediaType'>) =>
  !!list?.items.some((i) => i.titleId === item.titleId && i.mediaType === item.mediaType);
