import type { SQLiteDatabase } from "expo-sqlite";

export async function migrateShoppingListRecurrence(
  db: SQLiteDatabase
): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>(
    "PRAGMA table_info('shopping_list_items');"
  );
  const columnNames = new Set(columns.map((column) => column.name));

  if (!columnNames.has("planned_purchase_date")) {
    await db.execAsync(
      "ALTER TABLE shopping_list_items ADD COLUMN planned_purchase_date TEXT;"
    );
  }
  if (!columnNames.has("recurrence_interval")) {
    await db.execAsync(
      "ALTER TABLE shopping_list_items ADD COLUMN recurrence_interval TEXT;"
    );
  }
  if (!columnNames.has("recurrence_anchor_date")) {
    await db.execAsync(
      "ALTER TABLE shopping_list_items ADD COLUMN recurrence_anchor_date TEXT;"
    );
  }
}
