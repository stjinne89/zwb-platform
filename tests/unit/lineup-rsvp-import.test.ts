import { beforeEach, describe, expect, it, vi } from "vitest";

// De ZRL-import zet renners die al op de raceweek stonden opgesteld alsnog op
// "ja" bij de nieuwe race van hun subteam (2026-11-30, ZRL A1/A2).

const syncEventWorkout = vi.fn(async () => ({ inserted: true, removed: false, pushed: false }));
const requestReplan = vi.fn(async () => undefined);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/training/events", () => ({ syncEventWorkout }));
vi.mock("@/lib/training/replan", () => ({ requestReplan }));

const { syncExistingLineups } = await import("@/lib/teams/lineup-rsvp");

type Row = Record<string, unknown>;

function fakeAdmin(tables: Record<string, Row[]>) {
  const upserts: Row[] = [];
  const from = (table: string) => {
    const filters: Array<(row: Row) => boolean> = [];
    const query = {
      select: () => query,
      eq: (col: string, value: unknown) => (filters.push((row) => row[col] === value), query),
      in: (col: string, values: unknown[]) => (filters.push((row) => values.includes(row[col])), query),
      not: (col: string) => (filters.push((row) => row[col] != null), query),
      order: () => query,
      limit: () => query,
      rows: () => (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row))),
      maybeSingle: async () => ({ data: query.rows()[0] ?? null, error: null }),
      then: (resolve: (value: { data: Row[]; error: null }) => unknown) =>
        resolve({ data: query.rows(), error: null }),
      upsert: async (row: Row) => (upserts.push(row), { error: null }),
    };
    return query;
  };
  return { admin: { from } as never, upserts };
}

const WEEK3 = "week-3";
const WEEK4 = "week-4";

describe("syncExistingLineups", () => {
  beforeEach(() => {
    syncEventWorkout.mockClear();
    requestReplan.mockClear();
  });

  it("geeft opgestelde renners een ja op de nieuwe race van hun subteam", async () => {
    const { admin, upserts } = fakeAdmin({
      events: [
        { id: WEEK3, team_id: null, parent_event_id: null },
        { id: "w3-a1", team_id: "a1", parent_event_id: WEEK3 },
        { id: "w3-a2", team_id: "a2", parent_event_id: WEEK3 },
      ],
      team_event_lineups: [
        { event_id: WEEK3, team_id: "a1", profile_id: "rider-1" },
        { event_id: WEEK3, team_id: "a2", profile_id: "rider-2" },
        // Renner zonder account: geen RSVP.
        { event_id: WEEK3, team_id: "a2", profile_id: null },
      ],
    });

    const synced = await syncExistingLineups(admin, [
      { parentEventId: WEEK3, teamId: "a1" },
      { parentEventId: WEEK3, teamId: "a2" },
    ]);

    expect(synced).toBe(2);
    expect(upserts.map((row) => [row.event_id, row.profile_id, row.status])).toEqual([
      ["w3-a1", "rider-1", "yes"],
      ["w3-a2", "rider-2", "yes"],
    ]);
    expect(syncEventWorkout).toHaveBeenCalledWith(admin, "rider-1", "w3-a1", "yes");
    expect(requestReplan).toHaveBeenCalledTimes(2);
  });

  it("raakt alleen de nieuwe races, niet een race die er al stond", async () => {
    const { admin, upserts } = fakeAdmin({
      events: [
        { id: WEEK3, team_id: null, parent_event_id: null },
        { id: WEEK4, team_id: null, parent_event_id: null },
        { id: "w3-a1", team_id: "a1", parent_event_id: WEEK3 },
        { id: "w4-a1", team_id: "a1", parent_event_id: WEEK4 },
        { id: "w4-a2", team_id: "a2", parent_event_id: WEEK4 },
      ],
      team_event_lineups: [
        { event_id: WEEK3, team_id: "a1", profile_id: "rider-1" },
        { event_id: WEEK4, team_id: "a2", profile_id: "rider-2" },
      ],
    });

    // Nieuw: A1 in week 4 en A2 in week 3. A1 in week 3 en A2 in week 4 bestonden al.
    const synced = await syncExistingLineups(admin, [
      { parentEventId: WEEK4, teamId: "a1" },
      { parentEventId: WEEK3, teamId: "a2" },
    ]);

    expect(synced).toBe(0);
    expect(upserts).toEqual([]);
  });

  it("doet niets zonder nieuwe races", async () => {
    const { admin } = fakeAdmin({});
    expect(await syncExistingLineups(admin, [])).toBe(0);
  });
});
