import { describe, expect, it } from "vitest";
import { pickStaleDrafts } from "@/lib/training/stale-drafts";
import { isUnreadableStravaStub, pickUnreadableRideProfiles } from "@/lib/training/unreadable-rides";
import { evaluateAiAuthFailures, evaluateTrainingCron } from "@/lib/health/checks";

const stub = (profile_id: string, day: string) => ({
  profile_id,
  start_date_local: `${day}T10:00:00`,
  type: null,
  source: "STRAVA",
});
const ride = (profile_id: string, day: string) => ({
  profile_id,
  start_date_local: `${day}T18:00:00`,
  type: "VirtualRide",
  source: "ZWIFT",
});

describe("pickUnreadableRideProfiles", () => {
  it("telt dagen met alleen lege Strava-rijen bij een lid zonder Strava", () => {
    const result = pickUnreadableRideProfiles(
      [stub("a", "2026-11-28"), stub("a", "2026-11-29"), stub("a", "2026-11-29")],
      [],
    );
    expect(result.get("a")).toBe(2);
  });

  it("negeert een dag met ook een leesbare rit (toestel rechtstreeks én via Strava)", () => {
    const result = pickUnreadableRideProfiles(
      [stub("a", "2026-11-28"), ride("a", "2026-11-28"), stub("a", "2026-11-29"), ride("a", "2026-11-29")],
      [],
    );
    expect(result.has("a")).toBe(false);
  });

  it("negeert een lid met een gewone Strava-koppeling, maar niet met ritten via intervals.icu", () => {
    const rows = [stub("a", "2026-11-28"), stub("a", "2026-11-29"), stub("b", "2026-11-28"), stub("b", "2026-11-29")];
    const result = pickUnreadableRideProfiles(rows, [
      { profile_id: "a", rides_via_intervals: false },
      { profile_id: "b", rides_via_intervals: true },
    ]);
    expect(result.has("a")).toBe(false);
    expect(result.get("b")).toBe(2);
  });

  it("vraagt minstens twee dagen", () => {
    expect(pickUnreadableRideProfiles([stub("a", "2026-11-28")], []).size).toBe(0);
  });

  it("herkent een stub ook aan de _note", () => {
    expect(isUnreadableStravaStub({ type: null, source: null, note: "STRAVA activities are not available" })).toBe(true);
    expect(isUnreadableStravaStub({ type: "Ride", source: "STRAVA" })).toBe(false);
  });
});

describe("pickStaleDrafts", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const plan = (over: Partial<Parameters<typeof pickStaleDrafts>[0][number]>) => ({
    profile_id: "a",
    status: "draft",
    parent_plan_id: null,
    end_date: "2027-01-14",
    created_at: "2026-10-22T10:00:00Z",
    ...over,
  });

  it("meldt een concept dat langer dan drie dagen ligt", () => {
    expect(pickStaleDrafts([plan({})], "2026-12-01", now).get("a")).toBe(1);
  });

  it("slaat jonge, afgeleide, verlopen en gepubliceerde schema's over", () => {
    const result = pickStaleDrafts(
      [
        plan({ created_at: "2026-11-29T13:00:00Z" }),
        plan({ parent_plan_id: "p" }),
        plan({ end_date: "2026-11-30" }),
        plan({ status: "published" }),
      ],
      "2026-12-01",
      now,
    );
    expect(result.size).toBe(0);
  });
});

describe("evaluateTrainingCron", () => {
  it("faalt onder de helft van het daggemiddelde (9-10 november: 6 tegen 23)", () => {
    expect(evaluateTrainingCron(6, 161).ok).toBe(false);
  });

  it("is ok bij een gewone nacht", () => {
    expect(evaluateTrainingCron(22, 161)).toMatchObject({ source: "training_cron", ok: true });
  });

  it("telt een stille week niet als storing", () => {
    expect(evaluateTrainingCron(0, 14).ok).toBe(true);
  });
});

describe("evaluateAiAuthFailures", () => {
  it("faalt vanaf twee 401's", () => {
    expect(evaluateAiAuthFailures(1).ok).toBe(true);
    expect(evaluateAiAuthFailures(4)).toMatchObject({ source: "ai_auth", ok: false });
  });
});
