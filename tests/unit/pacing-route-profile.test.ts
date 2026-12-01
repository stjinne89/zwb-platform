import { describe, expect, it } from "vitest";
import {
  detectProfileAccents,
  expandAccents,
  expandLaps,
  pacingRouteFromGpx,
  pacingRouteFromZwift,
  repeatLaps,
  segmentEndKms,
  segmentsFromProfile,
  PACING_SEGMENT_M,
} from "@/lib/pacing/route-profile";
import type { RouteProfile } from "@/lib/events/zwift-route-streams";
import type { RouteAccent } from "@/lib/events/zwift-route";
import type { Climb } from "@/lib/gpx-climbs";
import type { SampledRoute } from "@/lib/route-sample";

/** Ronde van 2 km: eerste km vlak op 100 m, tweede km stijgt naar 150 m. */
function lapProfile(): RouteProfile {
  const distanceM: number[] = [];
  const altitudeM: number[] = [];
  for (let d = 0; d <= 2000; d += 25) {
    distanceM.push(d);
    altitudeM.push(d <= 1000 ? 100 : 100 + ((d - 1000) / 1000) * 50);
  }
  return { distanceM, altitudeM };
}

describe("expandLaps", () => {
  it("telt lead-in plus het juiste aantal ronden op tot de totale afstand", () => {
    const expanded = expandLaps(lapProfile(), {
      leadInKm: 0.5,
      leadInElevationM: 10,
      laps: 3,
    });
    expect(expanded.distanceM.at(-1)).toBeCloseTo(500 + 3 * 2000, 0);
  });

  it("werkt zonder lead-in", () => {
    const expanded = expandLaps(lapProfile(), {
      leadInKm: 0,
      leadInElevationM: 0,
      laps: 2,
    });
    expect(expanded.distanceM[0]).toBe(0);
    expect(expanded.distanceM.at(-1)).toBeCloseTo(4000, 0);
  });

  it("laat de hoogte per ronde aansluiten in plaats van terugspringen", () => {
    const expanded = expandLaps(lapProfile(), {
      leadInKm: 0,
      leadInElevationM: 0,
      laps: 2,
    });
    // Tussen twee opeenvolgende punten mag nooit een sprong van tientallen
    // meters zitten; die zou als een muur in het tempo-model verschijnen.
    for (let i = 1; i < expanded.altitudeM.length; i++) {
      expect(Math.abs(expanded.altitudeM[i] - expanded.altitudeM[i - 1])).toBeLessThan(5);
    }
  });

  it("herhaalt het klimwerk per ronde", () => {
    const one = expandLaps(lapProfile(), { leadInKm: 0, leadInElevationM: 0, laps: 1 });
    const three = expandLaps(lapProfile(), { leadInKm: 0, leadInElevationM: 0, laps: 3 });
    const gain = (profile: RouteProfile) => {
      let total = 0;
      for (let i = 1; i < profile.altitudeM.length; i++) {
        const delta = profile.altitudeM[i] - profile.altitudeM[i - 1];
        if (delta > 0) total += delta;
      }
      return total;
    };
    expect(gain(three)).toBeCloseTo(3 * gain(one), 0);
  });
});

describe("segmentsFromProfile", () => {
  it("hakt de route in segmenten van de vaste resolutie", () => {
    const segments = segmentsFromProfile(lapProfile(), []);
    expect(segments).toHaveLength(2000 / PACING_SEGMENT_M);
    expect(segments[0].distanceM).toBe(PACING_SEGMENT_M);
  });

  it("berekent de gradiënt goed op vlak en op de klim", () => {
    const segments = segmentsFromProfile(lapProfile(), []);
    expect(segments[0].gradient).toBeCloseTo(0, 5);
    // Tweede kilometer: 50 m over 1000 m = 5 %.
    expect(segments.at(-1)!.gradient).toBeCloseTo(0.05, 3);
  });

  it("koppelt segmenten aan het accent waar ze in vallen", () => {
    const segments = segmentsFromProfile(lapProfile(), [
      {
        id: "klim",
        name: "Klim",
        kind: "climb",
        startKm: 1,
        endKm: 2,
        avgGradient: 0.05,
        lap: null,
      },
    ]);
    expect(segments[0].accentIndex).toBeNull();
    expect(segments.at(-1)!.accentIndex).toBe(0);
  });
});

describe("expandAccents", () => {
  const routeAccents: RouteAccent[] = [
    {
      slug: "de-klim",
      name: "De Klim",
      kind: "climb",
      startKm: 1,
      endKm: 2,
      avgInclinePct: 5,
    },
  ];

  it("verschuift de accenten per ronde en houdt ze op volgorde", () => {
    const profile = expandLaps(lapProfile(), {
      leadInKm: 0.5,
      leadInElevationM: 10,
      laps: 3,
    });
    const accents = expandAccents(routeAccents, profile, {
      leadInKm: 0.5,
      lapKm: 2,
      laps: 3,
    });
    expect(accents).toHaveLength(3);
    expect(accents[0].startKm).toBeCloseTo(1.5, 3);
    expect(accents[1].startKm).toBeCloseTo(3.5, 3);
    expect(accents[2].startKm).toBeCloseTo(5.5, 3);
    expect(accents.map((accent) => accent.id)).toEqual([
      "de-klim-1",
      "de-klim-2",
      "de-klim-3",
    ]);
  });

  it("laat het rondenummer weg bij één ronde", () => {
    const profile = expandLaps(lapProfile(), {
      leadInKm: 0,
      leadInElevationM: 0,
      laps: 1,
    });
    const accents = expandAccents(routeAccents, profile, {
      leadInKm: 0,
      lapKm: 2,
      laps: 1,
    });
    expect(accents[0].id).toBe("de-klim");
    expect(accents[0].lap).toBeNull();
  });

  it("rekent de gradiënt uit het profiel, niet uit zwift-data", () => {
    const profile = expandLaps(lapProfile(), {
      leadInKm: 0,
      leadInElevationM: 0,
      laps: 1,
    });
    const accents = expandAccents(routeAccents, profile, {
      leadInKm: 0,
      lapKm: 2,
      laps: 1,
    });
    expect(accents[0].avgGradient).toBeCloseTo(0.05, 3);
  });
});

describe("pacingRouteFromZwift", () => {
  it("levert een route met de juiste totalen en accenten per ronde", () => {
    const route = pacingRouteFromZwift({
      profile: lapProfile(),
      accents: [
        {
          slug: "de-klim",
          name: "De Klim",
          kind: "climb",
          startKm: 1,
          endKm: 2,
          avgInclinePct: 5,
        },
      ],
      leadInKm: 0.5,
      leadInElevationM: 10,
      lapKm: 2,
      laps: 2,
    });

    expect(route.source).toBe("zwift");
    expect(route.totalKm).toBeCloseTo(4.5, 2);
    expect(route.accents).toHaveLength(2);
    expect(route.leadInApproximated).toBe(true);
    expect(route.leadInKm).toBeCloseTo(0.5, 6);
    expect(segmentEndKms(route.segments).at(-1)).toBeCloseTo(4.5, 1);
  });

  it("maakt van een steile benaderde lead-in geen klim", () => {
    // Roule Ma Poule: 3,1 km lead-in met 108 m. De rechte helling is een
    // benadering, geen klim waar een plan iets op kan leggen.
    const route = pacingRouteFromZwift({
      profile: lapProfile(),
      accents: [],
      leadInKm: 3.1,
      leadInElevationM: 108,
      lapKm: 2,
      laps: 1,
    });
    expect(route.leadInKm).toBeCloseTo(3.1, 6);
    expect(route.accents.every((accent) => accent.startKm >= 3.1 - 1e-9)).toBe(true);
    // De klim in de ronde zelf wordt nog wel gevonden.
    expect(route.accents.some((accent) => accent.kind === "climb")).toBe(true);
  });

  it("geeft zonder lead-in een lead-in van 0 km", () => {
    const route = pacingRouteFromZwift({
      profile: lapProfile(),
      accents: [],
      leadInKm: 0,
      leadInElevationM: 0,
      lapKm: 2,
      laps: 1,
    });
    expect(route.leadInKm).toBe(0);
  });
});

describe("pacingRouteFromGpx", () => {
  it("neemt de segmenten van sampleRoute over en maakt klimmen tot accenten", () => {
    const sampled: SampledRoute = {
      samples: [],
      segments: [
        { distanceM: 100, gradient: 0, climbIndex: null },
        { distanceM: 100, gradient: 0.06, climbIndex: 0 },
      ],
      climbs: [],
      totalKm: 0.2,
      hasElevation: true,
    };
    const climbs = [
      {
        startKm: 0.1,
        endKm: 0.2,
        avgGradient: 6,
        name: "Naamloze klim",
        colSlug: null,
      } as Climb,
    ];

    const route = pacingRouteFromGpx(sampled, climbs);
    expect(route.source).toBe("gpx");
    // gpx-climbs rekent in procenten, het pacingmodel in rise/run. De Marmotte
    // kreeg 478,9 % op de Glandon mee naar de AI.
    expect(route.accents[0].avgGradient).toBeCloseTo(0.06, 6);
    expect(route.segments[1].accentIndex).toBe(0);
    expect(route.accents[0].name).toBe("Naamloze klim");
    expect(route.accents[0].lap).toBeNull();
    expect(route.leadInApproximated).toBe(false);
  });

  it("verzint een naam voor een klim zonder col-match", () => {
    const sampled: SampledRoute = {
      samples: [],
      segments: [{ distanceM: 100, gradient: 0.05, climbIndex: 0 }],
      climbs: [],
      totalKm: 0.1,
      hasElevation: true,
    };
    const route = pacingRouteFromGpx(sampled, [
      { startKm: 0, endKm: 0.1, avgGradient: 5, name: null, colSlug: null } as Climb,
    ]);
    expect(route.accents[0].name).toBe("Klim 1");
    expect(route.accents[0].id).toBe("klim-1");
  });
});

describe("detectProfileAccents", () => {
  /** Rollend profiel: drie heuveltjes van 40 m over 20 km, verder vlak. */
  function rolling(): RouteProfile {
    const distanceM: number[] = [];
    const altitudeM: number[] = [];
    for (let d = 0; d <= 20_000; d += 25) {
      const hill =
        (d > 4000 && d < 5000) || (d > 10_000 && d < 11_000) || (d > 16_000 && d < 17_000);
      const previous = altitudeM.at(-1) ?? 100;
      distanceM.push(d);
      altitudeM.push(hill ? previous + 1 : Math.max(100, previous - 0.5));
    }
    return { distanceM, altitudeM };
  }

  it("vindt klimmen die zwift-data niet bij naam kent", () => {
    const found = detectProfileAccents(rolling(), []);
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(found.every((accent) => accent.kind === "climb")).toBe(true);
    expect(found.every((accent) => accent.endKm > accent.startKm)).toBe(true);
  });

  it("laat een klim met een naam met rust", () => {
    const named = [
      {
        id: "de-heuvel",
        name: "De Heuvel",
        kind: "climb" as const,
        startKm: 4,
        endKm: 5,
        avgGradient: 0.04,
        lap: null,
      },
    ];
    const found = detectProfileAccents(rolling(), named);
    expect(found.some((accent) => accent.startKm < 5 && accent.endKm > 4)).toBe(false);
  });

  it("negeert bulten die te klein of te flauw zijn", () => {
    const flat: RouteProfile = {
      distanceM: Array.from({ length: 400 }, (_, i) => i * 25),
      // Tien kilometer met 5 m verval: nergens een klim.
      altitudeM: Array.from({ length: 400 }, (_, i) => 100 + Math.sin(i / 40) * 2.5),
    };
    expect(detectProfileAccents(flat, [])).toHaveLength(0);
  });

  it("zoekt niet in het stuk voor `fromM`", () => {
    const found = detectProfileAccents(rolling(), [], 4500);
    expect(found.every((accent) => accent.startKm >= 4.5)).toBe(true);
    expect(found.length).toBeGreaterThanOrEqual(2);
  });

  it("geeft niets terug voor een te kort profiel", () => {
    expect(detectProfileAccents({ distanceM: [0, 25], altitudeM: [10, 12] }, [])).toEqual([]);
  });
});

describe("repeatLaps", () => {
  const lap = pacingRouteFromZwift({
    profile: lapProfile(),
    accents: [],
    leadInKm: 0,
    leadInElevationM: 0,
    lapKm: 2,
    laps: 1,
  });

  it("laat één ronde ongemoeid", () => {
    expect(repeatLaps(lap, 1)).toBe(lap);
  });

  it("herhaalt segmenten en klimmen per ronde", () => {
    expect(lap.accents.length).toBeGreaterThan(0);
    const three = repeatLaps({ ...lap, source: "gpx" }, 3);
    expect(three.totalKm).toBeCloseTo(6);
    expect(three.segments).toHaveLength(lap.segments.length * 3);
    expect(three.accents).toHaveLength(lap.accents.length * 3);
    const last = three.accents.at(-1)!;
    expect(last.lap).toBe(3);
    expect(last.startKm).toBeCloseTo(lap.accents.at(-1)!.startKm + 4);
    // De segmenten van ronde 3 wijzen naar de klimmen van ronde 3.
    const lastClimbSegment = three.segments.findLast((segment) => segment.accentIndex != null)!;
    expect(three.accents[lastClimbSegment.accentIndex!].lap).toBe(3);
  });
});
