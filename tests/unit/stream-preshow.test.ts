import { describe, expect, it } from "vitest";
import {
  DRAW_INTRO_MS,
  DRAW_POT_MS,
  POT_LAND_MS,
  POT_SETTLE_MS,
  PRESHOW_LOOP_MS,
  clockLabel,
  drawFrame,
  preshowForecast,
  preshowFrame,
  preshowSegments,
  preshowTeamRows,
} from "@/lib/youtube-live/preshow";

// Het voorprogramma van de stream (eigenaar 2026-12-08).

const start = Date.parse("2026-12-09T19:00:00Z");
const min = 60 * 1000;
const segments = preshowSegments({ pots: 3, riders: 6, forecast: true });
const cycle = segments.reduce((sum, s) => sum + s.ms, 0);

describe("preshowFrame", () => {
  it("toont de thumbnail tot vijf minuten voor de start", () => {
    expect(preshowFrame(start, start - 10 * min, segments)).toEqual({ part: "thumbnail", untilLoop: 5 * min });
    expect(preshowFrame(start, start - 2 * 60 * min, segments)).toBeNull();
  });

  it("begint de reeks op vijf minuten met de loting", () => {
    expect(preshowFrame(start, start - PRESHOW_LOOP_MS, segments)).toMatchObject({ part: "draw", at: 0 });
  });

  it("herhaalt de reeks in een lus", () => {
    const first = preshowFrame(start, start - PRESHOW_LOOP_MS + 1000, segments);
    const again = preshowFrame(start, start - PRESHOW_LOOP_MS + cycle + 1000, segments);
    expect(again).toMatchObject({ part: first?.part, at: 1000 });
  });

  it("stopt één minuut voor de start", () => {
    expect(preshowFrame(start, start - min - 1, segments)).not.toBeNull();
    expect(preshowFrame(start, start - min, segments)).toBeNull();
    expect(preshowFrame(start, start + min, segments)).toBeNull();
  });

  it("slaat de loting over als er geen is", () => {
    const noDraw = preshowSegments({ pots: 0, riders: 10, forecast: true });
    expect(preshowFrame(start, start - PRESHOW_LOOP_MS, noDraw)).toMatchObject({ part: "riders" });
  });
});

describe("drawFrame", () => {
  const firstToB = [true, false, true];

  it("wisselt, landt aan de kant van de loting en schuift dan naar het team", () => {
    expect(drawFrame(0, firstToB)).toEqual({ stage: "intro" });
    expect(drawFrame(DRAW_INTRO_MS, firstToB)).toMatchObject({ stage: "pot", index: 0, step: "shuffle", flip: false });
    expect(drawFrame(DRAW_INTRO_MS + 120, firstToB)).toMatchObject({ step: "shuffle", flip: true });
    expect(drawFrame(DRAW_INTRO_MS + POT_LAND_MS, firstToB)).toMatchObject({ step: "land", flip: true, revealed: 0 });
    expect(drawFrame(DRAW_INTRO_MS + POT_SETTLE_MS, firstToB)).toMatchObject({ step: "settled", revealed: 1 });
    expect(drawFrame(DRAW_INTRO_MS + DRAW_POT_MS + POT_LAND_MS, firstToB)).toMatchObject({ index: 1, flip: false });
  });

  it("eindigt met alle potten in de teams", () => {
    expect(drawFrame(DRAW_INTRO_MS + 3 * DRAW_POT_MS, firstToB)).toEqual({ stage: "final", revealed: 3 });
  });
});

describe("preshowForecast", () => {
  const riders = [
    { key: "1", name: "Gonda", team: "a" as const },
    { key: "2", name: "Harmen", team: "b" as const },
    { key: "3", name: "Femke", team: "b" as const },
    { key: "4", name: "Nick", team: "a" as const },
  ];

  it("zet de renners op sterkte en telt de punten per team", () => {
    const ratings = new Map<string, number | null>([
      ["1", 1.2],
      ["2", 1.1],
      ["3", 0.9],
      ["4", null],
    ]);
    const forecast = preshowForecast(riders, ratings, [4, 3, 2, 1]);
    expect(forecast?.rows.map((r) => [r.name, r.points])).toEqual([
      ["Gonda", 4],
      ["Harmen", 3],
      ["Femke", 2],
      ["Nick", 0],
    ]);
    expect(forecast?.points).toEqual({ a: 4, b: 5 });
    expect(forecast?.winner).toBe("b");
  });

  it("rekent vóór de loting de volgorde zonder teams", () => {
    const ratings = new Map<string, number | null>([
      ["1", 1.2],
      ["2", 1.1],
    ]);
    const forecast = preshowForecast(riders.slice(0, 2).map((r) => ({ ...r, team: null })), ratings, [2, 1]);
    expect(forecast?.rows.map((r) => [r.name, r.team, r.points])).toEqual([
      ["Gonda", null, 2],
      ["Harmen", null, 1],
    ]);
    expect(forecast?.points).toEqual({ a: 0, b: 0 });
  });

  it("geeft niets zonder genoeg vermogen", () => {
    expect(preshowForecast(riders, new Map([["1", 1]]), [4, 3, 2, 1])).toBeNull();
  });
});

describe("clockLabel", () => {
  it("toont minuten en seconden", () => {
    expect(clockLabel(245_000)).toBe("4:05");
    expect(clockLabel(-5)).toBe("0:00");
  });
});

describe("ZRL", () => {
  it("toont ons team, de top 5 en de ploegen", () => {
    expect(preshowSegments({ riders: 5, top: true, teams: true }).map((s) => s.part)).toEqual(["riders", "top", "teams"]);
    expect(preshowSegments({ riders: 5, top: false, teams: true }).map((s) => s.part)).toEqual(["riders", "teams"]);
  });

  it("zet de eigen ploeg erbij als die buiten de eerste tien valt", () => {
    const teams = Array.from({ length: 14 }, (_, i) => ({ place: i + 1, own: i === 12 }));
    const rows = preshowTeamRows(teams);
    expect(rows).toHaveLength(10);
    expect(rows.at(-1)).toEqual({ place: 13, own: true });
    expect(preshowTeamRows(teams.map((t) => ({ ...t, own: t.place === 3 })))).toHaveLength(10);
  });
});
