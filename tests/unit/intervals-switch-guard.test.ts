import { describe, expect, it, vi } from "vitest";
import { fakeDb } from "./fake-db";

// Overstappen naar intervals.icu zonder dat de ritten daar zelf binnenkomen
// (Karen, 2026-12-02): de controle vooraf, de herkenning in de sync, de pop-up,
// en de nabewerking die niets meer wist.

const fetchActivities = vi.hoisted(() => vi.fn());
vi.mock("@/lib/intervals/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/intervals/client")>()),
  fetchIntervalsActivities: fetchActivities,
}));

const { intervalsCoverage, checkIntervalsCoverage, SWITCH_BLOCKED_ERROR, SWITCH_UNREACHABLE_ERROR } =
  await import("@/lib/intervals/switch-check");
const { stravaStubsOnly } = await import("@/lib/intervals/rides");
const { pickStubNotices } = await import("@/lib/intervals/stub-notices");
const { staleClimbedCols } = await import("@/lib/cols/detector");
const { isFrozenAwardWeek } = await import("@/lib/achievements/awards");

const A = "00000000-0000-0000-0000-00000000000a";
const NOW = new Date("2026-12-03T12:00:00Z");

function day(daysAgo: number, hour = 7) {
  const at = new Date(NOW.getTime() - daysAgo * 86400_000);
  at.setUTCHours(hour, 0, 0, 0);
  return at;
}

function stravaRide(id: number, daysAgo: number) {
  return {
    id,
    start_date: day(daysAgo).toISOString(),
    distance_m: 40_000,
    moving_time_seconds: 4_800,
    sport_type: "Ride",
  };
}

function garmin(id: string, daysAgo: number) {
  const start = day(daysAgo);
  return {
    id,
    type: "Ride",
    source: "GARMIN_CONNECT",
    start_date: start.toISOString(),
    start_date_local: start.toISOString().slice(0, 19),
    distance: 40_050,
    moving_time: 4_790,
  };
}

function stub(id: string, daysAgo: number) {
  const start = day(daysAgo);
  return {
    id,
    source: "STRAVA",
    _note: "STRAVA activities are not available via the API",
    start_date_local: start.toISOString().slice(0, 19),
  };
}

describe("controle vóór de overstap", () => {
  it("houdt tegen als intervals.icu de ritten alleen via Strava kent", () => {
    const strava = [stravaRide(1, 3), stravaRide(2, 10), stravaRide(3, 20)];
    const coverage = intervalsCoverage(A, strava, [stub("i201", 3), stub("i202", 10), stub("i203", 20)], NOW);
    expect(coverage).toMatchObject({ stravaRides: 3, covered: 0, stubs: 3, usable: 0, ok: false });
  });

  it("laat door als de ritten rechtstreeks binnenkomen, ook met stubs ernaast", () => {
    const strava = [stravaRide(1, 3), stravaRide(2, 10), stravaRide(3, 20)];
    const activities = [garmin("i101", 3), stub("i201", 3), garmin("i102", 10), stub("i202", 10), stub("i203", 20)];
    const coverage = intervalsCoverage(A, strava, activities, NOW);
    expect(coverage.covered).toBe(2);
    expect(coverage.ok).toBe(true);
  });

  it("laat de rit van vandaag buiten beschouwing: die kan nog onderweg zijn", () => {
    const strava = [stravaRide(1, 0), stravaRide(2, 3), stravaRide(3, 10)];
    const coverage = intervalsCoverage(A, strava, [garmin("i102", 3), garmin("i103", 10)], NOW);
    expect(coverage).toMatchObject({ stravaRides: 2, covered: 2, ok: true });
  });

  it("kijkt naar de stubs als er (bijna) geen Strava-ritten in ZWB staan", () => {
    expect(intervalsCoverage(A, [], [stub("i201", 3), stub("i202", 5)], NOW).ok).toBe(false);
    expect(intervalsCoverage(A, [], [stub("i201", 3), garmin("i101", 5), garmin("i102", 6)], NOW).ok).toBe(true);
    expect(intervalsCoverage(A, [], [], NOW).ok).toBe(true);
  });

  it("haalt op en geeft de korte melding terug", async () => {
    const db = fakeDb({ strava_activities: [stravaRide(1, 3), stravaRide(2, 10), { ...stravaRide(-5, 4) }] });
    fetchActivities.mockResolvedValueOnce([stub("i201", 3), stub("i202", 10)]);
    const blocked = await checkIntervalsCoverage(db, A, { api_key: "k", athlete_id: "i1" }, NOW);
    expect(blocked).toMatchObject({ ok: false, error: SWITCH_BLOCKED_ERROR });

    fetchActivities.mockRejectedValueOnce(new Error("500"));
    const down = await checkIntervalsCoverage(db, A, { api_key: "k", athlete_id: "i1" }, NOW);
    expect(down).toMatchObject({ ok: false, error: SWITCH_UNREACHABLE_ERROR });

    fetchActivities.mockResolvedValueOnce([garmin("i101", 3), garmin("i102", 10)]);
    const fine = await checkIntervalsCoverage(db, A, { api_key: "k", athlete_id: "i1" }, NOW);
    expect(fine.ok).toBe(true);
  });
});

describe("herkenning in de sync", () => {
  it("ziet twee dagen met alleen stubs als patroon", () => {
    expect(stravaStubsOnly([stub("i201", 2), stub("i202", 5)], NOW)).toBe(true);
    expect(stravaStubsOnly([stub("i201", 2)], NOW)).toBe(false);
    expect(stravaStubsOnly([stub("i201", 2), stub("i202", 5), garmin("i101", 6)], NOW)).toBe(false);
    // Ouder dan twee weken telt niet.
    expect(stravaStubsOnly([stub("i201", 20), stub("i202", 25)], NOW)).toBe(false);
  });
});

describe("pop-up bij alleen stubs", () => {
  it("slaat wie hem onlangs kreeg over en kiest de tekst", () => {
    const B = "b";
    const C = "c";
    const picked = pickStubNotices(new Map([[A, 3], [B, 2], [C, 4]]), new Set([B]), new Set([C]));
    expect(picked).toEqual([
      { profileId: A, share: "all" },
      { profileId: C, share: "part" },
    ]);
  });
});

describe("nabewerking wist niet meer", () => {
  it("laat een col staan als de rit die hem bewees weg is", () => {
    const stale = staleClimbedCols(
      [
        { col_slug: "vam", first_activity_id: null, last_activity_id: null },
        { col_slug: "posbank", first_activity_id: 11, last_activity_id: 12 },
        { col_slug: "alpe", first_activity_id: 13, last_activity_id: 13 },
      ],
      new Set(["alpe"]),
    );
    expect(stale).toEqual(["posbank"]);
  });

  it("zet weekbadges veertien dagen na het einde van de week vast", () => {
    // Week van 16 november eindigt 23 november; vast vanaf 7 december.
    expect(isFrozenAwardWeek("2026-11-16", new Date("2026-12-06T23:00:00Z"))).toBe(false);
    expect(isFrozenAwardWeek("2026-11-16", new Date("2026-12-07T00:00:00Z"))).toBe(true);
  });
});
