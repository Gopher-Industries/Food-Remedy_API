jest.mock("@/config/firebaseConfig", () => ({ fdb: {} }));
jest.mock("firebase/firestore", () => ({
  doc: jest.fn(() => ({ path: "shopping-list-item" })),
  updateDoc: jest.fn().mockResolvedValue(undefined),
}));

import { updateDoc } from "firebase/firestore";
import { updateItemScheduleFirestore } from "@/services/database/user/shoppingLists";

describe("shopping-list recurrence Firestore sync", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("syncs planned dates and recurrence settings", async () => {
    await updateItemScheduleFirestore("user-1", "list-1", "123", {
      plannedPurchaseDate: "2026-01-31",
      recurrenceInterval: "monthly",
      recurrenceAnchorDate: "2026-01-31",
    });

    expect(updateDoc).toHaveBeenCalledWith(
      { path: "shopping-list-item" },
      expect.objectContaining({
        plannedPurchaseDate: "2026-01-31",
        recurrenceInterval: "monthly",
        recurrenceAnchorDate: "2026-01-31",
        updatedAt: expect.any(String),
      })
    );
  });
});
