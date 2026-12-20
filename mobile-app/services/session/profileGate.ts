import { normalizePath } from "@/services/session/routeAccess";

export type ProfileGate =
  | "loading"
  | "needs-onboarding"
  | "needs-demographics"
  | "ready";

type ProfileGateInput = {
  userId?: string;
  isDbReady: boolean;
  isHydrated: boolean;
  profiles: Array<{ profileId: string }>;
};

export function resolveProfileGate({
  userId,
  isDbReady,
  isHydrated,
  profiles,
}: ProfileGateInput): ProfileGate {
  if (!userId || !isDbReady || !isHydrated) return "loading";
  if (profiles.length === 0) return "needs-onboarding";
  if (!profiles.some((profile) => profile.profileId === "demographics")) {
    return "needs-demographics";
  }
  return "ready";
}

export function getProfileGateRedirect(
  gate: ProfileGate,
  pathname: string
): string | null {
  const path = normalizePath(pathname);

  if (
    gate === "needs-onboarding" &&
    path !== "/onboarding" &&
    path !== "/demographics"
  ) {
    return "/(app)/onboarding";
  }

  if (
    gate === "needs-demographics" &&
    path !== "/demographics" &&
    path !== "/nutritionalProfiles"
  ) {
    return "/(app)/demographics";
  }

  if (gate === "ready" && path === "/onboarding") {
    return "/(app)/(tabs)";
  }

  return null;
}
