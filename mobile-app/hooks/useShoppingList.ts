// Use Shopping List Hook

import { useCallback, useEffect, useRef, useState } from "react";
import { useSQLiteDatabase } from "@/components/providers/SQLiteDatabaseProvider";
import { useAuthUserId } from "@/hooks/useAuthUserId";
import type {
  ShoppingList,
  ShoppingListItem,
  ShoppingListRecurrence,
} from "@/types/ShoppingList";
import type { Product } from "@/types/Product";
import {
  createShoppingListFirestore,
  getShoppingListsFirestore,
  getListItemsFirestore,
  updateShoppingListFirestore,
  deleteShoppingListFirestore,
  addItemToListFirestore,
  updateItemQuantityFirestore,
  updateItemNoteFirestore,
  toggleItemCheckedFirestore,
  removeItemFromListFirestore,
  clearCheckedItemsFirestore,
  clearAllItemsFirestore,
  upsertItemInListFirestore,
  updateItemScheduleFirestore,
} from "@/services/database/user/shoppingLists";
import {
  createShoppingList,
  getShoppingLists,
  updateShoppingList,
  deleteShoppingList,
  addItemToList,
  getListItems,
  updateItemQuantity,
  updateItemNote,
  toggleItemChecked,
  removeItemFromList,
  clearCheckedItems,
  clearAllItems,
  getListItemCount,
  getItemInList,
  updateItemSchedule,
  scheduleNextItemOccurrence,
  upsertShoppingList,
  upsertListItem,
} from "@/services/sqlDatabase/shoppingList.dao";
import { loadOwnedShoppingListState } from "@/services/sqlDatabase/shoppingListState";

export function useShoppingList() {
  const { db, isDbReady } = useSQLiteDatabase();
  const userId = useAuthUserId();
  const [lists, setLists] = useState<ShoppingList[]>([]);
  const [currentList, setCurrentList] = useState<ShoppingList | null>(null);
  const [currentItems, setCurrentItems] = useState<
    (ShoppingListItem & { product: Product })[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasSyncedFromCloud, setHasSyncedFromCloud] = useState(false);
  const lastUserIdRef = useRef<string | null>(null);

  const ensureUid = useCallback(async (): Promise<string | null> => {
    return userId;
  }, [userId]);

  /**
   * Refresh all shopping lists
   */
  const refreshLists = useCallback(async () => {
    if (!db || !isDbReady || !userId) return;
    setLoading(true);
    setLoadError(null);
    try {
        const allLists = await getShoppingLists(db, userId);
        setLists(allLists);
    } catch (e) {
        console.error("[useShoppingList] Failed to load shopping lists:", e);
        setLoadError("We couldn't load your shopping lists.");
    } finally {
      setLoading(false);
    }
  }, [db, isDbReady, userId]);

  useEffect(() => {
    if (!db || !isDbReady || !userId) return;
    if (hasSyncedFromCloud) return;

    let cancelled = false;
    (async () => {
      try {
        const cloudLists = await getShoppingListsFirestore(userId);
        for (const list of cloudLists) {
          if (cancelled) return;
          await upsertShoppingList(db, { ...list, userId });
          const items = await getListItemsFirestore(userId, list.listId);
          for (const item of items) {
            if (cancelled) return;
            await upsertListItem(db, userId, {
              ...item,
              listId: list.listId,
              productJson: item.productJson ?? JSON.stringify(item.product ?? null),
              isChecked: !!item.isChecked,
            });
          }
        }
        await refreshLists();
      } catch (e) {
        console.warn("Cloud sync (shopping lists) failed:", e);
      } finally {
        if (!cancelled) setHasSyncedFromCloud(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [db, isDbReady, userId, hasSyncedFromCloud, refreshLists]);

  useEffect(() => {
    if (userId === lastUserIdRef.current) return;
    lastUserIdRef.current = userId ?? null;
    setLists([]);
    setCurrentList(null);
    setCurrentItems([]);
    setHasSyncedFromCloud(false);
  }, [userId]);

  /**
   * Create a new shopping list
   */
  const createList = useCallback(
    async (listName: string, color?: string, emoji?: string) => {
      if (!db || !userId) return null;
      const newList = await createShoppingList(db, userId, listName, color, emoji);
      // Fire-and-forget sync to Firestore; keep same listId
      try {
        await createShoppingListFirestore(userId, newList);
      } catch (e) {
        // Ignore Firestore errors for offline/permissions; local is source of truth
        console.warn("Failed to sync list to Firestore:", e);
      }
      setLists((prev) => [newList, ...prev]);
      return newList;
    },
    [db, userId]
  );

  /**
   * Update a shopping list
   */
  const updateList = useCallback(
    async (listId: string, updates: { listName?: string; color?: string; emoji?: string }) => {
      if (!db || !userId) return;
      const updated = await updateShoppingList(db, userId, listId, updates);
      if (!updated) return;
      // Attempt to sync patch to Firestore
      try {
        if (userId) {
          await updateShoppingListFirestore(userId, listId, updates);
        }
      } catch (e) {
        console.warn("Failed to sync list update to Firestore:", e);
      }
      setLists((prev) =>
        prev.map((list) =>
          list.listId === listId
            ? { ...list, ...updates, updatedAt: new Date().toISOString() }
            : list
        )
      );
      if (currentList?.listId === listId) {
        setCurrentList((prev) => (prev ? { ...prev, ...updates } : null));
      }
    },
    [db, currentList, userId]
  );

  /**
   * Delete a shopping list
   */
  const deleteList = useCallback(
    async (listId: string) => {
      if (!db || !userId) return;
      const deleted = await deleteShoppingList(db, userId, listId);
      if (!deleted) return;
      try {
        if (userId) {
          await deleteShoppingListFirestore(userId, listId);
        }
      } catch (e) {
        console.warn("Failed to delete list in Firestore:", e);
      }
      setLists((prev) => prev.filter((list) => list.listId !== listId));
      if (currentList?.listId === listId) {
        setCurrentList(null);
        setCurrentItems([]);
      }
    },
    [db, currentList, userId]
  );

  /**
   * Load a specific list
   */
  const loadList = useCallback(
    async (listId: string) => {
      if (!db || !userId) return;
      setLoading(true);
      try {
        await loadOwnedShoppingListState(
          db, userId, listId, setCurrentList, setCurrentItems
        );
      } finally {
        setLoading(false);
      }
    },
    [db, userId]
  );

  /**
   * Add a product to a list
   */
  const addItem = useCallback(
    async (listId: string, product: Product, quantity: number = 1, note?: string) => {
      if (!db || !userId) {
        console.error('[useShoppingList] addItem called but db is not ready!', { listId, product: product.productName, quantity });
        throw new Error('Database not ready');
      }
      console.log('[useShoppingList] addItem called:', { listId, productName: product.productName, quantity, note });
      try {
        const added = await addItemToList(db, userId, listId, product, quantity, note);
        if (!added) return;
        console.log('[useShoppingList] Successfully added item to database');
      } catch (err) {
        console.error('[useShoppingList] Failed to add item to database:', err);
        throw err;
      }

      // Sync to Firestore (non-blocking)
      try {
        const uid = lists.find((l) => l.listId === listId)?.userId || (await ensureUid());
        if (uid) {
          console.log('[useShoppingList] Syncing to Firestore:', { uid, listId });
          await addItemToListFirestore(uid, listId, product, quantity, note);
        }
      } catch (e) {
        console.warn("Failed to sync item add to Firestore:", e);
      }

      // If this is the current list, refresh items
      if (currentList?.listId === listId) {
        const items = await getListItems(db, userId, listId);
        setCurrentItems(items);
      }
    },
    [db, userId, currentList, lists, ensureUid]
  );

  /**
   * Update item quantity
   */
  const updateQuantity = useCallback(
    async (listId: string, barcode: string, quantity: number) => {
      if (!db || !userId) {
        console.error('[useShoppingList] updateQuantity called but db is not ready!', { listId, barcode, quantity });
        throw new Error('Database not ready');
      }
      console.log('[useShoppingList] updateQuantity called:', { listId, barcode, quantity });
      
      try {
        const updated = await updateItemQuantity(db, userId, listId, barcode, quantity);
        if (!updated) return;
        console.log('[useShoppingList] Successfully updated quantity in database');
      } catch (err) {
        console.error('[useShoppingList] Failed to update quantity in database:', err);
        throw err;
      }

      try {
        const uid = lists.find((l) => l.listId === listId)?.userId || (await ensureUid());
        if (uid) {
          console.log('[useShoppingList] Syncing quantity to Firestore');
          await updateItemQuantityFirestore(uid, listId, barcode, quantity);
        }
      } catch (e) {
        console.warn("Failed to sync quantity to Firestore:", e);
      }

      if (currentList?.listId === listId) {
        setCurrentItems((prev) =>
          prev.map((item) =>
            item.barcode === barcode ? { ...item, quantity } : item
          )
        );
      }
    },
    [db, userId, currentList, lists, ensureUid]
  );

  /**
   * Update item note
   */
  const updateNote = useCallback(
    async (listId: string, barcode: string, note: string | null) => {
      if (!db || !userId) return;
      const updated = await updateItemNote(db, userId, listId, barcode, note ?? null);
      if (!updated) return;

      try {
        const uid = lists.find((l) => l.listId === listId)?.userId || (await ensureUid());
        if (uid) await updateItemNoteFirestore(uid, listId, barcode, note ?? null);
      } catch (e) {
        console.warn("Failed to sync note to Firestore:", e);
      }

      if (currentList?.listId === listId) {
        setCurrentItems((prev) =>
          prev.map((item) =>
            item.barcode === barcode ? { ...item, note: note ?? undefined } : item
          )
        );
      }
    },
    [db, userId, currentList, lists, ensureUid]
  );

  const setItemSchedule = useCallback(
    async (
      listId: string,
      barcode: string,
      plannedPurchaseDate: string | null,
      recurrenceInterval: ShoppingListRecurrence | null,
      recurrenceAnchorDate?: string | null
    ) => {
      if (!db || !userId) return false;
      const updated = await updateItemSchedule(
        db,
        userId,
        listId,
        barcode,
        plannedPurchaseDate,
        recurrenceInterval,
        recurrenceAnchorDate
      );
      if (!updated) return false;

      const nextAnchorDate = recurrenceInterval
        ? recurrenceAnchorDate ?? plannedPurchaseDate
        : null;
      try {
        await updateItemScheduleFirestore(userId, listId, barcode, {
          plannedPurchaseDate,
          recurrenceInterval,
          recurrenceAnchorDate: nextAnchorDate,
        });
      } catch (e) {
        console.warn("Failed to sync item schedule to Firestore:", e);
      }

      if (currentList?.listId === listId) {
        setCurrentItems((prev) =>
          prev.map((item) =>
            item.barcode === barcode
              ? {
                  ...item,
                  plannedPurchaseDate,
                  recurrenceInterval,
                  recurrenceAnchorDate: nextAnchorDate,
                }
              : item
          )
        );
      }
      return true;
    },
    [db, userId, currentList]
  );

  const scheduleNextOccurrence = useCallback(
    async (listId: string, barcode: string) => {
      if (!db || !userId) return null;
      const item =
        currentItems.find(
          (currentItem) =>
            currentItem.listId === listId && currentItem.barcode === barcode
        ) ?? (await getItemInList(db, userId, listId, barcode));
      if (
        !item?.recurrenceInterval ||
        !item.recurrenceAnchorDate ||
        !item.plannedPurchaseDate
      ) {
        return null;
      }

      const nextDate = await scheduleNextItemOccurrence(
        db,
        userId,
        listId,
        barcode
      );
      if (!nextDate) return null;

      try {
        await updateItemScheduleFirestore(userId, listId, barcode, {
          plannedPurchaseDate: nextDate,
          recurrenceInterval: item.recurrenceInterval,
          recurrenceAnchorDate: item.recurrenceAnchorDate,
          isChecked: false,
        });
      } catch (e) {
        console.warn("Failed to sync next item occurrence to Firestore:", e);
      }

      if (currentList?.listId === listId) {
        setCurrentItems((prev) =>
          prev.map((currentItem) =>
            currentItem.barcode === barcode
              ? { ...currentItem, plannedPurchaseDate: nextDate, isChecked: false }
              : currentItem
          )
        );
      }
      return nextDate;
    },
    [db, userId, currentItems, currentList]
  );

  /**
   * Toggle item checked state
   */
  const toggleChecked = useCallback(
    async (listId: string, barcode: string) => {
      if (!db || !userId) return;
      const newState = await toggleItemChecked(db, userId, listId, barcode);
      if (newState === null) return false;

      try {
        const uid = lists.find((l) => l.listId === listId)?.userId || (await ensureUid());
        if (uid) await toggleItemCheckedFirestore(uid, listId, barcode);
      } catch (e) {
        console.warn("Failed to sync check toggle to Firestore:", e);
      }

      if (currentList?.listId === listId) {
        setCurrentItems((prev) =>
          prev.map((item) =>
            item.barcode === barcode ? { ...item, isChecked: newState } : item
          )
        );
      }
      return newState;
    },
    [db, userId, currentList, lists, ensureUid]
  );

  /**
   * Remove an item from a list
   */
  const removeItem = useCallback(
    async (listId: string, barcode: string) => {
      if (!db || !userId) return;
      const removed = await removeItemFromList(db, userId, listId, barcode);
      if (!removed) return;

      try {
        const uid = lists.find((l) => l.listId === listId)?.userId || (await ensureUid());
        if (uid) await removeItemFromListFirestore(uid, listId, barcode);
      } catch (e) {
        console.warn("Failed to sync item removal to Firestore:", e);
      }

      if (currentList?.listId === listId) {
        setCurrentItems((prev) =>
          prev.filter((item) => item.barcode !== barcode)
        );
      }
    },
    [db, userId, currentList, lists, ensureUid]
  );

  /**
   * Clear checked items
   */
  const clearChecked = useCallback(
    async (listId: string) => {
      if (!db || !userId) return;
      const cleared = await clearCheckedItems(db, userId, listId);
      if (!cleared) return;

      try {
        const uid = lists.find((l) => l.listId === listId)?.userId || (await ensureUid());
        if (uid) await clearCheckedItemsFirestore(uid, listId);
      } catch (e) {
        console.warn("Failed to sync clear checked to Firestore:", e);
      }

      if (currentList?.listId === listId) {
        setCurrentItems((prev) => prev.filter((item) => !item.isChecked));
      }
    },
    [db, userId, currentList, lists, ensureUid]
  );

  /**
   * Clear all items
   */
  const clearAll = useCallback(
    async (listId: string) => {
      if (!db || !userId) return;
      const cleared = await clearAllItems(db, userId, listId);
      if (!cleared) return;

      try {
        const uid = lists.find((l) => l.listId === listId)?.userId || (await ensureUid());
        if (uid) await clearAllItemsFirestore(uid, listId);
      } catch (e) {
        console.warn("Failed to sync clear all to Firestore:", e);
      }

      if (currentList?.listId === listId) {
        setCurrentItems([]);
      }
    },
    [db, userId, currentList, lists, ensureUid]
  );

  /**
   * Get item count for a list
   */
  const getItemCount = useCallback(
    async (listId: string) => {
      if (!db || !userId) return 0;
      return await getListItemCount(db, userId, listId);
    },
    [db, userId]
  );

  /**
   * Get a single item by barcode within the given list
   */
  const getItem = useCallback(
    async (listId: string, barcode: string) => {
      if (!db || !userId) {
        console.warn('[useShoppingList] getItem called but db is not ready, returning null', { listId, barcode });
        return null;
      }
      console.log('[useShoppingList] getItem called:', { listId, barcode });
      const item = await getItemInList(db, userId, listId, barcode);
      console.log('[useShoppingList] getItem result:', { barcode, exists: !!item, quantity: item?.quantity });
      return item;
    },
    [db, userId]
  );

  return {
    ready: isDbReady && !!userId,
    loading,
    loadError,
    lists,
    currentList,
    currentItems,
    refreshLists,
    createList,
    updateList,
    deleteList,
    loadList,
    addItem,
    updateQuantity,
    updateNote,
    setItemSchedule,
    scheduleNextOccurrence,
    toggleChecked,
    removeItem,
    clearChecked,
    clearAll,
    getItemCount,
    getItem,
    // Backfill all local lists/items to Firestore
    syncAllToFirestore: async () => {
      const uid = await ensureUid();
      if (!uid || !db) return;
      // Ensure we have latest lists
      if (lists.length === 0) {
        await refreshLists();
      }
      for (const l of lists) {
        try {
          // Push list doc
          await createShoppingListFirestore(uid, {
            listId: l.listId,
            userId: uid,
            listName: l.listName,
            color: l.color,
            emoji: l.emoji,
            createdAt: l.createdAt,
            updatedAt: l.updatedAt,
          });
          // Push items
          const items = await getListItems(db, uid, l.listId);
          for (const it of items) {
            await upsertItemInListFirestore(uid, l.listId, {
              listId: l.listId,
              barcode: it.barcode,
              productName: it.productName,
              brand: it.brand,
              quantity: it.quantity,
              note: it.note,
              isChecked: it.isChecked,
              productJson: it.productJson,
              addedAt: it.addedAt,
              updatedAt: it.updatedAt,
              plannedPurchaseDate: it.plannedPurchaseDate ?? null,
              recurrenceInterval: it.recurrenceInterval ?? null,
              recurrenceAnchorDate: it.recurrenceAnchorDate ?? null,
            });
          }
        } catch (e) {
          console.warn("Backfill failed for list", l.listId, e);
        }
      }
    },
  };
}
