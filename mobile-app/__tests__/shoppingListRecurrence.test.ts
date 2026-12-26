import {
  getNextRecurrenceDate,
  getShoppingListRecurrenceLabel,
} from "@/services/sqlDatabase/shoppingListRecurrence";
import {
  scheduleNextItemOccurrence,
  updateItemSchedule,
  upsertListItem,
} from "@/services/sqlDatabase/shoppingList.dao";
import { migrateShoppingListRecurrence } from "@/services/sqlDatabase/shoppingListRecurrenceMigration";
import type { SQLiteDatabase } from "expo-sqlite";

describe("shopping-list recurrence dates", () => {
  it("advances weekly and every-two-week schedules", () => {
    expect(
      getNextRecurrenceDate("2026-01-05", "weekly", "2026-01-05")
    ).toBe("2026-01-12");
    expect(
      getNextRecurrenceDate("2026-01-05", "biweekly", "2026-01-19")
    ).toBe("2026-02-02");
  });

  it("keeps a monthly end-of-month anchor across shorter months", () => {
    expect(
      getNextRecurrenceDate("2026-01-31", "monthly", "2026-01-31")
    ).toBe("2026-02-28");
    expect(
      getNextRecurrenceDate("2026-01-31", "monthly", "2026-02-28")
    ).toBe("2026-03-31");
  });

  it("skips missed weekly dates and returns the next future occurrence", () => {
    expect(
      getNextRecurrenceDate("2026-01-05", "weekly", "2026-01-27")
    ).toBe("2026-02-02");
  });

  it("provides readable schedule labels", () => {
    expect(getShoppingListRecurrenceLabel("weekly")).toBe("Weekly");
    expect(getShoppingListRecurrenceLabel("biweekly")).toBe("Every 2 weeks");
    expect(getShoppingListRecurrenceLabel("monthly")).toBe("Monthly");
  });
});

describe("shopping-list recurrence persistence", () => {
  it("includes planned date and recurrence fields when syncing items into SQLite", async () => {
    const db = {
      getFirstAsync: jest.fn().mockResolvedValue({ owned: 1 }),
      runAsync: jest.fn().mockResolvedValue(undefined),
    };

    await upsertListItem(db as unknown as SQLiteDatabase, "user-1", {
      listId: "list-1",
      barcode: "123",
      productName: "Rice",
      brand: null,
      quantity: 2,
      isChecked: false,
      productJson: "{}",
      addedAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      plannedPurchaseDate: "2026-01-31",
      recurrenceInterval: "monthly",
      recurrenceAnchorDate: "2026-01-31",
    });

    const [sql, values] = db.runAsync.mock.calls[0];
    expect(sql).toContain("planned_purchase_date = excluded.planned_purchase_date");
    expect(values).toEqual(
      expect.arrayContaining(["2026-01-31", "monthly"])
    );
  });

  it("clears recurrence while keeping a one-time planned date", async () => {
    const db = {
      getFirstAsync: jest.fn().mockResolvedValue({ owned: 1 }),
      runAsync: jest.fn().mockResolvedValue(undefined),
    };

    await updateItemSchedule(
      db as unknown as SQLiteDatabase,
      "user-1",
      "list-1",
      "123",
      "2026-01-31",
      null
    );

    expect(db.runAsync.mock.calls[0][0]).toContain(
      "recurrence_interval = ?"
    );
    expect(db.runAsync.mock.calls[0][1]).toEqual(
      expect.arrayContaining(["2026-01-31", null])
    );
  });

  it("advances a completed recurring item and removes it from the current cart", async () => {
    const db = {
      getAllAsync: jest.fn().mockResolvedValue([
        {
          planned_purchase_date: "2026-01-31",
          recurrence_interval: "monthly",
          recurrence_anchor_date: "2026-01-31",
        },
      ]),
      runAsync: jest.fn().mockResolvedValue({ changes: 1 }),
    };

    await expect(
      scheduleNextItemOccurrence(
        db as unknown as SQLiteDatabase,
        "user-1",
        "list-1",
        "123",
        new Date(2026, 0, 31, 12)
      )
    ).resolves.toBe("2026-02-28");

    expect(db.runAsync.mock.calls[0][0]).toContain(
      "SET planned_purchase_date = ?, is_checked = 0"
    );
    expect(db.runAsync.mock.calls[0][1][0]).toBe("2026-02-28");
    expect(db.runAsync.mock.calls[0][0]).toContain(
      "AND planned_purchase_date = ? AND recurrence_interval = ?"
    );
  });
});

describe("shopping-list recurrence database migration", () => {
  it("adds recurrence columns to an existing shopping-list schema", async () => {
    const db = {
      getAllAsync: jest.fn().mockResolvedValue([
        { name: "list_id" },
        { name: "barcode" },
        { name: "product_name" },
      ]),
      execAsync: jest.fn().mockResolvedValue(undefined),
    };

    await migrateShoppingListRecurrence(
      db as unknown as SQLiteDatabase
    );

    expect(db.execAsync).toHaveBeenCalledTimes(3);
    expect(db.execAsync).toHaveBeenCalledWith(
      expect.stringContaining("planned_purchase_date")
    );
    expect(db.execAsync).toHaveBeenCalledWith(
      expect.stringContaining("recurrence_interval")
    );
    expect(db.execAsync).toHaveBeenCalledWith(
      expect.stringContaining("recurrence_anchor_date")
    );
  });

  it("does not alter a database that already has the schedule columns", async () => {
    const db = {
      getAllAsync: jest.fn().mockResolvedValue([
        { name: "planned_purchase_date" },
        { name: "recurrence_interval" },
        { name: "recurrence_anchor_date" },
      ]),
      execAsync: jest.fn().mockResolvedValue(undefined),
    };

    await migrateShoppingListRecurrence(
      db as unknown as SQLiteDatabase
    );

    expect(db.execAsync).not.toHaveBeenCalled();
  });
});
