import { describe, expect, it } from "vitest";
import { hardSessionsBesideEvent, supersedableWorkouts } from "@/lib/training/publish";

function workout(planId: string, date: string, status = "planned", origin = "ai") {
  return { plan_id: planId, scheduled_at: `${date}T09:00:00+01:00`, status, origin };
}

const geenNieuwere = new Set<string>();
const alleDagen = new Set<string>();
// Vóór alle datums hieronder, zodat het bereik er volledig overheen valt.
const nu = new Date("2026-08-01T00:00:00Z");

describe("supersedableWorkouts", () => {
  it("vervangt geplande workouts van een ouder plan binnen het bereik", () => {
    const rows = [workout("oud", "2026-08-11"), workout("oud", "2026-08-13")];
    const result = supersedableWorkouts(rows, {
      newerPlanIds: geenNieuwere,
      dayKeys: alleDagen,
      wholeRange: true,
      now: nu,
    });
    expect(result).toHaveLength(2);
  });

  it("laat een workout uit een nieuwer plan met rust", () => {
    // Twee herzieningen streepten elkaar anders volledig weg: de eerste verving
    // de tweede en de tweede daarna de eerste.
    const rows = [workout("oud", "2026-08-11"), workout("nieuwer", "2026-08-11")];
    const result = supersedableWorkouts(rows, {
      newerPlanIds: new Set(["nieuwer"]),
      dayKeys: alleDagen,
      wholeRange: true,
      now: nu,
    });
    expect(result.map((row) => row.plan_id)).toEqual(["oud"]);
  });

  it("laat afspraken van het lid zelf staan", () => {
    // Een eigen rit en een toegezegd clubevent zijn afspraken, geen voorstellen;
    // een herziening plant eromheen in plaats van eroverheen.
    const rows = [
      workout("oud", "2026-08-11", "planned", "member"),
      workout("oud", "2026-08-12", "planned", "event"),
      workout("oud", "2026-08-13", "planned", "ai"),
    ];
    const result = supersedableWorkouts(rows, {
      newerPlanIds: geenNieuwere,
      dayKeys: alleDagen,
      wholeRange: true,
      now: nu,
    });
    expect(result).toHaveLength(1);
    expect(result[0].origin).toBe("ai");
  });

  it("laat gereden en overgeslagen sessies staan", () => {
    const rows = [
      workout("oud", "2026-08-11", "completed"),
      workout("oud", "2026-08-12", "skipped"),
      workout("oud", "2026-08-13", "planned"),
    ];
    const result = supersedableWorkouts(rows, {
      newerPlanIds: geenNieuwere,
      dayKeys: alleDagen,
      wholeRange: true,
      now: nu,
    });
    expect(result).toHaveLength(1);
    expect(result[0].scheduled_at).toContain("2026-08-13");
  });

  it("raakt zonder bereik alleen de dagen waar dit plan zelf iets neerzet", () => {
    const rows = [workout("oud", "2026-08-11"), workout("oud", "2026-08-13")];
    const result = supersedableWorkouts(rows, {
      newerPlanIds: geenNieuwere,
      dayKeys: new Set(["2026-08-13"]),
      wholeRange: false,
    });
    expect(result).toHaveLength(1);
    expect(result[0].scheduled_at).toContain("2026-08-13");
  });

  it("laat met bereik ook dagen vervallen waar dit plan niets plant", () => {
    // Zo verdwijnt een geschrapte trainingsdag echt uit de kalender.
    const rows = [workout("oud", "2026-08-11")];
    const result = supersedableWorkouts(rows, {
      newerPlanIds: geenNieuwere,
      dayKeys: new Set(["2026-08-13"]),
      wholeRange: true,
      now: nu,
    });
    expect(result).toHaveLength(1);
  });
});

describe("supersedableWorkouts en tests", () => {
  it("laat een FTP-test staan, ook als die uit de bibliotheek komt", () => {
    // Een test uit de bibliotheek draagt origin 'ai', maar is een meetmoment:
    // de wattages van de weken erna hangen aan de uitslag. Wegstrepen zou het
    // lid met een uitslagvraag zonder training achterlaten.
    const rows = [
      { ...workout("oud", "2026-08-11"), test_type: "ramp" },
      { ...workout("oud", "2026-08-12"), test_type: null },
    ];
    const result = supersedableWorkouts(rows, {
      newerPlanIds: geenNieuwere,
      dayKeys: alleDagen,
      wholeRange: true,
      now: nu,
    });
    expect(result.map((row) => row.scheduled_at.slice(0, 10))).toEqual(["2026-08-12"]);
  });
});

describe("supersedableWorkouts en een zelf gekozen duur", () => {
  // Rolf en Bart, november 2026: "Duur aanpassen" maakte van een training een
  // eigen rit, waarna geen herziening hem nog kon bijstellen. De duur is nu een
  // wens, geen afspraak.
  const rows = [
    { ...workout("oud", "2026-08-11"), member_duration_minutes: 180 },
    { ...workout("oud", "2026-08-12"), member_duration_minutes: null },
  ];

  it("vervangt de training als het nieuwe schema die dag iets plant", () => {
    const result = supersedableWorkouts(rows, {
      newerPlanIds: geenNieuwere,
      dayKeys: new Set(["2026-08-11"]),
      wholeRange: true,
      now: nu,
    });
    expect(result.map((row) => row.scheduled_at.slice(0, 10))).toEqual([
      "2026-08-11",
      "2026-08-12",
    ]);
  });

  it("laat de training staan als het nieuwe schema de dag leeg laat", () => {
    const result = supersedableWorkouts(rows, {
      newerPlanIds: geenNieuwere,
      dayKeys: alleDagen,
      wholeRange: true,
      now: nu,
    });
    expect(result.map((row) => row.scheduled_at.slice(0, 10))).toEqual(["2026-08-12"]);
  });
});

describe("hardSessionsBesideEvent", () => {
  // Karen, 10 november 2026: VO2max 5x4 om 09:00 en 's avonds een ladderrace.
  const dag = "2026-11-10";
  const rij = (intensity: string, extra: Record<string, unknown> = {}) => ({
    plan_id: "schema",
    scheduled_at: "2026-11-10 08:00:00+00",
    status: "planned",
    origin: "ai",
    intensity,
    ...extra,
  });

  it("haalt een zware training van de racedag weg", () => {
    const result = hardSessionsBesideEvent([rij("vo2max"), rij("threshold"), rij("anaerobic")], dag);
    expect(result).toHaveLength(3);
  });

  it("laat naast een groepsrit een rustige training staan", () => {
    const result = hardSessionsBesideEvent([rij("endurance"), rij("recovery"), rij("tempo")], dag);
    expect(result).toHaveLength(0);
  });

  it("haalt naast een race ook een rustige training weg", () => {
    // Femke, 2 december 2026: Tempo 3x20 van twee uur naast een Club Ladder-race.
    const result = hardSessionsBesideEvent(
      [rij("endurance"), rij("recovery"), rij("tempo"), rij("vo2max")],
      dag,
      "race",
    );
    expect(result).toHaveLength(4);
  });

  it("laat naast een race afspraken, tests en gereden sessies staan", () => {
    const result = hardSessionsBesideEvent(
      [
        rij("race", { origin: "event" }),
        rij("endurance", { origin: "member" }),
        rij("tempo", { test_type: "ramp" }),
        rij("tempo", { status: "completed" }),
      ],
      dag,
      "race",
    );
    expect(result).toHaveLength(0);
  });

  it("laat afspraken, tests en gereden sessies staan", () => {
    const result = hardSessionsBesideEvent(
      [
        rij("race", { origin: "event" }),
        rij("threshold", { origin: "member" }),
        rij("vo2max", { test_type: "ramp" }),
        rij("vo2max", { status: "completed" }),
      ],
      dag,
    );
    expect(result).toHaveLength(0);
  });

  it("raakt alleen de dag van het event", () => {
    const result = hardSessionsBesideEvent(
      [rij("vo2max", { scheduled_at: "2026-11-11 08:00:00+00" })],
      dag,
    );
    expect(result).toHaveLength(0);
  });
});

describe("supersedableWorkouts en wat al voorbij is", () => {
  // Jeroen, 17 oktober 2026: een herziening om 21:23 (19:23 UTC) met bereik vanaf
  // die dag, waarvan het eerste nieuwe schema pas op 19 oktober begon.
  const herziening = new Date("2026-10-17T19:23:00Z");
  const rows = [
    { plan_id: "oud", scheduled_at: "2026-10-17T08:00:00+00:00", status: "planned", origin: "ai" },
    { plan_id: "oud", scheduled_at: "2026-10-18T08:00:00+00:00", status: "planned", origin: "ai" },
    { plan_id: "oud", scheduled_at: "2026-10-19T08:00:00+00:00", status: "planned", origin: "ai" },
  ];

  it("laat een training van vandaag staan waarvan het tijdstip al voorbij is", () => {
    const result = supersedableWorkouts(rows, {
      newerPlanIds: geenNieuwere,
      dayKeys: new Set(["2026-10-19"]),
      wholeRange: true,
      now: herziening,
    });
    expect(result.map((row) => row.scheduled_at.slice(0, 10))).toEqual([
      "2026-10-18",
      "2026-10-19",
    ]);
  });

  it("vervangt een voorbije training wel als het nieuwe schema die dag iets plant", () => {
    const result = supersedableWorkouts(rows, {
      newerPlanIds: geenNieuwere,
      dayKeys: new Set(["2026-10-17", "2026-10-19"]),
      wholeRange: true,
      now: herziening,
    });
    expect(result).toHaveLength(3);
  });

  it("vervangt een training van vandaag die nog moet beginnen", () => {
    const avond = [
      { plan_id: "oud", scheduled_at: "2026-10-17T20:00:00+00:00", status: "planned", origin: "ai" },
    ];
    const result = supersedableWorkouts(avond, {
      newerPlanIds: geenNieuwere,
      dayKeys: new Set(["2026-10-19"]),
      wholeRange: true,
      now: herziening,
    });
    expect(result).toHaveLength(1);
  });
});
