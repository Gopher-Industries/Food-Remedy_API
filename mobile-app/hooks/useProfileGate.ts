import { useMemo } from "react";
import { useSQLiteDatabase } from "@/components/providers/SQLiteDatabaseProvider";
import { useAuth } from "@/components/providers/AuthProvider";
import { useProfile } from "@/components/providers/ProfileProvider";
import { resolveProfileGate } from "@/services/session/profileGate";
import type { ProfileGate } from "@/services/session/profileGate";

export function useProfileGate() {
  const { isDbReady } = useSQLiteDatabase();
  const { user } = useAuth();
  const { profiles, isHydrated } = useProfile();

  const gate: ProfileGate = useMemo(
    () =>
      resolveProfileGate({
        userId: user?.uid,
        isDbReady,
        isHydrated,
        profiles,
      }),
    [user?.uid, isDbReady, isHydrated, profiles]
  );

  return {
    gate,
    profiles,
    userId: user?.uid,
  };
}
