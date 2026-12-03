import { describe, expect, it } from "vitest";
import {
  availabilityForAi,
  clampMinutes,
  dropWorkoutsOnBlockedDays,
  loadAvailability,
  loadAvailabilityRange,
  minutesForDate,
  mondayKey,
  normalizeMinutesByDay,
  shiftWeeks,
  weekdayOf,
} from "@/lib/training/availability";

describe("minutesForDate", () => {
  const plan = {
    default: { ma: 90, di: 120, wo: 60, do: 120, vr: 0, za: 180, zo: 180 },
    weeks: [
      {
        weekStart: "2026-09-07",
        minutesByDay: { ma: 240, di: 240, wo: 120, do: 180, vr: 195, za: 90, zo: 0 },
      },
    ],
  };

  it("laat de eigen rij van een week voorgaan op de standaard", () => {
    // Stijns situatie van 11 september: standaardvrijdag 0, maar deze week 195.
    expect(minutesForDate(plan, "2026-09-11")).toBe(195);
    expect(minutesForDate(plan, "2026-09-12")).toBe(90);
  });

  it("valt in een week zonder eigen rij terug op de standaard", () => {
    expect(minutesForDate(plan, "2026-09-18")).toBe(0);
    expect(minutesForDate(plan, "2026-09-19")).toBe(180);
  });

  it("kent geen grens zonder standaard en zonder weekrij", () => {
    expect(minutesForDate({ default: null, weeks: [] }, "2026-09-18")).toBeNull();
  });
});

describe("dropWorkoutsOnBlockedDays", () => {
  it("zet niets op een testdag of een vrijgemaakte dag", () => {
    const kept = dropWorkoutsOnBlockedDays(
      [
        { date: "2026-09-09", title: "Duur" },
        { date: "2026-09-10", title: "Sweet spot" },
        { date: "2026-09-11", title: "Herstel" },
        { date: "2026-09-12", title: "Lange rit" },
      ],
      new Set(["2026-09-10", "2026-09-12"]),
    );
    expect(kept.map((workout) => workout.title)).toEqual(["Duur", "Herstel"]);
  });
});

/**
 * Minimale supabase-stub: elke keten van .select/.eq/.or/... levert dezelfde
 * builder op, die zowel awaitbaar is als een maybeSingle() heeft.
 */
function fakeAdmin(tables: Record<string, unknown[]>) {
  return {
    from(table: string) {
      const rows = tables[table] ?? [];
      const builder = {
        select: () => builder,
        eq: () => builder,
        or: () => builder,
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => ({ data: rows[0] ?? null }),
        then: (resolve: (value: { data: unknown[] }) => unknown) => resolve({ data: rows }),
      };
      return builder;
    },
  } as never;
}

describe("mondayKey", () => {
  it("trekt een doordeweekse dag naar de maandag ervoor", () => {
    // 2026-08-10 is een maandag, 2026-08-13 de donderdag erna.
    expect(mondayKey("2026-08-13")).toBe("2026-08-10");
  });

  it("laat een maandag staan", () => {
    expect(mondayKey("2026-08-10")).toBe("2026-08-10");
  });

  it("rekent een zondag naar de maandag van diezelfde week, niet de dag erna", () => {
    expect(mondayKey("2026-08-16")).toBe("2026-08-10");
  });

  it("verspringt niet rond de zomertijdgrens", () => {
    // In de nacht van zaterdag 28 op zondag 29 maart 2026 gaat de klok vooruit.
    expect(mondayKey("2026-03-29")).toBe("2026-03-23");
    expect(mondayKey("2026-03-30")).toBe("2026-03-30");
    // En terug, eind oktober 2026.
    expect(mondayKey("2026-10-25")).toBe("2026-10-19");
  });
});

describe("shiftWeeks en weekdayOf", () => {
  it("schuift een week vooruit en terug", () => {
    expect(shiftWeeks("2026-08-10", 1)).toBe("2026-08-17");
    expect(shiftWeeks("2026-08-10", -1)).toBe("2026-08-03");
  });

  it("benoemt de weekdag met maandag als eerste dag", () => {
    expect(weekdayOf("2026-08-10")).toBe("ma");
    expect(weekdayOf("2026-08-16")).toBe("zo");
  });
});

describe("clampMinutes", () => {
  it("rondt af op stappen van 5 minuten", () => {
    expect(clampMinutes(52)).toBe(50);
    expect(clampMinutes(53)).toBe(55);
  });

  it("houdt de waarde binnen de grenzen van de schuifbalk", () => {
    expect(clampMinutes(-30)).toBe(0);
    expect(clampMinutes(1000)).toBe(360);
  });

  it("leest onzin als nul", () => {
    expect(clampMinutes("geen idee")).toBe(0);
    expect(clampMinutes(null)).toBe(0);
  });
});

describe("normalizeMinutesByDay", () => {
  it("houdt alleen echte weekdagen over", () => {
    expect(normalizeMinutesByDay({ ma: 60, xx: 30 })).toEqual({ ma: 60 });
  });

  it("laat een dag zonder waarde weg in plaats van hem op nul te zetten", () => {
    expect(normalizeMinutesByDay({ ma: 60, di: null })).toEqual({ ma: 60 });
  });
});

describe("loadAvailability", () => {
  const week = "2026-08-10";

  it("pakt de rij van die week als die er is", async () => {
    const admin = fakeAdmin({
      training_availability: [
        { week_start: week, minutes_by_day: { ma: 60 } },
        { week_start: null, minutes_by_day: { ma: 30 } },
      ],
    });
    const result = await loadAvailability(admin, "lid", week);
    expect(result.source).toBe("week");
    expect(result.minutesByDay.ma).toBe(60);
  });

  it("valt terug op de standaardweek als die week niets heeft", async () => {
    const admin = fakeAdmin({
      training_availability: [{ week_start: null, minutes_by_day: { di: 90 } }],
    });
    const result = await loadAvailability(admin, "lid", week);
    expect(result.source).toBe("default");
    expect(result.minutesByDay.di).toBe(90);
    // De week waarvoor het geldt blijft wel de gevraagde week.
    expect(result.weekStart).toBe(week);
  });

  it("valt daarna terug op de beschikbare dagen van het doel", async () => {
    const admin = fakeAdmin({
      training_availability: [],
      training_goals: [{ available_days: ["di", "do"] }],
    });
    const result = await loadAvailability(admin, "lid", week);
    expect(result.source).toBe("goal");
    // Niet-aangevinkte dagen staan expliciet op nul; aangevinkte blijven open.
    expect(result.minutesByDay.ma).toBe(0);
    expect(result.minutesByDay.di).toBeUndefined();
    expect(result.minutesByDay.do).toBeUndefined();
  });

  it("gebruikt zonder week de standaardrij", async () => {
    const admin = fakeAdmin({
      training_availability: [{ week_start: null, minutes_by_day: { zo: 120 } }],
    });
    const result = await loadAvailability(admin, "lid", null);
    expect(result.source).toBe("default");
    expect(result.weekStart).toBeNull();
  });
});

describe("loadAvailabilityRange", () => {
  const from = "2026-08-12"; // woensdag in de week van 2026-08-10
  const to = "2026-09-06"; // zondag in de week van 2026-08-31

  it("scheidt de weekrijen van de standaardrij", async () => {
    const admin = fakeAdmin({
      training_availability: [
        { week_start: null, minutes_by_day: { ma: 60 } },
        { week_start: "2026-08-17", minutes_by_day: { ma: 0, di: 90 } },
      ],
    });
    const plan = await loadAvailabilityRange(admin, "lid", from, to);
    expect(plan.default).toEqual({ ma: 60 });
    expect(plan.weeks).toEqual([
      { weekStart: "2026-08-17", minutesByDay: { ma: 0, di: 90 }, strengthDays: [] },
    ]);
  });

  it("laat weken buiten het venster weg en zet de rest op volgorde", async () => {
    const admin = fakeAdmin({
      training_availability: [
        { week_start: "2026-08-24", minutes_by_day: { wo: 45 } },
        { week_start: "2026-08-03", minutes_by_day: { wo: 120 } }, // week vóór het venster
        { week_start: "2026-09-14", minutes_by_day: { wo: 30 } }, // week ná het venster
        { week_start: "2026-08-10", minutes_by_day: { wo: 60 } },
      ],
    });
    const plan = await loadAvailabilityRange(admin, "lid", from, to);
    expect(plan.weeks.map((week) => week.weekStart)).toEqual(["2026-08-10", "2026-08-24"]);
  });

  it("geeft een leeg plan als het lid niets heeft ingevuld", async () => {
    const admin = fakeAdmin({ training_availability: [] });
    const plan = await loadAvailabilityRange(admin, "lid", from, to);
    expect(plan).toEqual({ default: null, defaultStrengthDays: [], weeks: [] });
  });
});

describe("availabilityForAi", () => {
  it("geeft de hele reeks mee, niet alleen de week van vandaag", async () => {
    const admin = fakeAdmin({
      training_availability: [
        { week_start: null, minutes_by_day: { za: 180 } },
        { week_start: "2026-08-10", minutes_by_day: { za: 60 } },
        { week_start: "2026-08-17", minutes_by_day: { za: 0 } },
      ],
    });
    const result = await availabilityForAi(admin, "lid", "2026-08-12", "2026-08-23");
    expect(result?.default).toEqual({ za: 180 });
    expect(result?.weeks).toHaveLength(2);
    expect(result?.weeks[1]).toEqual({ weekStart: "2026-08-17", minutesByDay: { za: 0 } });
  });

  it("geeft niets mee als er geen beschikbaarheid is ingevuld", async () => {
    const admin = fakeAdmin({ training_availability: [] });
    expect(await availabilityForAi(admin, "lid", "2026-08-12", "2026-08-23")).toBeNull();
  });
});
