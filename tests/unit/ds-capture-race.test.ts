import { describe, expect, it } from "vitest";
import { readCapture } from "../../scripts/ds-capture-draft.mjs";
import { analyseRace, groupOf, raceTicks, reportRace, situationOf } from "../../scripts/ds-capture-race.mjs";

// Een nagebouwde race van 4 minuten op 40 km/u met drie anonieme renners voor
// je: 60 s in de box achter a, 60 s op 4 m achter a, dan rijden ze weg, en in
// de laatste minuut gebruik je een aerohelm, alleen.

const FIELDS = ["worldTime", "roadId", "reverse", "roadCompletion", "gapCm", "roadPosition", "speed100", "draft", "powerUp", "power", "x", "y"];
const V = 40 / 3.6;

function race(): string {
  const lines = [JSON.stringify({ __capture: 1, format: "capture-1.2", createdAt: 0, fields: FIELDS, meta: {} })];
  for (let s = 0; s < 240; s++) {
    const t = (s + 1) * 1000;
    const phase = Math.floor(s / 60);
    const drift = phase === 2 ? s - 120 : 0;
    const leads = phase === 0 ? [2, 8, 14] : phase === 1 ? [5.5, 11, 17] : phase === 2 ? [5.5 + drift, 11 + drift, 17 + drift] : [];
    const theirKmh = phase === 2 ? 40 + 3.6 : 40;
    const me = {
      state: {
        worldTime: t,
        roadId: 3,
        reverse: false,
        roadPosition: 0,
        speed: 40,
        grade: 0,
        power: phase === 2 ? 210 : 180,
        draft: phase === 3 ? 0 : 70,
        eventDistance: (s + 1) * V,
        activePowerUp: phase === 3 && s >= 200 && s < 215 ? "AERO" : null,
      },
      athlete: { weight: 75 },
    };
    const r = leads.map((lead, i) => [`r${i}`, t, 3, 0, 5000, Math.round(-lead * 100), 0, Math.round(theirKmh * 100), 60, 0, 250]);
    lines.push(JSON.stringify({ t, me, r }));
  }
  return lines.join("\n");
}

const card = { items: [{ km: 1, kind: "sprint", name: "Test Sprint", lengthKm: 0.2, scored: true }] };

describe("groupOf en situationOf", () => {
  const me = { state: { worldTime: 0, roadId: 1, reverse: false, roadPosition: 0, speed: 36 } };
  const rider = (id: string, lead: number) => ({ id, worldTime: 0, roadId: 1, reverse: 0, gapCm: -lead * 100, roadPosition: 0, speed100: 3600 });

  it("splitst bij meer dan 1 s", () => {
    // 36 km/u = 10 m/s: 8 m is 0,8 s, 25 m daarna 2,5 s.
    const group = groupOf(me, [rider("a", 8), rider("b", 33), rider("c", -5)]);
    expect(group).toMatchObject({ size: 3, place: 2, ahead: ["a"] });
  });

  it("noemt de plek", () => {
    expect(situationOf({ size: 1, place: 1, ahead: [] }, null)).toBe("alleen");
    expect(situationOf({ size: 4, place: 1, ahead: [] }, null)).toBe("op kop");
    expect(situationOf({ size: 4, place: 2, ahead: ["a"] }, { along: 2, aside: 0, closingKmh: 0 })).toBe("in de box");
    expect(situationOf({ size: 4, place: 2, ahead: ["a"] }, { along: 2, aside: 0, closingKmh: -1 })).toBe("achter het wiel");
    expect(situationOf({ size: 4, place: 2, ahead: ["a"] }, { along: 5.5, aside: 0, closingKmh: 0 })).toBe("achter het wiel");
    expect(situationOf({ size: 4, place: 3, ahead: ["a", "b"] }, null)).toBe("naast de lijn");
  });
});

describe("analyseRace", () => {
  const result = analyseRace(readCapture(race()), card);

  it("telt de tijd per plek", () => {
    expect(result.seconds["in de box"]).toBe(60);
    expect(result.seconds["achter het wiel"]).toBeGreaterThanOrEqual(60);
    expect(result.seconds["alleen"]).toBeGreaterThanOrEqual(60);
    expect(result.boxKj).toBeGreaterThan(0);
  });

  it("geeft de plek voor en op de sprint en het vermogen erin", () => {
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]).toMatchObject({ name: "Test Sprint", banner: { place: 4, size: 4 } });
    expect(result.segments[0].before).toMatchObject({ place: 4, size: 4 });
    expect(result.segments[0].watts).toBeGreaterThan(0);
  });

  it("ziet waar je gelost werd, met het vermogen ervoor", () => {
    expect(result.drops).toHaveLength(1);
    expect(result.drops[0].minute).toBeGreaterThanOrEqual(2);
    expect(result.drops[0].minute).toBeLessThan(2.2);
    expect(result.drops[0]).toMatchObject({ groupSize: 4, backAfterS: null });
  });

  it("ziet de aerohelm, alleen gebruikt", () => {
    expect(result.powerups).toHaveLength(1);
    expect(result.powerups[0]).toMatchObject({ powerup: "AERO", before: { situation: "alleen" } });
  });

  it("schrijft een rapport zonder kaart en met", () => {
    expect(reportRace(result)).toContain("Test Sprint km 1,0 (punten)");
    expect(reportRace(analyseRace(readCapture(race())))).toContain("Geen racekaart opgegeven");
  });
});

describe("raceTicks", () => {
  // Zoals de eerste echte opname (2026-12-01): het einde van een vorig event,
  // een warming-up als vrije rit (eventSubgroupId 0), dan de race.
  const tick = (t: number, eventSubgroupId: number, km: number) => ({
    t,
    me: { state: { speed: 35, eventSubgroupId, eventDistance: km * 1000 } },
    riders: [],
  });
  it("neemt alleen het event met de meeste seconden", () => {
    const ticks = [
      ...Array.from({ length: 70 }, (_, i) => tick(i * 1000, 11, 30 + i / 100)),
      ...Array.from({ length: 300 }, (_, i) => tick((100 + i) * 1000, 0, i / 100)),
      ...Array.from({ length: 400 }, (_, i) => tick((500 + i) * 1000, 22, 0.01 + i / 100)),
    ];
    const race = raceTicks({ meta: {}, ticks });
    expect(race).toHaveLength(400);
    expect(race.every((t: { me: { state: { eventSubgroupId: number } } }) => t.me.state.eventSubgroupId === 22)).toBe(true);
  });
});
