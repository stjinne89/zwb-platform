import { describe, expect, it } from "vitest";
import { buildPacingSheet, kmRange, sheetDuration } from "@/lib/pacing/sheet";
import type { PlanSegment } from "@/lib/pacing/plan";
import type { StoredPlan } from "@/lib/pacing/store";
import type { RaceFormat } from "@/lib/pacing/zwift-setup";

type SheetPlan = Pick<StoredPlan, "segments" | "summary" | "assumptions">;

const SEGMENTS: PlanSegment[] = [
  { startKm: 0, endKm: 1, targetWkg: 3.5, label: "Start", effort: "vol", kind: "start", position: "bunch", powerup: "feather" },
  { startKm: 1, endKm: 4.2, targetWkg: 2.6, label: "Vlak naar de klim", effort: "tempo", position: "bunch", rationale: "  In het wiel.  " },
  { startKm: 4.2, endKm: 6, targetWkg: 3.4, label: "Epic KOM", effort: "vol", accentId: "c1", position: "alone" },
  { startKm: 6, endKm: 8, targetWkg: 0, label: "Afdaling", effort: "rustig", kind: "descent" },
  { startKm: 8, endKm: 8.3, targetWkg: 6, label: "Sprint", effort: "vol", accentId: "s1" },
];

function plan(format: RaceFormat | null, extra: Partial<NonNullable<SheetPlan["summary"]>> = {}): SheetPlan {
  return {
    segments: SEGMENTS,
    assumptions: {
      cpWatts: 250,
      wPrimeJoules: 20000,
      ftpWatts: 245,
      weightKg: 80,
      cpSource: "ftp",
      routeSyncedAt: null,
      computedAt: "2026-12-08T10:00:00Z",
      setup: format ? { format, frame: null, wheels: "Zipp 858", stage: 0, teamSize: null } : null,
    },
    summary: {
      totalSeconds: 1500,
      avgWatts: 240,
      avgWkg: 3,
      cpWkg: 3.13,
      intensityFactor: 0.96,
      deepestDrawPct: 80,
      feasible: true,
      depletedAtKm: null,
      totalKj: 360,
      strategy: " Rustig de klim op. ",
      risks: [" Te hard starten ", ""],
      accents: [
        { id: "c1", kind: "climb", startS: 431, durationS: 312 },
        { id: "s1", kind: "sprint", startS: 1460, durationS: 0 },
      ],
      ...extra,
    },
  };
}

describe("buildPacingSheet", () => {
  it("neemt de stukken van de planner één op één over", () => {
    const sheet = buildPacingSheet(plan("race"), 75);
    expect(sheet.rows.map((row) => row.label)).toEqual(SEGMENTS.map((segment) => segment.label));
    expect(sheet.rows.map((row) => [row.startKm, row.endKm])).toEqual(SEGMENTS.map((s) => [s.startKm, s.endKm]));
    // Wattage op het gewicht van het plan, niet op het actuele gewicht.
    expect(sheet.rows[2].watts).toBe(272);
    expect(sheet.rows[0].powerup).toBe("feather");
    expect(sheet.rows[1].rationale).toBe("In het wiel.");
    expect(sheet.rows[1].effort).toBe("Tempo");
  });

  it("zet duur en doorkomst alleen bij een klim of sprint", () => {
    const sheet = buildPacingSheet(plan("race"), 75);
    expect(sheet.rows[2]).toMatchObject({ durationS: 312, arrivalS: 431 });
    expect(sheet.rows[4]).toMatchObject({ durationS: null, arrivalS: 1460 });
    expect(sheet.rows[1]).toMatchObject({ durationS: null, arrivalS: null });
  });

  it("tekent elk stuk op het profiel, met klim en sprint apart", () => {
    const sheet = buildPacingSheet(plan("race"), 75);
    expect(sheet.marks.map((mark) => [mark.text, mark.style])).toEqual([
      ["280 W", "label"],
      ["208 W", "label"],
      ["272 W", "markeer"],
      ["rol", "label"],
      ["480 W", "sprint"],
    ]);
  });

  it("toont in de groep of alleen alleen bij een wedstrijd", () => {
    expect(buildPacingSheet(plan("race"), 75).rows[2].position).toBe("alone");
    expect(buildPacingSheet(plan("tt"), 75).rows.every((row) => row.position === null)).toBe(true);
  });

  it("geeft bij een tijdrit een startgrens van 5 % boven het gemiddelde", () => {
    expect(buildPacingSheet(plan("tt"), 75).startCapWatts).toBe(252);
    expect(buildPacingSheet(plan("race"), 75).startCapWatts).toBeNull();
  });

  it("neemt plan, aandachtspunten en fiets over, zonder lege regels", () => {
    const sheet = buildPacingSheet(plan("race"), 75);
    expect(sheet.strategy).toBe("Rustig de klim op.");
    expect(sheet.risks).toEqual(["Te hard starten"]);
    expect(sheet.bike).toEqual({ frame: null, wheels: "Zipp 858" });
    expect(sheet.format).toBe("race");
  });

  it("werkt ook met een oud plan zonder doorrekening of keuzes", () => {
    const sheet = buildPacingSheet({ segments: SEGMENTS.slice(0, 2), summary: null, assumptions: null }, 75);
    expect(sheet.rows[0].watts).toBe(263);
    expect(sheet.rows[0].durationS).toBeNull();
    expect(sheet.avgWatts).toBeNull();
    expect(sheet.bike).toBeNull();
    expect(sheet.format).toBeNull();
  });

  it("schrijft een geneutraliseerd stuk niet als wattage", () => {
    const sheet = buildPacingSheet(
      { ...plan("race"), segments: [{ startKm: 0, endKm: 2, targetWkg: 2, label: "Neutraal", effort: "duur", kind: "neutral" }] },
      75,
    );
    expect(sheet.marks[0].text).toBe("neutraal");
  });
});

describe("opmaak", () => {
  it("kilometers en tijden", () => {
    expect(kmRange({ startKm: 6.5, endKm: 8.12 })).toBe("km 6,5–8,1");
    expect(sheetDuration(91)).toBe("1:31");
    expect(sheetDuration(2040)).toBe("34 min");
    expect(sheetDuration(3900)).toBe("1u 05m");
  });
});
