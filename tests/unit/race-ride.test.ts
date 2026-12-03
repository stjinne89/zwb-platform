import { describe, expect, it } from "vitest";
import { pairWorkoutsWithRides, pickRideForWorkout } from "@/lib/training/compliance";
import { isRaceAdjacent, raceNameScore } from "@/lib/training/race-ride";
import type { StravaRideRow } from "@/lib/training/ride-metrics";
import { pickPlannedWorkout } from "@/lib/training/strava-summary";
import { unplannedRides } from "@/lib/training/unplanned-rides";

function ride(id: number, name: string, start: string, minutes: number): StravaRideRow {
  return { id, name, start_date: start, moving_time_seconds: minutes * 60, raw: {} };
}

// Femke, 1 december 2026: openers in de ochtend, ZRL-race om 20:00, en de race
// in Zwift als drie ritten: warming-up, race, cooling-down.
const warmup = ride(1, "Zwift - Pacer Group Ride with Dani", "2026-12-01T18:01:07Z", 14);
const race = ride(2, "FEELS LIKE FLYING \nZwift - Race: Zwift Racing League 2026/27", "2026-12-01T18:18:16Z", 47);
const cooldown = ride(3, "Zwift - Pacer Group Ride with Mochi", "2026-12-01T19:07:47Z", 13);
const openers = {
  id: "openers",
  scheduled_at: "2026-12-01T08:00:00Z",
  duration_minutes: 45,
  title: "Openers 45 min",
  intensity: "endurance",
};
const zrl = {
  id: "zrl",
  scheduled_at: "2026-12-01T19:00:00Z",
  duration_minutes: 46,
  title: "ZRL 2026/27 · R2 · W3 — Points Race",
  intensity: "race",
};

describe("raceNameScore", () => {
  it("weegt de bloktitel in de ritnaam zwaarder dan het woord race", () => {
    const title = "Club Ladder: SZR G-force – ZWBandits";
    expect(raceNameScore("ZWBeter Worden - Club Ladder: SZR G-force – ZWBandits", title)).toBe(2);
    expect(raceNameScore("Zwift - Race: Club Ladder", title)).toBe(1);
    expect(raceNameScore("Zwift - Pacer Group Ride with Mochi", title)).toBe(0);
    expect(raceNameScore(null, title)).toBe(0);
  });
});

describe("isRaceAdjacent", () => {
  it("herkent warming-up en cooling-down, niet de ochtendrit", () => {
    expect(isRaceAdjacent(warmup, race)).toBe(true);
    expect(isRaceAdjacent(cooldown, race)).toBe(true);
    expect(isRaceAdjacent(ride(9, "Ochtend", "2026-12-01T07:00:00Z", 45), race)).toBe(false);
  });
});

describe("koppeling op een racedag", () => {
  it("geeft het raceblok de race, ook als de training eerder op de dag staat", () => {
    const pairs = pairWorkoutsWithRides([openers, zrl], [warmup, race, cooldown], new Map());
    expect(pairs.get("zrl")?.id).toBe(2);
    // De openers zijn niet gereden: warming-up en cooling-down horen bij de race.
    expect(pairs.get("openers")).toBeNull();
  });

  it("pakt de race ook als de cooling-down dichter bij de geplande duur ligt", () => {
    // 24 november: race 75 min, cooling-down 17 min, blok 45 min.
    const longRace = ride(4, "Zwift - Race: Zwift Racing League 2026/27 Round 2", "2026-11-24T18:18:13Z", 75);
    const after = ride(5, "Zwift - Pacer Group Ride with Miguel", "2026-11-24T19:33:51Z", 17);
    const block = { ...zrl, id: "w2", scheduled_at: "2026-11-24T19:17:00Z", duration_minutes: 45 };
    expect(pickRideForWorkout([longRace, after], block.scheduled_at, 45, block)?.id).toBe(4);
  });

  it("laat de ochtendtraining staan als het raceblok geen race-rit vindt", () => {
    const morning = ride(6, "Zwift - Watopia", "2026-12-01T08:05:00Z", 50);
    const pairs = pairWorkoutsWithRides([openers, zrl], [morning], new Map());
    expect(pairs.get("zrl")).toBeNull();
    expect(pairs.get("openers")?.id).toBe(6);
  });

  it("houdt een vastgelegde koppeling, en die race telt mee voor de warming-up", () => {
    const pairs = pairWorkoutsWithRides([openers, zrl], [warmup, race], new Map([["zrl", "2"]]));
    expect(pairs.get("zrl")?.id).toBe(2);
    expect(pairs.get("openers")).toBeNull();
  });

  it("toont warming-up en cooling-down als ongeplande ritten", () => {
    const rows = unplannedRides(
      [warmup, race, cooldown],
      [
        { ...zrl, status: "completed", structure_json: [] },
        { ...openers, status: "completed", structure_json: [] },
      ],
      null,
    );
    expect(rows.map((row) => row.id).sort()).toEqual([1, 3]);
  });
});

describe("pickPlannedWorkout op een racedag", () => {
  const workouts = [openers, zrl];

  it("hangt de race-rit aan het raceblok", () => {
    expect(pickPlannedWorkout(workouts, new Date(race.start_date), 47, race.name)?.id).toBe("zrl");
  });

  it("geeft een warming-up niet de race als planning", () => {
    expect(pickPlannedWorkout(workouts, new Date(warmup.start_date), 14, warmup.name)?.id).toBe(
      "openers",
    );
    expect(pickPlannedWorkout([zrl], new Date(warmup.start_date), 14, warmup.name)).toBeNull();
  });
});
