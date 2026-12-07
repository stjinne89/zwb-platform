import { describe, expect, it } from "vitest";
import { shortenKeepingCore } from "@/lib/training/shorten-today";
import type { WorkoutBlock } from "@/lib/training/workouts";

function block(label: string, durationMinutes: number, intensity: WorkoutBlock["intensity"]): WorkoutBlock {
  return { label, durationMinutes, target: "", notes: "", intensity };
}

const total = (blocks: WorkoutBlock[]) => blocks.reduce((sum, b) => sum + b.durationMinutes, 0);

// Sweet spot 4x12 van 120 minuten, zoals op 5 december 2026.
const sweetSpot = [
  block("Warming-up", 25, "endurance"),
  block("Sweet spot", 12, "tempo"),
  block("Herstel", 5, "recovery"),
  block("Sweet spot", 12, "tempo"),
  block("Herstel", 5, "recovery"),
  block("Sweet spot", 12, "tempo"),
  block("Herstel", 5, "recovery"),
  block("Sweet spot", 12, "tempo"),
  block("Duur", 22, "endurance"),
  block("Cooling-down", 10, "recovery"),
];

describe("shortenKeepingCore", () => {
  it("kort 120 minuten sweet spot in tot 90 en houdt de vier blokken", () => {
    const shorter = shortenKeepingCore(sweetSpot, 90);
    expect(shorter).not.toBeNull();
    expect(total(shorter!)).toBe(90);
    const core = shorter!.filter((b) => b.intensity === "tempo");
    expect(core).toHaveLength(4);
    expect(core.every((b) => b.durationMinutes === 12)).toBe(true);
  });

  it("geeft null als het herstel tussen de series meer dan half zou krimpen", () => {
    // Kern 48 min, meegevend 72: onder 48 + 36 = 84 minuten past hij niet.
    expect(shortenKeepingCore(sweetSpot, 84)).not.toBeNull();
    expect(shortenKeepingCore(sweetSpot, 83)).toBeNull();
    expect(shortenKeepingCore(sweetSpot, 60)).toBeNull();
  });

  it("kort een rit zonder kern altijd in", () => {
    const easy = [block("Duur", 150, "endurance")];
    const shorter = shortenKeepingCore(easy, 45);
    expect(total(shorter!)).toBe(45);
  });

  it("geeft null zonder blokken die mee kunnen geven", () => {
    expect(shortenKeepingCore([block("Tempo", 60, "tempo")], 45)).toBeNull();
  });

  it("geeft null als de training al past", () => {
    expect(shortenKeepingCore(sweetSpot, 120)).toBeNull();
    expect(shortenKeepingCore(sweetSpot, 150)).toBeNull();
  });
});
