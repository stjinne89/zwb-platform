import { beforeEach, describe, expect, it, vi } from "vitest";

const pushed: string[] = [];
// De notitie bij het blok noemt de korte clubnaam.
vi.mock("@/lib/club", () => ({
  getClub: async () => ({ texts: { shortName: "ZWB" } }),
}));
vi.mock("@/lib/training/publish", () => ({
  pushWorkoutToIntervals: vi.fn(async (_admin: unknown, id: string) => {
    pushed.push(id);
    return { connected: true, ok: true };
  }),
}));

import {
  eventWorkoutBlocks,
  eventWorkoutDefaults,
  parentBlocksToYield,
  refreshEventWorkouts,
  type ClubEventRow,
} from "@/lib/training/events";

const future = new Date(Date.now() + 5 * 86400_000).toISOString();
const past = new Date(Date.now() - 3600_000).toISOString();

function race(over: Partial<ClubEventRow> = {}): ClubEventRow {
  return {
    id: "zrl-b2",
    title: "ZRL 2026/27 · R1 · W3 · B2",
    type: "zrl",
    start_at: future,
    end_at: null,
    distance_km: 35.42,
    elevation_m: 309,
    parent_event_id: "week-3",
    ...over,
  };
}

/** Het blok zoals syncEventWorkout het vóór 30 september 2026 maakte. */
function oldBlock(title: string) {
  return [
    {
      label: title,
      durationMinutes: 60,
      target: "",
      notes: "Clubevent uit de ZWB-kalender.",
      intensity: "race",
    },
  ];
}

type Row = Record<string, unknown>;

/**
 * Supabase-stub per tabel: leest `events`, `training_workouts` en de
 * Strava-races per lid, en onthoudt welke workouts met welke waarden zijn
 * bijgewerkt.
 */
function fakeAdmin(events: ClubEventRow[], workouts: Row[], races: Record<string, Row[]> = {}) {
  const updates: Array<{ id: unknown; values: Row }> = [];
  const from = (table: string) => {
    let values: Row | null = null;
    const filters: Array<[string, unknown]> = [];
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    Object.assign(builder, {
      select: chain,
      is: chain,
      not: chain,
      gte: chain,
      lte: chain,
      gt: chain,
      ilike: chain,
      order: chain,
      limit: chain,
      update: (next: Row) => {
        values = next;
        return builder;
      },
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return builder;
      },
      in: (column: string, value: unknown) => {
        filters.push([column, value]);
        return builder;
      },
      then: (resolve: (value: { data: unknown; error: null }) => unknown) => {
        if (values) {
          updates.push({ id: filters.find(([c]) => c === "id")?.[1], values });
          return resolve({ data: null, error: null });
        }
        if (table === "training_workouts") return resolve({ data: workouts, error: null });
        if (table === "strava_activities") {
          const profileId = filters.find(([c]) => c === "profile_id")?.[1] as string;
          return resolve({ data: races[profileId] ?? [], error: null });
        }
        const byParent = filters.some(([c]) => c === "parent_event_id");
        return resolve({ data: byParent ? [] : events, error: null });
      },
    });
    return builder;
  };
  return { admin: { from } as never, updates };
}

beforeEach(() => {
  pushed.length = 0;
});

describe("refreshEventWorkouts", () => {
  it("rekent een ZRL-blok van een uur om naar de route en zet hem door", async () => {
    const event = race();
    const { admin, updates } = fakeAdmin(
      [event],
      [
        {
          id: "w1",
          event_id: event.id,
          duration_minutes: 60,
          intensity: "race",
          structure_json: oldBlock(event.title),
          intervals_event_id: "123",
          publish_status: "published",
        },
      ],
    );

    const result = await refreshEventWorkouts(admin, { eventIds: [event.id] });

    expect(result).toEqual({ updated: 1, pushed: 1, failed: 0 });
    expect(updates[0].id).toBe("w1");
    expect(updates[0].values.duration_minutes).toBe(eventWorkoutDefaults(event).durationMinutes);
    expect(updates[0].values.duration_minutes).not.toBe(60);
    expect(updates[0].values.publish_status).toBe("pending");
    expect(pushed).toEqual(["w1"]);
  });

  it("laat een blok dat al klopt met rust", async () => {
    const event = race();
    const { admin, updates } = fakeAdmin(
      [event],
      [
        {
          id: "w1",
          event_id: event.id,
          duration_minutes: eventWorkoutDefaults(event).durationMinutes,
          intensity: "race",
          structure_json: eventWorkoutBlocks(event, { clubShortName: "ZWB" }),
          intervals_event_id: "123",
          publish_status: "published",
        },
      ],
    );

    expect(await refreshEventWorkouts(admin)).toEqual({ updated: 0, pushed: 0, failed: 0 });
    expect(updates).toHaveLength(0);
  });

  it("zet een blok door dat na het opslaan van het event is blijven liggen", async () => {
    const event = race();
    const { admin } = fakeAdmin(
      [event],
      [
        {
          id: "w1",
          event_id: event.id,
          duration_minutes: eventWorkoutDefaults(event).durationMinutes,
          intensity: "race",
          structure_json: eventWorkoutBlocks(event, { clubShortName: "ZWB" }),
          intervals_event_id: "123",
          publish_status: "pending",
        },
      ],
    );

    expect(await refreshEventWorkouts(admin)).toEqual({ updated: 0, pushed: 1, failed: 0 });
  });

  it("raakt een opgeknipt blok en een begonnen race niet aan", async () => {
    const opgeknipt = race({ id: "a" });
    const begonnen = race({ id: "b", start_at: past });
    const { admin, updates } = fakeAdmin(
      [opgeknipt, begonnen],
      [
        {
          id: "w1",
          event_id: "a",
          duration_minutes: 60,
          intensity: "race",
          structure_json: [...oldBlock("Inrijden"), ...oldBlock(opgeknipt.title)],
          intervals_event_id: null,
          publish_status: "published",
        },
        {
          id: "w2",
          event_id: "b",
          duration_minutes: 60,
          intensity: "race",
          structure_json: oldBlock(begonnen.title),
          intervals_event_id: "9",
          publish_status: "published",
        },
      ],
    );

    expect(await refreshEventWorkouts(admin)).toEqual({ updated: 0, pushed: 0, failed: 0 });
    expect(updates).toHaveLength(0);
  });

  it("rekent met het eigen racetempo van het lid", async () => {
    const event = race();
    // Vier races die elk 10% sneller gingen dan het clubmodel.
    const fast = Array.from({ length: 4 }, () => ({
      distance_m: 30_000,
      total_elevation_gain_m: 300,
      moving_time_seconds: Math.round((30 / 40.6) * 60 * 0.9 * 60),
    }));
    const { admin, updates } = fakeAdmin(
      [event],
      [
        {
          id: "w1",
          profile_id: "snel",
          event_id: event.id,
          duration_minutes: eventWorkoutDefaults(event).durationMinutes,
          intensity: "race",
          structure_json: eventWorkoutBlocks(event, { clubShortName: "ZWB" }),
          intervals_event_id: null,
          publish_status: "published",
        },
      ],
      { snel: fast },
    );

    expect(await refreshEventWorkouts(admin)).toEqual({ updated: 1, pushed: 0, failed: 0 });
    expect(updates[0].values.duration_minutes).toBe(
      eventWorkoutDefaults(event, { racePace: 0.9 }).durationMinutes,
    );
    expect(updates[0].values.duration_minutes).toBeLessThan(eventWorkoutDefaults(event).durationMinutes);
  });

  it("stopt met doorzetten na de deadline, maar werkt het blok wel bij", async () => {
    const event = race();
    const { admin, updates } = fakeAdmin(
      [event],
      [
        {
          id: "w1",
          event_id: event.id,
          duration_minutes: 60,
          intensity: "race",
          structure_json: oldBlock(event.title),
          intervals_event_id: "123",
          publish_status: "published",
        },
      ],
    );

    const result = await refreshEventWorkouts(admin, { deadline: Date.now() - 1 });
    expect(result).toEqual({ updated: 1, pushed: 0, failed: 0 });
    expect(updates[0].values.publish_status).toBe("pending");
  });
});

// Karen, november 2026: ja op de SRC-zondag voordat de damesrace eronder
// stond, daarna de damesrace via haar beschikbaarheid. De finale stond twee keer
// in haar schema.
describe("parentBlocksToYield", () => {
  const events = new Map([
    ["zondag", { parent_event_id: null }],
    ["dames", { parent_event_id: "zondag" }],
    ["heren", { parent_event_id: "zondag" }],
  ]);

  it("laat het blok op de zondag wijken voor de race eronder, per lid", () => {
    const pairs = parentBlocksToYield(
      [
        { id: "k-zondag", profile_id: "karen", event_id: "zondag" },
        { id: "k-dames", profile_id: "karen", event_id: "dames" },
        { id: "j-zondag", profile_id: "jan", event_id: "zondag" },
        { id: "m-heren", profile_id: "mark", event_id: "heren" },
      ],
      events,
    );
    expect(pairs).toEqual([
      {
        profileId: "karen",
        parentEventId: "zondag",
        parentWorkoutId: "k-zondag",
        childWorkoutId: "k-dames",
      },
    ]);
  });

  it("noemt een hoofdblok één keer, ook met twee races eronder", () => {
    const pairs = parentBlocksToYield(
      [
        { id: "k-zondag", profile_id: "karen", event_id: "zondag" },
        { id: "k-dames", profile_id: "karen", event_id: "dames" },
        { id: "k-heren", profile_id: "karen", event_id: "heren" },
      ],
      events,
    );
    expect(pairs.map((pair) => pair.parentWorkoutId)).toEqual(["k-zondag"]);
  });
});
