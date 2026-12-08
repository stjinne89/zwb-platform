import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./fake-db";

const NOW = new Date("2026-12-08T18:00:00Z");
const A = "00000000-0000-0000-0000-00000000000a";

const mocks = vi.hoisted(() => ({
  listed: [] as Array<Record<string, unknown>>,
  listOk: true,
  pause: false,
  ingested: [] as number[],
  ingest: null as null | ((id: number) => Record<string, unknown>),
  db: null as null | { tables: Record<string, Array<Record<string, unknown>>> },
}));

vi.mock("@/lib/strava/client", () => ({ accessTokenFor: vi.fn(async () => "token") }));
vi.mock("@/lib/strava/activity-api", () => ({
  fetchRecentStravaActivities: vi.fn(async () =>
    mocks.listOk
      ? { ok: true, activities: mocks.listed, usage: null }
      : { ok: false, status: 500, error: "kapot" },
  ),
}));
vi.mock("@/lib/strava/rate-limit-budget", () => ({
  loadRateLimitUsage: vi.fn(async () => null),
  shouldPauseForRateLimit: vi.fn(() => ({ pause: mocks.pause })),
}));
vi.mock("@/lib/strava/ingest-activity", () => ({
  ingestStravaActivity: vi.fn(async (_admin: unknown, target: { profileId: string }, id: number) => {
    mocks.ingested.push(id);
    if (mocks.ingest) return mocks.ingest(id);
    mocks.db!.tables.strava_activities.push({
      id,
      profile_id: target.profileId,
      start_date: "2026-12-08T12:03:00Z",
      distance_m: 20000,
      moving_time_seconds: 3600,
      raw: { id, sport_type: "Ride" },
    });
    return { status: "stored", activityId: id, efforts: 0 };
  }),
}));

const { importStravaStubRides, planStubImports, isStubRideCandidate, STRAVA_STUB_RIDE_MARKER } =
  await import("@/lib/intervals/stub-rides");
const { dropIntervalsRides } = await import("@/lib/intervals/ride-sync");

function stub(id: string, start: string, raw: Record<string, unknown> = {}) {
  return {
    profile_id: A,
    intervals_id: id,
    start_date_local: start.slice(0, 10),
    type: null,
    raw: {
      id,
      source: "STRAVA",
      _note: "STRAVA activities are not available via the API",
      start_date_local: start,
      strava_sport_type: "Ride",
      ...raw,
    },
  };
}

function summary(id: string, start: string, extra: Record<string, unknown> = {}) {
  return { id: Number(id), start_date: start, distance: 20000, moving_time: 3600, sport_type: "Ride", ...extra };
}

describe("planStubImports", () => {
  const base = { existing: [], dismissed: new Set<string>() };

  it("haalt een fietsrit op die ZWB nog niet heeft", () => {
    const plan = planStubImports({
      ...base,
      stubs: [stub("111", "2026-12-08T13:03:00")],
      listed: [summary("111", "2026-12-08T12:03:00Z")],
    });
    expect(plan.importIds).toEqual(["111"]);
    expect(plan.skip.size).toBe(0);
  });

  it("slaat een rit over die overlapt met een rit die ZWB al heeft", () => {
    const plan = planStubImports({
      ...base,
      stubs: [stub("111", "2026-12-08T13:10:00")],
      listed: [summary("111", "2026-12-08T12:10:00Z", { distance: 0, moving_time: 1800 })],
      existing: [
        { id: -1_000_000_000_042, start_date: "2026-12-08T12:00:00Z", distance_m: 30000, moving_time_seconds: 3600 },
      ],
    });
    expect(plan.importIds).toEqual([]);
    expect(plan.skip.get("111")).toBe("duplicate");
  });

  it("telt een warming-up vóór de rit niet als dubbel", () => {
    const plan = planStubImports({
      ...base,
      stubs: [stub("111", "2026-12-08T12:30:00")],
      listed: [summary("111", "2026-12-08T11:30:00Z", { moving_time: 900 })],
      existing: [
        { id: 5, start_date: "2026-12-08T12:00:00Z", distance_m: 30000, moving_time_seconds: 3600 },
      ],
    });
    expect(plan.importIds).toEqual(["111"]);
  });

  it("zet een weggehaalde rit niet terug", () => {
    const plan = planStubImports({
      ...base,
      dismissed: new Set(["111"]),
      stubs: [stub("111", "2026-12-08T13:03:00")],
      listed: [summary("111", "2026-12-08T12:03:00Z")],
    });
    expect(plan.importIds).toEqual([]);
    expect(plan.skip.get("111")).toBe("dismissed");
  });

  it("markeert een rit die Strava niet meer kent of geen fietsrit meer is", () => {
    const plan = planStubImports({
      ...base,
      stubs: [stub("111", "2026-12-08T13:03:00"), stub("222", "2026-12-08T15:47:00")],
      listed: [summary("222", "2026-12-08T14:47:00Z", { sport_type: "Walk" })],
    });
    expect(plan.importIds).toEqual([]);
    expect(plan.skip.get("111")).toBe("gone");
    expect(plan.skip.get("222")).toBe("not_cycling");
  });

  it("laat staan wat al in ZWB staat, zonder reden", () => {
    const plan = planStubImports({
      ...base,
      stubs: [stub("111", "2026-12-08T13:03:00")],
      listed: [summary("111", "2026-12-08T12:03:00Z")],
      existing: [{ id: 111, start_date: "2026-12-08T12:03:00Z", distance_m: 20000, moving_time_seconds: 3600 }],
    });
    expect(plan.importIds).toEqual([]);
    expect(plan.skip.size).toBe(0);
  });

  it("haalt twee lege rijen van dezelfde rit maar één keer op", () => {
    const plan = planStubImports({
      ...base,
      stubs: [stub("111", "2026-12-08T13:03:00"), stub("112", "2026-12-08T13:03:00")],
      listed: [summary("111", "2026-12-08T12:03:00Z"), summary("112", "2026-12-08T12:03:30Z")],
    });
    expect(plan.importIds).toHaveLength(1);
    expect([...plan.skip.values()]).toEqual(["duplicate"]);
  });

  it("haalt er hooguit `max` op, de nieuwste eerst", () => {
    const stubs = ["01", "02", "03"].map((day, index) =>
      stub(String(100 + index), `2026-12-${day}T10:00:00`),
    );
    const listed = ["01", "02", "03"].map((day, index) =>
      summary(String(100 + index), `2026-12-${day}T09:00:00Z`),
    );
    const plan = planStubImports({ ...base, stubs, listed, max: 2 });
    expect(plan.importIds).toEqual(["102", "101"]);
    expect(plan.skip.size).toBe(0);
  });

  it("negeert een lege rij zonder fietssoort of met een eerdere reden", () => {
    expect(isStubRideCandidate(stub("1", "2026-12-08T10:00:00", { strava_sport_type: "Workout" }))).toBe(false);
    expect(isStubRideCandidate(stub("1", "2026-12-08T10:00:00", { strava_sport_type: "unknown" }))).toBe(false);
    expect(isStubRideCandidate(stub("1", "2026-12-08T10:00:00", { strava_import: "duplicate" }))).toBe(false);
    expect(isStubRideCandidate(stub("1", "2026-12-08T10:00:00", { strava_sport_type: "VirtualRide" }))).toBe(true);
  });
});

describe("importStravaStubRides", () => {
  function setup(extra: Record<string, Array<Record<string, unknown>>> = {}) {
    const tables = {
      intervals_activities: [stub("111", "2026-12-08T13:03:00"), stub("222", "2026-12-08T15:47:00")],
      strava_activities: [] as Array<Record<string, unknown>>,
      strava_connections: [
        { profile_id: A, strava_athlete_id: 9, scope: "read,activity:read_all", revoked_at: null },
      ],
      strava_activity_dismissals: [],
      ...extra,
    };
    const db = fakeDb(tables);
    mocks.db = { tables };
    return { db, tables };
  }

  beforeEach(() => {
    mocks.listed = [summary("111", "2026-12-08T12:03:00Z"), summary("222", "2026-12-08T14:47:00Z")];
    mocks.listOk = true;
    mocks.pause = false;
    mocks.ingested = [];
    mocks.ingest = null;
  });

  it("haalt beide ritten op en markeert ze", async () => {
    const { db, tables } = setup();
    const stored = await importStravaStubRides(db, A, NOW);
    expect(stored.sort()).toEqual([111, 222]);
    expect(tables.strava_activities.every((row) => (row.raw as Record<string, unknown>)[STRAVA_STUB_RIDE_MARKER])).toBe(true);
  });

  it("vraagt niets bij Strava als alles er al is", async () => {
    const { db } = setup({
      strava_activities: [
        { id: 111, profile_id: A, start_date: "2026-12-08T12:03:00Z", distance_m: 1, moving_time_seconds: 1, raw: {} },
        { id: 222, profile_id: A, start_date: "2026-12-08T14:47:00Z", distance_m: 1, moving_time_seconds: 1, raw: {} },
      ],
    });
    const { fetchRecentStravaActivities } = await import("@/lib/strava/activity-api");
    vi.mocked(fetchRecentStravaActivities).mockClear();
    expect(await importStravaStubRides(db, A, NOW)).toEqual([]);
    expect(fetchRecentStravaActivities).not.toHaveBeenCalled();
  });

  it("schrijft de reden weg, zodat de volgende run niet opnieuw vraagt", async () => {
    mocks.listed = [summary("222", "2026-12-08T14:47:00Z")];
    const { db, tables } = setup();
    await importStravaStubRides(db, A, NOW);
    const gone = tables.intervals_activities.find((row) => row.intervals_id === "111");
    expect((gone!.raw as Record<string, unknown>).strava_import).toBe("gone");
    expect(mocks.ingested).toEqual([222]);
  });

  it("doet niets zonder Strava-koppeling of als het budget op is", async () => {
    const { db } = setup({ strava_connections: [] });
    expect(await importStravaStubRides(db, A, NOW)).toEqual([]);
    mocks.pause = true;
    const second = setup();
    expect(await importStravaStubRides(second.db, A, NOW)).toEqual([]);
    expect(mocks.ingested).toEqual([]);
  });

  it("stopt bij een rate limit en probeert het later opnieuw", async () => {
    mocks.ingest = () => ({ status: "rate_limited" });
    const { db, tables } = setup();
    expect(await importStravaStubRides(db, A, NOW)).toEqual([]);
    expect(mocks.ingested).toHaveLength(1);
    expect(tables.intervals_activities.every((row) => !(row.raw as Record<string, unknown>).strava_import)).toBe(true);
  });
});

describe("dropIntervalsRides", () => {
  it("haalt ook de bij Strava opgehaalde ritten weg, en verder geen Strava-ritten", async () => {
    const tables = {
      strava_activities: [
        { id: -1_000_000_000_001, profile_id: A, raw: {} },
        { id: 111, profile_id: A, raw: { [STRAVA_STUB_RIDE_MARKER]: NOW.toISOString() } },
        { id: 333, profile_id: A, raw: {} },
      ],
      intervals_connections: [{ profile_id: A, rides_backfilled_at: NOW.toISOString() }],
    };
    await dropIntervalsRides(fakeDb(tables), A);
    expect(tables.strava_activities.map((row) => row.id)).toEqual([333]);
  });
});
