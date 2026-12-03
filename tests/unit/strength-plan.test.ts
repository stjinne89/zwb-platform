import { describe, expect, it } from "vitest";
import {
  easeKeySessionsOnStrengthDays,
  isKeySession,
  promptHadStrengthOn,
  strengthConflict,
  strengthDaysFrom,
} from "@/lib/training/strength-plan";
import {
  normalizeStrengthDays,
  strengthDatesInRange,
  strengthDaysFromForm,
} from "@/lib/training/availability";
import { composePlan } from "@/lib/training/engine/compose";
import { adaptDay } from "@/lib/training/engine/daily";
import { buildSession } from "@/lib/training/engine/catalog";
import { mondayKey, shiftDays, weekdayOf } from "@/lib/training/engine/calendar";
import type { TrainingAiInput, WeekPlan } from "@/lib/training/engine/types";
import type { GeneratedWorkout } from "@/lib/training/ai";
import { baseInput } from "./engine/fixtures";

// Krachttraining in het fietsschema (besluit van de eigenaar, 2026-12-03): geen
// sleutelsessie op een krachtdag, liefst ook niet de dag erna.

describe("sleutelsessie", () => {
  it("herkent drempel, VO2max, anaeroob en sweet spot, niet tempo of duur", () => {
    expect(isKeySession({ intensity: "threshold", title: "Drempel 3x12" })).toBe(true);
    expect(isKeySession({ intensity: "vo2max" })).toBe(true);
    expect(isKeySession({ intensity: "anaerobic", title: "Sprints" })).toBe(true);
    expect(isKeySession({ intensity: "tempo", title: "Sweet spot 3x15" })).toBe(true);
    expect(isKeySession({ intensity: "tempo", title: "Tempo 2x20" })).toBe(false);
    expect(isKeySession({ intensity: "endurance", title: "Rustige duur" })).toBe(false);
  });

  it("weet of een dag de krachtdag zelf is of de dag erna", () => {
    const days = new Set(["2026-12-03"]);
    expect(strengthConflict("2026-12-03", days)).toBe("same");
    expect(strengthConflict("2026-12-04", days)).toBe("after");
    expect(strengthConflict("2026-12-02", days)).toBeNull();
  });
});

describe("gedane krachtsessies", () => {
  it("telt WeightTraining, een Workout met spieren en de eigen krachtseries", () => {
    const days = strengthDaysFrom({
      intervals: [
        { intervals_id: "i1", type: "WeightTraining", start_date_local: "2026-12-03T18:00:00", moving_time_seconds: 3600 },
        { intervals_id: "i2", type: "Workout", start_date_local: "2026-12-01", moving_time_seconds: 1800 },
        { intervals_id: "i3", type: "Workout", start_date_local: "2026-11-30", moving_time_seconds: 1800 },
      ],
      musclesById: new Map([["i2", ["schouders"]]]),
      zwb: [
        { series_id: "kracht", completed_on: "2026-12-03", minutes: 20 },
        { series_id: "springen", completed_on: "2026-11-29", minutes: 10 },
      ],
      strengthSeriesIds: new Set(["kracht"]),
    });
    expect(days).toEqual([
      { date: "2026-12-01", minutes: 30 },
      { date: "2026-12-03", minutes: 80 },
    ]);
  });

  it("ziet in de opgeslagen invoer of een voorstel de krachtdag al kende", () => {
    const summary = JSON.stringify({ recentStrength: [{ date: "2026-12-03", minutes: 60 }] });
    expect(promptHadStrengthOn(summary, "2026-12-03")).toBe(true);
    expect(promptHadStrengthOn(summary, "2026-12-04")).toBe(false);
    expect(promptHadStrengthOn("{}", "2026-12-03")).toBe(false);
    expect(promptHadStrengthOn("geen json", "2026-12-03")).toBe(false);
  });
});

describe("krachtdagen in de beschikbaarheid", () => {
  it("leest het vinkje uit het formulier en houdt alleen weekdagen", () => {
    const form = new FormData();
    form.set("strength_di", "1");
    form.set("strength_do", "on");
    form.set("strength_za", "");
    expect(strengthDaysFromForm(form)).toEqual(["di", "do"]);
    expect(normalizeStrengthDays(["zo", "ma", "maandag", "ma"])).toEqual(["ma", "zo"]);
  });

  it("laat een eigen weekrij voorgaan, ook zonder krachtdag", () => {
    const plan = {
      default: null,
      defaultStrengthDays: ["di" as const],
      weeks: [{ weekStart: "2026-12-07", minutesByDay: {}, strengthDays: [] }],
    };
    expect(strengthDatesInRange(plan, "2026-11-30", "2026-12-13")).toEqual(["2026-12-01"]);
  });
});

describe("vangnet na de AI", () => {
  const workout = (date: string, intensity: GeneratedWorkout["intensity"], title: string, minutes = 120) =>
    ({ date, title, intensity, durationMinutes: minutes, description: "", targetType: "power", blocks: [] }) as unknown as GeneratedWorkout;

  it("maakt een sleutelsessie op een krachtdag rustige duur van hooguit negentig minuten", () => {
    const { workouts, eased } = easeKeySessionsOnStrengthDays(
      [
        workout("2026-12-03", "threshold", "Drempel 3x12"),
        workout("2026-12-04", "vo2max", "VO2max 5x4"),
        workout("2026-12-05", "endurance", "Rustige duur"),
      ],
      new Set(["2026-12-03", "2026-12-05"]),
      250,
    );
    expect(eased).toEqual(["2026-12-03"]);
    expect(workouts[0]).toMatchObject({ date: "2026-12-03", intensity: "endurance" });
    expect(workouts[0].durationMinutes).toBeLessThanOrEqual(90);
    // De dag erna blijft aan de prompt; een rustige rit op een krachtdag ook.
    expect(workouts[1].intensity).toBe("vo2max");
    expect(workouts[2].title).toBe("Rustige duur");
  });
});

describe("regelmotor", () => {
  function weeksFor(input: TrainingAiInput): WeekPlan[] {
    const window = input.planWindow!;
    const weeks: WeekPlan[] = [];
    for (let monday = mondayKey(window.from); monday <= window.to; monday = shiftDays(monday, 7)) {
      const sunday = shiftDays(monday, 6);
      weeks.push({
        weekStart: monday,
        from: monday < window.from ? window.from : monday,
        to: sunday > window.to ? window.to : sunday,
        kind: "opbouw",
        targetMinutes: 360,
        capacityMinutes: 600,
        keySessions: 2,
        level: 0.5,
        longRideMinutes: 150,
        reasons: [],
      });
    }
    return weeks;
  }

  it("plant geen sleutelsessie op een krachtdag", () => {
    const base = baseInput({
      availability: { default: { ma: 90, di: 90, wo: 90, do: 90, vr: 90, za: 180, zo: 120 }, weeks: [] },
    });
    const strengthDays: string[] = [];
    for (let day = base.planWindow!.from; day <= base.planWindow!.to; day = shiftDays(day, 1)) {
      if (weekdayOf(day) === "di" || weekdayOf(day) === "do") strengthDays.push(day);
    }
    const input = { ...base, availability: { ...base.availability!, strengthDays } };
    const { workouts } = composePlan({ input, window: input.planWindow!, weeks: weeksFor(input), buildSession });
    const keys = workouts.filter((workout) => isKeySession(workout));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter((workout) => strengthDays.includes(workout.date))).toEqual([]);
  });

  const today = "2026-10-20";
  const dayInput = (overrides: Partial<TrainingAiInput>) =>
    baseInput({
      currentPlan: {
        title: "Blok",
        fromDate: today,
        toDate: "2026-10-25",
        workouts: [
          { date: today, title: "Drempel 3x12", durationMinutes: 75, intensity: "threshold" },
          { date: "2026-10-22", title: "VO2max 5x4", durationMinutes: 70, intensity: "vo2max" },
        ],
      },
      today: null,
      todayRides: [],
      yesterday: null,
      ...overrides,
    });

  it("maakt de sleutelsessie van vandaag rustig na kracht gisteren of vandaag", () => {
    for (const date of ["2026-10-19", today]) {
      const result = adaptDay(dayInput({ recentStrength: [{ date, minutes: 60 }] }), buildSession);
      expect(result.reasons.map((reason) => reason.rule)).toContain("dag.kracht");
      expect(result.workouts).toHaveLength(1);
      expect(result.workouts[0]).toMatchObject({ date: today, intensity: "endurance" });
    }
  });

  it("doet niets met krachttraining van eerder in de week", () => {
    const result = adaptDay(dayInput({ recentStrength: [{ date: "2026-10-17", minutes: 60 }] }), buildSession);
    expect(result.reasons.map((reason) => reason.rule)).not.toContain("dag.kracht");
  });
});
