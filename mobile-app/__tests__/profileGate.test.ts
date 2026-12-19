import {
  getProfileGateRedirect,
  resolveProfileGate,
} from "@/services/session/profileGate";

describe("profile gate", () => {
  it("waits until auth, local database, and profile hydration are ready", () => {
    expect(
      resolveProfileGate({
        userId: "user-1",
        isDbReady: true,
        isHydrated: false,
        profiles: [],
      })
    ).toBe("loading");
  });

  it("sends a user with no profile to onboarding", () => {
    expect(
      resolveProfileGate({
        userId: "user-1",
        isDbReady: true,
        isHydrated: true,
        profiles: [],
      })
    ).toBe("needs-onboarding");
  });

  it("sends a user without demographics to the demographics step", () => {
    expect(
      resolveProfileGate({
        userId: "user-1",
        isDbReady: true,
        isHydrated: true,
        profiles: [{ profileId: "self" }],
      })
    ).toBe("needs-demographics");
  });

  it("allows a complete profile through the gate", () => {
    expect(
      resolveProfileGate({
        userId: "user-1",
        isDbReady: true,
        isHydrated: true,
        profiles: [{ profileId: "self" }, { profileId: "demographics" }],
      })
    ).toBe("ready");
  });

  it.each([
    ["needs-onboarding", "/(app)/(tabs)", "/(app)/onboarding"],
    ["needs-demographics", "/(app)/(tabs)", "/(app)/demographics"],
    ["ready", "/onboarding", "/(app)/(tabs)"],
  ] as const)(
    "redirects %s from %s to the correct next route",
    (gate, pathname, expected) => {
      expect(getProfileGateRedirect(gate, pathname)).toBe(expected);
    }
  );

  it("does not redirect away from the required onboarding step", () => {
    expect(getProfileGateRedirect("needs-onboarding", "/onboarding")).toBeNull();
    expect(
      getProfileGateRedirect("needs-demographics", "/demographics")
    ).toBeNull();
  });

  it("allows setup screens to link between profile and demographics steps", () => {
    expect(
      getProfileGateRedirect("needs-onboarding", "/demographics")
    ).toBeNull();
    expect(
      getProfileGateRedirect("needs-demographics", "/nutritionalProfiles")
    ).toBeNull();
  });
});
