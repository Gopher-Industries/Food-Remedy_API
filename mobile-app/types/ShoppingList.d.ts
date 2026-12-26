// Shopping List Type Definitions

export interface ShoppingList {
  listId: string;
  userId: string;
  listName: string;
  color?: string;
  emoji?: string;
  createdAt: string;
  updatedAt: string;
}

export type ShoppingListRecurrence = "weekly" | "biweekly" | "monthly";

export interface ShoppingListItem {
  listId: string;
  barcode: string;
  productName: string;
  brand: string | null;
  quantity: number;
  note?: string;
  isChecked: boolean;
  productJson: string;
  addedAt: string;
  updatedAt: string;
  plannedPurchaseDate?: string | null;
  recurrenceInterval?: ShoppingListRecurrence | null;
  recurrenceAnchorDate?: string | null;
}
