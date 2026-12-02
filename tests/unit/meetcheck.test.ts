import { describe, expect, it } from "vitest";
import {
  deviceFinding,
  matchStored,
  meetcheckFindings,
  metersFinding,
  mondayOf,
  profileWeightFinding,
  raceFinding,
  shiftDay,
  weightFinding,
  type FtpPoint,
  type MeetcheckRace,
  type MeetcheckRide,
} from "@/lib/meetcheck/rules";
import { cleanMeetcheckNote, meetcheckLine, meetcheckNoticeBody } from "@/lib/meetcheck/text";
import { cleanNoticeBody } from "@/lib/integrations/notices";
import {
  opponentCheck,
  opponentComplaintText,
  opponentLines,
  opponentTriggered,
  type OpponentRace,
} from "@/lib/meetcheck/opponent";

// Dezelfde gevallen als de lokale test van docs/meetcheck-fase0-v2.sql.
const TODAY = "2026-12-02";

let nextId = 1;
function ride(day: string, patch: Partial<MeetcheckRide> = {}): MeetcheckRide {
  return {
    id: String(nextId++),
    start: `${day}T18:00:00.000Z`,
    day,
    seconds: 3600,
    indoor: true,
    watts: 200,
    np: 210,
    heartRate: 140,
    device: "Zwift",
    ...patch,
  };
}

/** Drie duurritten per week, `weeks` weken terug tot de week van TODAY. */
function weeksOfRides(weeks: number, perWeek: (week: number) => Partial<MeetcheckRide>): MeetcheckRide[] {
  const thisMonday = mondayOf(TODAY);
  const out: MeetcheckRide[] = [];
  for (let w = 0; w < weeks; w += 1) {
    const monday = shiftDay(thisMonday, -7 * (weeks - 1 - w));
    for (const k of [0, 2, 4]) {
      const day = shiftDay(monday, k);
      if (day > TODAY) continue;
      out.push(ride(day, perWeek(w)));
    }
  }
  return out;
}

const FTP: FtpPoint[] = [{ from: "1900-01-01", watts: 300 }];

function race(daysAgo: number, patch: Partial<MeetcheckRace> = {}): MeetcheckRace {
  const day = shiftDay(TODAY, -daysAgo);
  return { eventType: "RACE", at: `${day}T18:30:00.000Z`, day, weightKg: 75, cp20Watts: 300, ...patch };
}

describe("meetcheck: twee meters", () => {
  it("geeft een signaal als Zwift in minstens 3 ritten 4 % of meer hoger meet", () => {
    const rides = [1, 2, 3, 4].flatMap((i) => {
      const day = shiftDay(TODAY, -7 * i);
      return [
        ride(day, { watts: 212, device: "Zwift" }),
        ride(day, { watts: 200, device: "Garmin Edge 840", seconds: 3550, start: `${day}T18:00:30.000Z`, indoor: false }),
      ];
    });
    const finding = metersFinding(rides, TODAY);
    expect(finding).toMatchObject({ kind: "twee-meters", value: 6, detail: { ritten: 4, apparaat: "Garmin Edge 840" } });
    expect(finding?.since).toBe(shiftDay(TODAY, -28));
  });

  it("negeert een Garmin die het signaal van de trainer opving", () => {
    const rides = [1, 2, 3].flatMap((i) => {
      const day = shiftDay(TODAY, -5 * i);
      return [ride(day, { watts: 190 }), ride(day, { watts: 190, device: "Garmin Edge 540", start: `${day}T18:00:10.000Z` })];
    });
    expect(metersFinding(rides, TODAY)).toBeNull();
  });

  it("telt alleen ritten van de laatste 90 dagen", () => {
    const rides = [100, 107, 114].flatMap((ago) => {
      const day = shiftDay(TODAY, -ago);
      return [ride(day, { watts: 212 }), ride(day, { watts: 200, device: "Garmin" })];
    });
    expect(metersFinding(rides, TODAY)).toBeNull();
  });
});

describe("meetcheck: watt per hartslag na een nieuw apparaat", () => {
  it("geeft een signaal bij een sprong binnen na een wissel van trainer", () => {
    const rides = weeksOfRides(10, (w) =>
      w >= 8 ? { watts: 238, np: 245, device: "Tacx Neo 2T" } : { watts: 210, np: 220, device: "Wahoo KICKR" },
    );
    const finding = deviceFinding(rides, FTP, TODAY);
    expect(finding).toMatchObject({ kind: "apparaat", detail: { binnen: true, apparaat: "Tacx Neo 2T" } });
    expect(finding?.since).toBe(shiftDay(mondayOf(TODAY), -7));
    expect(finding?.value).toBeGreaterThanOrEqual(8);
  });

  it("geeft geen signaal bij de overstap van buiten naar binnen", () => {
    const rides = weeksOfRides(10, (w) =>
      w >= 7
        ? { indoor: true, watts: 215, np: 222, device: "Zwift" }
        : { indoor: false, watts: 180, np: 210, device: "Garmin Edge 1040" },
    );
    expect(deviceFinding(rides, FTP, TODAY)).toBeNull();
  });

  it("telt geen ritten zonder bekende FTP", () => {
    const rides = weeksOfRides(10, (w) => (w >= 8 ? { watts: 238, device: "Tacx Neo 2T" } : { watts: 210, device: "Wahoo KICKR" }));
    expect(deviceFinding(rides, [], TODAY)).toBeNull();
  });

  it("geeft geen signaal bij één hoge week, of een sprong zonder nieuw apparaat", () => {
    const oneWeek = weeksOfRides(10, (w) => ({ watts: w === 6 ? 205 : 180, np: 190 }));
    expect(deviceFinding(oneWeek, FTP, TODAY)).toBeNull();
    const sameDevice = weeksOfRides(10, (w) => ({ watts: w >= 8 ? 238 : 210 }));
    expect(deviceFinding(sameDevice, FTP, TODAY)).toBeNull();
  });

  it("telt geen ritten boven IF 0,85", () => {
    const rides = weeksOfRides(10, (w) =>
      w >= 8 ? { watts: 238, np: 290, device: "Tacx Neo 2T" } : { watts: 210, np: 290, device: "Wahoo KICKR" },
    );
    expect(deviceFinding(rides, FTP, TODAY)).toBeNull();
  });
});

describe("meetcheck: racevermogen", () => {
  // Zeven wekelijkse races: 1 RACE, 2 TTT, 3 RACE, 4 TTT, 5 RACE, 6 RACE, 7 RACE.
  const schedule = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ n, ago: (7 - n) * 7 + 1, type: n === 2 || n === 4 ? "TEAM_TIME_TRIAL" : "RACE" }));
  const races = (watts: (n: number) => number, kg: (n: number) => number = () => 75) =>
    schedule.map((s) => race(s.ago, { eventType: s.type, cp20Watts: watts(s.n), weightKg: kg(s.n) }));

  it("geeft een signaal bij twee races op rij 8 % boven het eigen beste", () => {
    const finding = raceFinding(races((n) => (n >= 5 ? 330 : 300)), TODAY);
    expect(finding).toMatchObject({ kind: "racevermogen", value: 10, detail: { races: 3, soort: "RACE" } });
    expect(finding?.since).toBe(schedule[4] && race(schedule[4].ago).day);
  });

  it("vergelijkt een ploegentijdrit alleen met ploegentijdritten", () => {
    expect(raceFinding(races((n) => (n === 2 || n === 4 ? 330 : 300)), TODAY)).toBeNull();
  });

  it("geeft geen signaal bij één hoge race, ook niet in de laatste", () => {
    expect(raceFinding(races((n) => (n === 5 ? 330 : 300)), TODAY)).toBeNull();
    expect(raceFinding(races((n) => (n === 7 ? 330 : 300)), TODAY)).toBeNull();
  });

  it("slaat uitslagen zonder vermogen over", () => {
    const list = races((n) => (n >= 5 ? 330 : 300)).map((r, i) => (i === 0 ? { ...r, cp20Watts: null } : r));
    // Vóór race 5 is er dan maar één eerdere RACE met vermogen: te weinig.
    expect(raceFinding(list, TODAY)).toBeNull();
  });
});

describe("meetcheck: gewicht", () => {
  it("geeft een signaal als het Zwift-gewicht in twee races op rij 3 % lager ligt", () => {
    const list = [35, 28, 21, 14, 7].map((ago, i) => race(ago, { weightKg: i >= 3 ? 72 : 75 }));
    expect(weightFinding(list, TODAY)).toMatchObject({ kind: "gewicht", value: 4, since: shiftDay(TODAY, -14) });
  });

  it("geeft geen signaal bij één lagere race", () => {
    const list = [35, 28, 21, 14, 7].map((ago, i) => race(ago, { weightKg: i === 3 ? 71 : 75 }));
    expect(weightFinding(list, TODAY)).toBeNull();
  });

  it("vergelijkt het Zwift-gewicht van de laatste twee races met het profiel", () => {
    const list = [21, 14, 7].map((ago) => race(ago, { weightKg: 70 }));
    expect(profileWeightFinding(list, 75, TODAY)).toMatchObject({ kind: "profielgewicht", value: -5, since: shiftDay(TODAY, -21) });
    const onlyLast = [21, 14, 7].map((ago, i) => race(ago, { weightKg: i === 2 ? 70 : 75 }));
    expect(profileWeightFinding(onlyLast, 75, TODAY)).toBeNull();
    expect(profileWeightFinding(list, null, TODAY)).toBeNull();
  });

  it("geeft geen signaal als Zwift zwaarder is dan het profiel", () => {
    const heavier = [21, 14, 7].map((ago) => race(ago, { weightKg: 81 }));
    expect(profileWeightFinding(heavier, 75, TODAY)).toBeNull();
  });
});

describe("meetcheck: alles samen", () => {
  it("geeft niets voor een lid zonder opvallende metingen", () => {
    const rides = weeksOfRides(10, () => ({}));
    const races = [35, 28, 21, 14, 7].map((ago) => race(ago));
    expect(meetcheckFindings({ rides, ftp: FTP, races, profileKg: 75, today: TODAY })).toEqual([]);
  });
});

describe("meetcheck: bijwerken of nieuw", () => {
  const now = new Date(`${TODAY}T08:00:00.000Z`);
  const finding = { kind: "apparaat" as const, since: "2026-11-23", value: 9, detail: {} };
  const stored = (patch: Partial<{ id: string; since: string; lastFoundAt: string; closedAt: string | null }>) => ({
    id: "a",
    kind: "apparaat" as const,
    since: "2026-11-16",
    lastFoundAt: "2026-12-01T08:00:00.000Z",
    closedAt: null,
    ...patch,
  });

  it("werkt een bewaard signaal van dezelfde soort bij", () => {
    expect(matchStored(finding, [stored({})], now)).toEqual({ action: "update", id: "a" });
  });

  it("houdt een afgesloten signaal dicht zolang het van vóór het afsluiten is", () => {
    expect(matchStored(finding, [stored({ closedAt: "2026-11-25T10:00:00.000Z" })], now)).toEqual({ action: "update", id: "a" });
  });

  it("maakt een nieuw signaal als het pas na het afsluiten begon, of als het oude verlopen is", () => {
    expect(matchStored(finding, [stored({ closedAt: "2026-11-20T10:00:00.000Z" })], now)).toEqual({ action: "insert" });
    expect(matchStored(finding, [stored({ lastFoundAt: "2026-09-01T08:00:00.000Z" })], now)).toEqual({ action: "insert" });
    expect(matchStored(finding, [], now)).toEqual({ action: "insert" });
  });
});

describe("meetcheck: teksten", () => {
  it("schrijft één zin per soort, voor het lid en voor de trainer", () => {
    const signal = { kind: "apparaat" as const, since: "2026-11-23", value: 9.4, detail: { binnen: true, apparaat: "Tacx Neo 2T" } };
    expect(meetcheckLine(signal, true)).toBe(
      "Sinds 23 november trap je binnen 9,4 % meer watt bij dezelfde hartslag, met Tacx Neo 2T.",
    );
    expect(meetcheckLine(signal, false)).toMatch(/^Sinds 23 november trapt de renner binnen/);
    expect(meetcheckLine({ kind: "profielgewicht", since: "2026-11-10", value: -5, detail: {} }, true)).toBe(
      "Je Zwift-gewicht ligt sinds 10 november 5 kg onder het gewicht op je profiel.",
    );
  });

  it("past in een pop-up", () => {
    for (const kind of ["twee-meters", "apparaat", "racevermogen", "gewicht", "profielgewicht"] as const) {
      const body = meetcheckNoticeBody({ kind, since: "2026-11-23", value: 12.5, detail: { apparaat: "x".repeat(60), ritten: 4, races: 3 } });
      expect(cleanNoticeBody(body), kind).toBe(body);
    }
  });

  it("schoont een toelichting op en weigert leeg of te lang", () => {
    expect(cleanMeetcheckNote("  nieuwe   trainer\n gekalibreerd ")).toBe("nieuwe trainer gekalibreerd");
    expect(cleanMeetcheckNote("   ")).toBeNull();
    expect(cleanMeetcheckNote("x".repeat(281))).toBeNull();
  });
});

describe("meetcheck: tegenstander (fase 3)", () => {
  const opp = (daysAgo: number, patch: Partial<OpponentRace> = {}): OpponentRace => ({
    ...race(daysAgo),
    zwiftEventId: `e${daysAgo}`,
    eventName: `ZRL ${daysAgo}`,
    powerType: "POWER_METER",
    ...patch,
  });
  // Zes wekelijkse races.
  const weeks = [36, 29, 22, 15, 8, 1];

  it("geeft niets bij racevermogen in twee races op rij zonder gewicht", () => {
    const list = weeks.map((ago, i) => opp(ago, { cp20Watts: i >= 4 ? 330 : 300 }));
    expect(raceFinding(list, TODAY)).not.toBeNull();
    expect(opponentCheck(list, TODAY)).toEqual({ status: "none" });
  });

  it("geeft feiten bij racevermogen in drie races op rij", () => {
    const list = weeks.map((ago, i) => opp(ago, { cp20Watts: i >= 3 ? 330 : 300 }));
    const check = opponentCheck(list, TODAY);
    expect(check.status).toBe("signal");
    if (check.status !== "signal") return;
    expect(check.race?.detail.races).toBe(3);
    expect(check.raceBest).toBe(4);
    expect(check.weight).toBeNull();
    expect(check.races.filter((r) => r.marked)).toHaveLength(3);
    // Gewicht alleen als er een gewichtssignaal is.
    expect(check.races.every((r) => r.weightPct === null)).toBe(true);
    expect(opponentLines(check)[0]).toContain("3 races op rij");
  });

  it("geeft feiten bij racevermogen en gewicht tegelijk, gewicht in procenten", () => {
    const list = weeks.map((ago, i) => opp(ago, { cp20Watts: i >= 4 ? 330 : 300, weightKg: i >= 4 ? 72 : 75 }));
    const check = opponentCheck(list, TODAY);
    expect(check.status).toBe("signal");
    if (check.status !== "signal") return;
    expect(check.race).not.toBeNull();
    expect(check.weight).toMatchObject({ kind: "gewicht", detail: { races: 2 } });
    expect(check.races.at(-1)?.weightPct).toBe(-4);
    const text = opponentComplaintText(check, { name: "A. Rider", zwiftId: 123 }, { title: "ZRL", day: TODAY, zwiftEventId: "e1" });
    expect(text).toContain("https://zwiftpower.com/profile.php?z=123");
    expect(text).toContain("https://zwiftpower.com/events.php?zid=e1");
    expect(text).toContain("weight -4.0%");
    expect(text).not.toMatch(/\d\s?kg\b/);
    expect(text).toContain("It is not an accusation");
  });

  it("geeft niets bij één lagere race en te weinig races", () => {
    expect(opponentCheck(weeks.map((ago, i) => opp(ago, { weightKg: i === 5 ? 70 : 75 })), TODAY).status).toBe("none");
    expect(opponentCheck([opp(8), opp(1)], TODAY).status).toBe("none");
  });

  it("de strenge regel", () => {
    const f = (kind: "racevermogen" | "gewicht", races: number) => ({ kind, since: TODAY, value: 9, detail: { races } });
    expect(opponentTriggered(f("racevermogen", 2), null)).toBe(false);
    expect(opponentTriggered(f("racevermogen", 3), null)).toBe(true);
    expect(opponentTriggered(null, f("gewicht", 3))).toBe(true);
    expect(opponentTriggered(f("racevermogen", 2), f("gewicht", 2))).toBe(true);
  });
});
