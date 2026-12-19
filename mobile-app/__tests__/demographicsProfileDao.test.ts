import { upsertDemographicsProfile } from "@/services/sqlDatabase/profiles.dao";
import type { SQLiteDatabase } from "expo-sqlite";

describe("upsertDemographicsProfile", () => {
  it("reassigns the local demographics row to the user saving it", async () => {
    const runAsync = jest.fn().mockResolvedValue(undefined);
    const db = { runAsync } as unknown as SQLiteDatabase;

    await upsertDemographicsProfile(db, "current-user", {
      ageBand: "26-35",
      sex: "female",
      guardrailLevel: "moderate",
    });

    const [query, parameters] = runAsync.mock.calls[0];
    expect(query).toContain("user_id=excluded.user_id");
    expect(parameters[0]).toBe("current-user");
  });
});
