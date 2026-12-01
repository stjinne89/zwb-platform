import { describe, expect, it } from "vitest";
import {
  estimateEventMinutes,
  eventWorkoutBlocks,
  eventWorkoutDefaults,
  eventWorkoutDescription,
  eventWorkoutTextUpdate,
  loadScheduleEvents,
  zwiftGroupKind,
  zwiftRaceIntensityFactor,
  zwiftRaceKind,
  type ClubEventRow,
} from "@/lib/training/events";
import { estimateTrainingLoad } from "@/lib/training/workouts";

function event(over: Partial<ClubEventRow> = {}): ClubEventRow {
  return {
    id: "e1",
    title: "Clubrit",
    type: "outdoor",
    start_at: "2026-08-16T09:00:00+02:00",
    end_at: null,
    distance_km: null,
    elevation_m: null,
    ...over,
  };
}

describe("eventWorkoutDefaults", () => {
  it("gebruikt de eindtijd als die er is", () => {
    const result = eventWorkoutDefaults(
      event({ start_at: "2026-08-16T09:00:00+02:00", end_at: "2026-08-16T11:30:00+02:00" }),
    );
    expect(result.durationMinutes).toBe(150);
  });

  it("rekent anders de afstand om naar minuten", () => {
    // 102 km bij 34 km/u = 3 uur, zonder hoogtemeters.
    expect(eventWorkoutDefaults(event({ distance_km: 102 })).durationMinutes).toBe(180);
  });

  it("telt hoogtemeters mee in de duur", () => {
    const flat = eventWorkoutDefaults(event({ distance_km: 102, elevation_m: 0 }));
    const hilly = eventWorkoutDefaults(event({ distance_km: 102, elevation_m: 2000 }));
    // 2000 hm bij 45 min per 1000 hm = anderhalf uur extra.
    expect(hilly.durationMinutes - flat.durationMinutes).toBe(90);
  });

  it("valt terug op een typegemiddelde zonder eindtijd en afstand", () => {
    expect(eventWorkoutDefaults(event({ type: "outdoor" })).durationMinutes).toBe(120);
    // Mediaan van de gereden ZRL-races; 60 minuten gaf elke race 100 TSS.
    expect(eventWorkoutDefaults(event({ type: "zrl" })).durationMinutes).toBe(50);
    expect(eventWorkoutDefaults(event({ type: "training" })).durationMinutes).toBe(75);
  });

  it("laat een wedstrijd als race tellen en een clubrit als duur", () => {
    expect(eventWorkoutDefaults(event({ type: "zrl" })).intensity).toBe("race");
    expect(eventWorkoutDefaults(event({ type: "ladder" })).intensity).toBe("race");
    expect(eventWorkoutDefaults(event({ type: "outdoor" })).intensity).toBe("endurance");
  });

  it("houdt de duur binnen wat een workout mag zijn", () => {
    expect(
      eventWorkoutDefaults(event({ distance_km: 700, elevation_m: 9000 })).durationMinutes,
    ).toBeLessThanOrEqual(720);
    expect(eventWorkoutDefaults(event({ distance_km: 1 })).durationMinutes).toBeGreaterThanOrEqual(
      20,
    );
  });

  it("negeert een eindtijd die vóór de start ligt", () => {
    const result = eventWorkoutDefaults(
      event({ start_at: "2026-08-16T09:00:00+02:00", end_at: "2026-08-16T08:00:00+02:00" }),
    );
    expect(result.durationMinutes).toBe(120);
  });

  it("valt bij een onbekend type terug op de buitenrit-standaard", () => {
    expect(eventWorkoutDefaults(event({ type: "iets_nieuws" })).durationMinutes).toBe(120);
  });

  it("kent gran_fondo en zwift als eigen type", () => {
    // Vielen eerder stilzwijgend terug op 'outdoor'.
    expect(eventWorkoutDefaults(event({ type: "gran_fondo" })).durationMinutes).toBe(300);
    expect(eventWorkoutDefaults(event({ type: "zwift" })).durationMinutes).toBe(60);
    expect(eventWorkoutDefaults(event({ type: "zwift" })).intensity).toBe("race");
  });
});

describe("rondekoers op een GPX", () => {
  const peel = { type: "gravel_race", gpx_path: "u/peel.gpx", distance_km: "8.14", elevation_m: 5 };

  it("telt de ronde uit de GPX keer het aantal rondes", () => {
    // 10 × 8,14 km = 81,4 km bij 34 km/u, plus 50 hm.
    expect(eventWorkoutDefaults(event({ ...peel, type: "outdoor", laps: 10 })).durationMinutes).toBe(146);
  });

  it("neemt een ingestelde koersduur over, ook boven de eindtijd", () => {
    const result = eventWorkoutDefaults(
      event({ ...peel, duration_minutes: 150, end_at: "2026-08-16T17:00:00+02:00" }),
    );
    expect(result.durationMinutes).toBe(150);
  });

  it("blijft zonder rondes of duur één ronde", () => {
    expect(eventWorkoutDefaults(event({ ...peel, type: "outdoor" })).durationMinutes).toBe(20);
  });

  it("rijdt een gravelkoers als race, met een doel rond de verwachte IF", () => {
    const result = eventWorkoutDefaults(event({ ...peel, duration_minutes: 150 }));
    expect(result.intensity).toBe("race");
    expect(result.target).toBe("76-86%");
    // 150 minuten op IF 0,81: ruim 160 TSS, niet de 250 van de hele raceband.
    const tss = estimateTrainingLoad(eventWorkoutBlocks(event({ ...peel, duration_minutes: 150 })));
    expect(tss).toBeGreaterThan(150);
    expect(tss).toBeLessThan(175);
  });

  it("rekent gravel trager dan de weg", () => {
    // 10 rondes = 146 minuten op de weg, keer 1,11.
    expect(eventWorkoutDefaults(event({ ...peel, laps: 10 })).durationMinutes).toBe(162);
  });

  it("laat de ronden van een Zwift-route aan zwiftRaceTotals", () => {
    const zwift = event({ type: "zwift", gpx_path: "u/x.gpx", zwift_route_id: 1, distance_km: 40, laps: 3 });
    expect(eventWorkoutDefaults(zwift).durationMinutes).toBe(eventWorkoutDefaults({ ...zwift, laps: null }).durationMinutes);
  });
});

describe("Zwift-races", () => {
  const frrEtappe = event({
    title: "FRR Ignite · Etappe 1 · 07:00",
    type: "flamme_rouge",
    distance_km: 42.9,
    elevation_m: 333,
    zwift_event_type: "RACE",
  });

  it("rekent een Zwift-race met racesnelheid, niet met die van een buitenrit", () => {
    // 42,9 km bij 40,6 km/u; 333 hm is minder dan 10 per km en telt niet als
    // klim: 63 minuten. Het buitenritmodel gaf hier 83.
    expect(eventWorkoutDefaults(frrEtappe).durationMinutes).toBe(63);
  });

  it("geeft een Zwift-race een vermogensdoel rond de verwachte IF", () => {
    // IF bij 63 minuten: 1,05 - 0,0019 x 63 = 0,93.
    expect(eventWorkoutDefaults(frrEtappe).target).toBe("88-98%");
    expect(eventWorkoutDefaults(event({ type: "outdoor" })).target).toBe("");
  });

  it("laat de geplande TSS met de race meeschalen", () => {
    const kort = estimateTrainingLoad(
      eventWorkoutBlocks(event({ type: "zrl", distance_km: 27.57, elevation_m: 199 })),
    );
    const lang = estimateTrainingLoad(
      eventWorkoutBlocks(event({ type: "zrl", distance_km: 35.42, elevation_m: 309 })),
    );
    expect(kort).toBeLessThan(lang);
    expect(kort).toBeGreaterThan(55);
    expect(lang).toBeLessThan(90);
  });

  it("herkent een TTT aan het Zwift-type of de WTRL-tag", () => {
    expect(zwiftRaceKind(event({ type: "zrl", zwift_event_type: "TEAM_TIME_TRIAL" }))).toBe("ttt");
    expect(zwiftRaceKind(event({ type: "zrl", zwift_tags: ["wtrl", "zrl", "ttt"] }))).toBe("ttt");
    expect(zwiftRaceKind(event({ type: "zrl", zwift_tags: ["wtrl", "zrl", "scr"] }))).toBe("race");
  });

  it("rijdt een TTT sneller dan een race over dezelfde route", () => {
    const route = { type: "zrl", distance_km: 30, elevation_m: 200 };
    const race = eventWorkoutDefaults(event(route)).durationMinutes;
    const ttt = eventWorkoutDefaults(
      event({ ...route, zwift_event_type: "TEAM_TIME_TRIAL" }),
    ).durationMinutes;
    expect(ttt).toBeLessThan(race);
  });

  it("telt een Zwift-groepsrit niet als race", () => {
    expect(zwiftRaceKind(event({ type: "zwift", zwift_event_type: "GROUP_RIDE" }))).toBeNull();
    expect(zwiftRaceKind(event({ type: "zwift", zwift_event_type: "RACE" }))).toBe("race");
    expect(zwiftRaceKind(event({ type: "outdoor" }))).toBeNull();
  });

  it("rekent zonder afstand met de route en het aantal ronden", () => {
    // Route van ZRL R1 W2; de link gaf voor drie ronden 26,62 km en 232 hm.
    const viaRoute = eventWorkoutDefaults(
      event({ type: "zrl", zwift_route_id: 2592027600, laps: 3 }),
    ).durationMinutes;
    const viaLink = eventWorkoutDefaults(
      event({ type: "zrl", distance_km: 26.62, elevation_m: 232 }),
    ).durationMinutes;
    expect(viaRoute).toBe(viaLink);
  });

  it("laat een eindtijd voorgaan op de route", () => {
    const result = eventWorkoutDefaults({
      ...frrEtappe,
      start_at: "2026-10-03T07:00:00+02:00",
      end_at: "2026-10-03T08:30:00+02:00",
    });
    expect(result.durationMinutes).toBe(90);
  });

  it("houdt de IF tussen 0,80 en 1,00", () => {
    expect(zwiftRaceIntensityFactor(10)).toBe(1);
    expect(zwiftRaceIntensityFactor(55)).toBeCloseTo(0.9455, 4);
    expect(zwiftRaceIntensityFactor(200)).toBe(0.8);
  });
});

describe("Zwift-groepsritten", () => {
  // De rit van 18 oktober 2026: stond op 260 minuten op 100% FTP, 433 TSS.
  const zwiftRitje = event({
    title: "Zwift ritje",
    type: "zwift",
    distance_km: 121.98,
    elevation_m: 990,
    zwift_event_type: "GROUP_RIDE",
  });

  it("herkent een groepsrit en een groepstraining aan het Zwift-type", () => {
    expect(zwiftGroupKind(zwiftRitje)).toBe("ride");
    expect(zwiftGroupKind(event({ type: "zwift", zwift_event_type: "GROUP_WORKOUT" }))).toBe("workout");
    expect(zwiftGroupKind(event({ type: "zwift", zwift_event_type: "RACE" }))).toBeNull();
    expect(zwiftGroupKind(event({ type: "zwift" }))).toBeNull();
  });

  it("geeft een groepsrit duur met een doel van 70-80% FTP", () => {
    const result = eventWorkoutDefaults(zwiftRitje);
    expect(result.intensity).toBe("endurance");
    expect(result.target).toBe("70-80%");
  });

  it("rekent een groepsrit met het eigen Zwift-tempo", () => {
    // 121,98 km bij 41,6 km/u plus 990 hm x 0,026 min: 202 minuten.
    expect(eventWorkoutDefaults(zwiftRitje).durationMinutes).toBe(202);
  });

  it("laat een eindtijd voorgaan bij een groepsrit, op 75% FTP", () => {
    const mondayRide = event({
      type: "zwift",
      start_at: "2026-10-26T18:35:00+01:00",
      end_at: "2026-10-26T19:35:00+01:00",
      distance_km: 28.66,
      elevation_m: 212,
      zwift_event_type: "GROUP_RIDE",
    });
    expect(eventWorkoutDefaults(mondayRide).durationMinutes).toBe(60);
    // Een uur op IF 0,75: 56 TSS, waar het als race 100 was.
    expect(estimateTrainingLoad(eventWorkoutBlocks(mondayRide))).toBeCloseTo(56, 0);
  });

  it("geeft een groepstraining tempo met een doel van 80-90% FTP", () => {
    const result = eventWorkoutDefaults(
      event({ type: "zwift", distance_km: 30, zwift_event_type: "GROUP_WORKOUT" }),
    );
    expect(result.intensity).toBe("tempo");
    expect(result.target).toBe("80-90%");
    // De afstand van een workout zegt niets over de duur: standaard van het type.
    expect(result.durationMinutes).toBe(60);
  });

  it("neemt duur en zwaarte over uit de workout van de groepstraining", () => {
    const warmup = event({
      title: "ZWB ZRL Aqua Warm up sessie",
      type: "zwift",
      start_at: "2026-12-01T19:35:00+01:00",
      end_at: "2026-12-01T20:35:00+01:00",
      zwift_event_type: "GROUP_WORKOUT",
      zwift_workout: { name: "Twenty Torch", seconds: 1200, pct: 79, url: "https://cdn.zwift.com/x.xml" },
    });
    // De workout gaat voor op de eindtijd, en de ondergrens van 20 minuten geldt niet.
    expect(eventWorkoutDefaults(warmup)).toEqual({
      durationMinutes: 20,
      durationSource: "vast",
      intensity: "tempo",
      target: "74-84%",
    });
    expect(eventWorkoutDefaults({ ...warmup, zwift_workout: { seconds: 900, pct: 65 } }).durationMinutes).toBe(15);
    // 20 minuten op IF 0,79: 21 TSS.
    expect(estimateTrainingLoad(eventWorkoutBlocks(warmup))).toBeCloseTo(20.8, 0);
  });

  it("zet de stappen van de workout als blokken in het schema", () => {
    const warmup = event({
      title: "ZWB ZRL Aqua Warm up sessie",
      type: "zwift",
      start_at: "2026-12-01T19:35:00+01:00",
      zwift_event_type: "GROUP_WORKOUT",
      zwift_workout: {
        name: "INEOS Pre-Race Warm-up",
        seconds: 1200,
        pct: 67,
        url: "https://cdn.zwift.com/x.xml",
        blocks: [
          { minutes: 5, low: 35, high: 55, kind: "warmup" },
          { minutes: 2, low: 85, high: 85, kind: "steady" },
          { minutes: 1, low: 55, high: 55, kind: "steady", burstSeconds: 6 },
          { minutes: 2, low: 35, high: 55, kind: "cooldown" },
        ],
      },
    });
    const blocks = eventWorkoutBlocks(warmup, { clubShortName: "Club" });
    expect(blocks.map(({ label, durationMinutes, target, intensity, burstSeconds }) => ({
      label,
      durationMinutes,
      target,
      intensity,
      burstSeconds,
    }))).toEqual([
      { label: "Inrijden", durationMinutes: 5, target: "35-55%", intensity: "recovery", burstSeconds: undefined },
      { label: "Tempo", durationMinutes: 2, target: "85%", intensity: "tempo", burstSeconds: undefined },
      { label: "Sprint", durationMinutes: 1, target: "55%", intensity: "recovery", burstSeconds: 6 },
      { label: "Uitrijden", durationMinutes: 2, target: "35-55%", intensity: "recovery", burstSeconds: undefined },
    ]);
    // De notitie staat alleen bij het eerste blok.
    expect(blocks.slice(1).every((block) => block.notes === "")).toBe(true);
    expect(blocks[0].notes).not.toBe("");
    // De duur is de som van de blokken.
    expect(eventWorkoutDefaults(warmup).durationMinutes).toBe(10);
  });

  it("valt terug op één blok bij een onbruikbaar blok", () => {
    const warmup = event({
      type: "zwift",
      zwift_event_type: "GROUP_WORKOUT",
      zwift_workout: { seconds: 600, pct: 70, blocks: [{ minutes: 0, low: 50, high: 60, kind: "steady" }] },
    });
    expect(eventWorkoutBlocks(warmup)).toHaveLength(1);
    expect(eventWorkoutDefaults(warmup).durationMinutes).toBe(10);
  });

  it("valt terug op de schatting zonder bruikbare workout", () => {
    const base = { type: "zwift", zwift_event_type: "GROUP_WORKOUT" };
    expect(eventWorkoutDefaults(event({ ...base, zwift_workout: null })).target).toBe("80-90%");
    expect(eventWorkoutDefaults(event({ ...base, zwift_workout: { seconds: 0, pct: 80 } })).target).toBe("80-90%");
    // Alleen bij een groepstraining: een race met een workout erbij blijft een race.
    expect(
      eventWorkoutDefaults(event({ type: "zwift", zwift_event_type: "RACE", zwift_workout: { seconds: 1200, pct: 79 } }))
        .intensity,
    ).toBe("race");
  });

  it("ziet een groepstraining in de ZRL-categorie niet als race", () => {
    const warmup = event({ type: "zrl", zwift_event_type: "GROUP_WORKOUT" });
    expect(zwiftRaceKind(warmup)).toBeNull();
    expect(zwiftGroupKind(warmup)).toBe("workout");
    expect(zwiftRaceKind(event({ type: "zrl", zwift_event_type: "RACE" }))).toBe("race");
  });

  it("laat een Zwift-event zonder bekend type een race", () => {
    const result = eventWorkoutDefaults(event({ type: "zwift" }));
    expect(result.intensity).toBe("race");
    expect(result.target).toBe("");
  });
});

/**
 * IJkpunten uit het natuurkundige model in @/lib/ride-estimate, gedraaid over de
 * GPX van echte ZWB-events. Het simpele model mag daar niet ver vanaf lopen —
 * het bestaat juist omdat lang niet elk event een GPX heeft.
 */
describe("estimateEventMinutes", () => {
  const ijkpunten: Array<[naam: string, km: number, hm: number, echt: number]> = [
    ["11 steden fietstocht", 235, 388, 432],
    ["Testrondje Marsberg", 40, 711, 100],
    ["3Ballons", 181, 4104, 501],
    ["GF Schleck", 164, 2335, 368],
    ["Velomedian Claudy Criquélion", 167, 3305, 420],
    ["Sallands Mooiste", 142, 2, 259],
    ["Marmotte Gran Fondo Alpes", 176, 5067, 570],
  ];

  it.each(ijkpunten)("blijft bij %s binnen 10%% van het GPX-model", (_naam, km, hm, echt) => {
    const geschat = estimateEventMinutes(km, hm) as number;
    expect(Math.abs(geschat - echt) / echt).toBeLessThan(0.1);
  });

  it("geeft null zonder bruikbare afstand", () => {
    expect(estimateEventMinutes(null, 1000)).toBeNull();
    expect(estimateEventMinutes(0, 1000)).toBeNull();
    expect(estimateEventMinutes("onzin", 1000)).toBeNull();
  });

  it("werkt zonder hoogtemeters", () => {
    expect(estimateEventMinutes(102, null)).toBe(180);
  });

  it("zou de Velomedian nooit meer als korte sessie zien", () => {
    // De AI plande hier ooit 150 minuten voor; dat was de aanleiding.
    expect(estimateEventMinutes(166.88, 3305)).toBeGreaterThan(360);
  });
});

/**
 * Minimale supabase-stub die alleen onthoudt met welke limiet er is gevraagd.
 * Elke keten levert dezelfde builder op, die awaitbaar is.
 */
function fakeAdmin(gezien: { limit: number | null }) {
  const builder: Record<string, unknown> = {};
  const chain = () => builder;
  Object.assign(builder, {
    select: chain,
    eq: chain,
    gte: chain,
    lte: chain,
    is: chain,
    in: chain,
    or: chain,
    not: chain,
    order: chain,
    limit: (value: number) => {
      gezien.limit = value;
      return builder;
    },
    then: (resolve: (value: { data: unknown[] }) => unknown) => resolve({ data: [] }),
  });
  return { from: () => builder } as never;
}

describe("loadScheduleEvents", () => {
  it("vraagt standaard 50 events op", async () => {
    const gezien = { limit: null as number | null };
    await loadScheduleEvents(fakeAdmin(gezien), "p1", "2026-03-01", "2026-06-01");
    expect(gezien.limit).toBe(50);
  });

  it("neemt een ruimere limiet over, voor een venster van twaalf maanden", async () => {
    const gezien = { limit: null as number | null };
    await loadScheduleEvents(fakeAdmin(gezien), "p1", "2026-03-01", "2027-03-01", 400);
    expect(gezien.limit).toBe(400);
  });
});

describe("eventWorkoutTextUpdate", () => {
  const OLD = "ZRL 2026/27 · R2 · W1 · B1 — Race of Truth";
  const NEW = "ZRL 2026/27 · R2 · W1 · B1 — Team Time Trial";

  it("neemt een nieuwe eventtitel over (ronde 2, 2026/27)", () => {
    expect(eventWorkoutTextUpdate({ title: OLD, description: eventWorkoutDescription(OLD) }, NEW)).toEqual({
      title: NEW,
      description: "Clubevent: ZRL 2026/27 · R2 · W1 · B1 — Team Time Trial.",
    });
  });

  it("laat een kloppend of zelf aangepast blok staan", () => {
    expect(eventWorkoutTextUpdate({ title: NEW, description: eventWorkoutDescription(NEW) }, NEW)).toBeNull();
    expect(eventWorkoutTextUpdate({ title: "Mijn ZRL-race", description: eventWorkoutDescription(OLD) }, NEW)).toBeNull();
    expect(eventWorkoutTextUpdate({ title: OLD, description: "Rustig beginnen, kop op de klim." }, NEW)).toBeNull();
  });
});
