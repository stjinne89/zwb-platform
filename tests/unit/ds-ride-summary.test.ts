import { describe, expect, it } from "vitest";
import { analyse as analyseDraft, readCapture } from "@/lib/ds/capture-draft.mjs";
import { analyseRace } from "@/lib/ds/capture-race.mjs";
import { captureMatchesRace, parseDsRideSummary, summariseCapture, withResults } from "@/lib/ds/ride-summary";
import type { RiderSegment } from "@/lib/zrl-analysis/race";

// Een nagebouwde race van 5 minuten in startgroep 77: twee renners voor je,
// en één sprint op km 1 die twee keer langskomt (km 1 en km 2).
const FIELDS = ["worldTime", "roadId", "reverse", "roadCompletion", "gapCm", "roadPosition", "speed100", "draft", "powerUp", "power", "x", "y"];
const V = 36 / 3.6;

function capture(): string {
  const lines = [JSON.stringify({ __capture: 1, format: "capture-1.2", createdAt: 0, fields: FIELDS, meta: {} })];
  for (let s = 0; s < 300; s++) {
    const t = 1_800_000_000_000 + s * 1000;
    const me = {
      state: { worldTime: t, roadId: 3, reverse: false, roadPosition: 0, speed: 36, grade: 0, power: 200, draft: 60, eventDistance: (s + 1) * V, eventSubgroupId: 77 },
      athlete: { weight: 75 },
    };
    const r = [3, 9].map((lead, i) => [`r${i}`, t, 3, 0, 5000, -lead * 100, 0, 3600, 60, 0, 250]);
    lines.push(JSON.stringify({ t, me, r }));
  }
  return lines.join("\n");
}

const card = {
  items: [
    { km: 1, kind: "sprint", name: "Test Sprint (1)", lengthKm: 0.2, scored: true, segmentId: "-5" },
    { km: 2, kind: "sprint", name: "Test Sprint (2)", lengthKm: 0.2, scored: true, segmentId: "-5" },
  ],
};

const own = (index: number, falPoints: number): RiderSegment => ({
  index,
  segmentId: "-5",
  name: "Test Sprint",
  kind: "sprint",
  elapsed: 20,
  watts: 400,
  wkg: 5.3,
  rank: 3,
  of: 30,
  falRank: 4,
  falPoints,
  ftsPoints: 2,
});

describe("summariseCapture", () => {
  const data = readCapture(capture());
  const summary = summariseCapture(analyseRace(data, card), analyseDraft(data));

  it("bewaart alleen de eigen uitkomsten, en de server leest ze terug", () => {
    expect(summary).not.toBeNull();
    expect(summary).toMatchObject({ v: 1, subgroupId: "77", totalS: 300 });
    expect(summary?.segments.map((s) => s.name)).toEqual(["Test Sprint (1)", "Test Sprint (2)"]);
    expect(summary?.segments[0]).toMatchObject({ banner: { place: 3, size: 3 }, line: { place: 3, size: 3 }, segmentId: "-5" });
    expect(parseDsRideSummary(JSON.parse(JSON.stringify(summary)))).toEqual(summary);
    expect(JSON.stringify(summary)).not.toContain("r0");
  });

  it("weigert wat niet van de vorm is", () => {
    expect(parseDsRideSummary({ ...summary, v: 2 })).toBeNull();
    expect(parseDsRideSummary({ ...summary, segments: [{ name: "x" }] })).toBeNull();
    expect(parseDsRideSummary(null)).toBeNull();
  });

  it("legt elke passage naast de eigen uitslag, de n-de keer bij de n-de", () => {
    const rows = withResults(summary!.segments, [own(7, 5), own(2, 9)]);
    expect(rows.map((r) => r.result?.falPoints)).toEqual([9, 5]);
    expect(withResults(summary!.segments, [own(2, 9)])[1].result).toBeNull();
  });
});

describe("captureMatchesRace", () => {
  it("kijkt naar de startgroep, anders naar de starttijd", () => {
    expect(captureMatchesRace({ subgroupId: "77", startedAt: 0 }, { subgroupIds: ["77"], startAt: 9e12 })).toBe(true);
    expect(captureMatchesRace({ subgroupId: "78", startedAt: 0 }, { subgroupIds: ["77"], startAt: 0 })).toBe(false);
    expect(captureMatchesRace({ subgroupId: null, startedAt: 10 * 60000 }, { subgroupIds: ["77"], startAt: 0 })).toBe(true);
    expect(captureMatchesRace({ subgroupId: null, startedAt: 20 * 60000 }, { subgroupIds: ["77"], startAt: 0 })).toBe(false);
  });
});
