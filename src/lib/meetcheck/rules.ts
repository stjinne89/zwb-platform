// Meetcheck: welke metingen opvallen. Puur, geen database; de job in
// server.ts laadt de gegevens en bewaart wat hier uitkomt.
//
// De regels zijn die van docs/meetcheck-fase0-v2.sql, gemeten op productie op
// 2026-12-02 (uitkomst in PLAN.md): 3 van de 58 leden kregen een signaal. Drie
// verschillen met die query, uit het plan:
//   * Alleen een recente episode telt (RECENT_DAYS), anders blijft een oud
//     signaal zes maanden hangen zolang de ritten in het venster staan.
//   * Gewicht telt pas als ook de race erna lager ligt: één race is nooit
//     genoeg voor een signaal.
//   * Watt per hartslag zonder nieuw apparaat geeft geen signaal: bij 8 % ging
//     dat bij 3 van de 21 leden af, en zonder correctie voor fitheid is een
//     goed trainingsblok er niet van te onderscheiden.

export const MEETCHECK_KINDS = ["twee-meters", "apparaat", "racevermogen", "gewicht", "profielgewicht"] as const;
export type MeetcheckKind = (typeof MEETCHECK_KINDS)[number];

/** De soorten uit trainingsdata: die ziet ook de trainer (RLS in 0381). */
export const TRAINER_KINDS: readonly MeetcheckKind[] = ["twee-meters", "apparaat"];

export const RULES = {
  /** Ritten korter dan dit tellen niet. */
  minSeconds: 1200,
  /** Twee opnames van dezelfde rit: start binnen 2 minuten, rijtijd binnen 10 %. */
  sameStartSeconds: 120,
  maxDurationGap: 0.1,
  /** Twee meters oneens vanaf 4 %, in minstens 3 ritten. */
  metersPct: 4,
  metersRides: 3,
  /** Watt per hartslag alleen op duurritten (NP / FTP tot 0,85), met hartslag. */
  maxIntensity: 0.85,
  minHeartRate: 80,
  /** Twee weken op rij 8 % boven de zes weken ervoor, met minstens 4 ritten als basis. */
  efPct: 8,
  baseDays: 42,
  baseRides: 4,
  weekRides: 2,
  /** Racevermogen: 8 % boven het beste van dezelfde soort race in 90 dagen, na minstens 2 races. */
  racePct: 8,
  raceDays: 90,
  raceMinEarlier: 2,
  /** Gewicht: 3 % lager dan de mediaan van de hooguit 3 races ervoor in 6 weken. */
  weightPct: 3,
  weightRaces: 3,
  /** Zwift-gewicht 3 kg of meer onder het profiel, in de laatste twee races. */
  profileKg: 3,
  /** Hoe ver terug een signaal mag beginnen om nog mee te tellen. */
  recentDays: { "twee-meters": 90, apparaat: 42, racevermogen: 90, gewicht: 42, profielgewicht: 42 } satisfies Record<
    MeetcheckKind,
    number
  >,
} as const;

/** Een rit met vermogensmeter, zoals de job hem uit Strava haalt. */
export type MeetcheckRide = {
  id: string;
  /** Start, ISO. */
  start: string;
  /** De dag in Amsterdam, "YYYY-MM-DD". */
  day: string;
  seconds: number;
  indoor: boolean;
  watts: number;
  np: number | null;
  heartRate: number | null;
  /** Leeg wordt "?". */
  device: string;
};

export type FtpPoint = { from: string; watts: number };

/** Eén regel uit een ZRL-uitslag van Zwift (meetcheck_race_rows, 0381). */
export type MeetcheckRace = {
  /** "RACE", "TIME_TRIAL", "TEAM_TIME_TRIAL" of "?". */
  eventType: string;
  /** ISO. */
  at: string;
  /** De dag in Amsterdam. */
  day: string;
  weightKg: number | null;
  cp20Watts: number | null;
};

export type MeetcheckFinding = {
  kind: MeetcheckKind;
  /** De eerste dag van wat opvalt. */
  since: string;
  /** Procent, op één decimaal; bij profielgewicht kg (negatief: Zwift lichter). */
  value: number;
  detail: Record<string, string | number | boolean>;
};

const DAY_MS = 86_400_000;

export function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function mondayOf(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY_MS);
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return Number.isInteger(mid) ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[Math.floor(mid)];
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const isZwift = (device: string) => /^zwift/i.test(device);
const isRecent = (kind: MeetcheckKind, since: string, today: string) =>
  daysBetween(since, today) <= RULES.recentDays[kind];

function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}

// ── Twee meters ───────────────────────────────────────────────────────────────

/**
 * Een Zwift-opname naast een tweede opname van dezelfde rit met een eigen meter.
 * Signaal als Zwift in minstens 3 ritten 4 % of meer hoger meet. Bijna gelijk
 * (onder 0,5 %) betekent dat de tweede opname het signaal van de trainer opving;
 * die tellen als paar, maar halen de drempel nooit.
 */
export function metersFinding(rides: MeetcheckRide[], today: string): MeetcheckFinding | null {
  const zwift = rides.filter((ride) => isZwift(ride.device));
  const other = rides.filter((ride) => !isZwift(ride.device));
  const higher: Array<{ day: string; pct: number; device: string }> = [];
  for (const z of zwift) {
    for (const o of other) {
      if (Math.abs(Date.parse(z.start) - Date.parse(o.start)) > RULES.sameStartSeconds * 1000) continue;
      if (Math.abs(z.seconds - o.seconds) > RULES.maxDurationGap * Math.max(z.seconds, o.seconds)) continue;
      const pct = (100 * (z.watts - o.watts)) / o.watts;
      if (pct >= RULES.metersPct && isRecent("twee-meters", z.day, today)) {
        higher.push({ day: z.day, pct, device: o.device });
      }
    }
  }
  if (higher.length < RULES.metersRides) return null;
  return {
    kind: "twee-meters",
    since: higher.map((item) => item.day).sort()[0],
    value: round1(median(higher.map((item) => item.pct))),
    detail: { ritten: higher.length, apparaat: mostCommon(higher.map((item) => item.device)) },
  };
}

// ── Watt per hartslag na een nieuw apparaat ──────────────────────────────────

type EfRide = MeetcheckRide & { ef: number };

function ftpOn(history: FtpPoint[], day: string): number | null {
  let watts: number | null = null;
  for (const point of [...history].sort((a, b) => a.from.localeCompare(b.from))) {
    if (point.from <= day) watts = point.watts;
  }
  return watts;
}

/** Duurritten met hartslag, NP en een bekende FTP van die dag. */
export function enduranceRides(rides: MeetcheckRide[], ftp: FtpPoint[]): EfRide[] {
  return rides.flatMap((ride) => {
    if (ride.heartRate == null || ride.heartRate < RULES.minHeartRate || ride.np == null) return [];
    const watts = ftpOn(ftp, ride.day);
    if (!watts || ride.np / watts > RULES.maxIntensity) return [];
    return [{ ...ride, ef: ride.watts / ride.heartRate }];
  });
}

type EfWeek = { indoor: boolean; week: string; jumpPct: number; newDevices: string[] };

/**
 * Per omgeving (binnen of buiten) en per week met minstens 2 duurritten: de
 * mediaan van watt per hartslag tegenover de 6 weken ervoor in dezelfde
 * omgeving, en de apparaten die in die 6 weken niet voorkwamen.
 */
export function efWeeks(rides: EfRide[]): EfWeek[] {
  const out: EfWeek[] = [];
  for (const indoor of [true, false]) {
    const env = rides.filter((ride) => ride.indoor === indoor);
    const weeks = new Map<string, EfRide[]>();
    for (const ride of env) {
      const week = mondayOf(ride.day);
      weeks.set(week, [...(weeks.get(week) ?? []), ride]);
    }
    for (const [week, inWeek] of [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (inWeek.length < RULES.weekRides) continue;
      const from = shiftDay(week, -RULES.baseDays);
      const base = env.filter((ride) => ride.day >= from && ride.day < week);
      if (base.length < RULES.baseRides) continue;
      const baseEf = median(base.map((ride) => ride.ef));
      const known = new Set(base.map((ride) => ride.device));
      out.push({
        indoor,
        week,
        jumpPct: (100 * (median(inWeek.map((ride) => ride.ef)) - baseEf)) / baseEf,
        newDevices: [...new Set(inWeek.map((ride) => ride.device).filter((device) => !known.has(device)))],
      });
    }
  }
  return out;
}

/**
 * Twee opeenvolgende weken (hooguit 14 dagen uit elkaar) in dezelfde omgeving
 * minstens 8 % boven de basis, en in een van die twee weken een nieuw apparaat.
 * De wissel valt meestal in de eerste week: in de tweede staat het nieuwe
 * apparaat al in de basis.
 */
export function deviceFinding(rides: MeetcheckRide[], ftp: FtpPoint[], today: string): MeetcheckFinding | null {
  const weeks = efWeeks(enduranceRides(rides, ftp));
  const hits: Array<{ since: string; pct: number; indoor: boolean; device: string }> = [];
  for (const indoor of [true, false]) {
    const env = weeks.filter((week) => week.indoor === indoor);
    for (let i = 1; i < env.length; i += 1) {
      const prev = env[i - 1];
      const cur = env[i];
      if (daysBetween(prev.week, cur.week) > 14) continue;
      if (prev.jumpPct < RULES.efPct || cur.jumpPct < RULES.efPct) continue;
      const devices = [...prev.newDevices, ...cur.newDevices];
      if (devices.length === 0) continue;
      if (!isRecent("apparaat", prev.week, today)) continue;
      hits.push({ since: prev.week, pct: Math.min(prev.jumpPct, cur.jumpPct), indoor, device: devices[0] });
    }
  }
  if (hits.length === 0) return null;
  const first = hits.sort((a, b) => a.since.localeCompare(b.since))[0];
  return {
    kind: "apparaat",
    since: first.since,
    value: round1(first.pct),
    detail: { binnen: first.indoor, apparaat: first.device },
  };
}

// ── Zwift-uitslagen ──────────────────────────────────────────────────────────

const byTime = (a: MeetcheckRace, b: MeetcheckRace) => a.at.localeCompare(b.at);

/**
 * De beste 20 minuten per kilo in een race minstens 8 % boven het beste van
 * dezelfde soort race in de 90 dagen ervoor (na minstens 2 zulke races), en de
 * volgende race van die soort ook. Een ploegentijdrit vergelijkt alleen met
 * ploegentijdritten: het soort race verandert het 20-minutenvermogen.
 */
export function raceFinding(races: MeetcheckRace[], today: string): MeetcheckFinding | null {
  const powered = races
    .filter((race) => race.cp20Watts != null && race.weightKg != null && race.weightKg > 0)
    .map((race) => ({ ...race, wkg: (race.cp20Watts as number) / (race.weightKg as number) }))
    .sort(byTime);
  for (const type of [...new Set(powered.map((race) => race.eventType))].sort()) {
    const same = powered.filter((race) => race.eventType === type);
    for (let i = 0; i < same.length - 1; i += 1) {
      const race = same[i];
      const from = Date.parse(race.at) - RULES.raceDays * DAY_MS;
      const earlier = same.slice(0, i).filter((other) => Date.parse(other.at) >= from);
      if (earlier.length < RULES.raceMinEarlier) continue;
      const best = Math.max(...earlier.map((other) => other.wkg));
      const above = (wkg: number) => (100 * (wkg - best)) / best >= RULES.racePct;
      if (!above(race.wkg) || !above(same[i + 1].wkg)) continue;
      if (!isRecent("racevermogen", race.day, today)) continue;
      let streak = 2;
      while (i + streak < same.length && above(same[i + streak].wkg)) streak += 1;
      return {
        kind: "racevermogen",
        since: race.day,
        value: round1((100 * (Math.min(race.wkg, same[i + 1].wkg) - best)) / best),
        detail: { races: streak, soort: type },
      };
    }
  }
  return null;
}

/**
 * Het Zwift-gewicht minstens 3 % lager dan de mediaan van de hooguit 3 races in
 * de 6 weken ervoor, en in de race erna ook. Over alle soorten race heen.
 */
export function weightFinding(races: MeetcheckRace[], today: string): MeetcheckFinding | null {
  const weighed = races.filter((race) => race.weightKg != null && race.weightKg > 0).sort(byTime);
  for (let i = 1; i < weighed.length - 1; i += 1) {
    const race = weighed[i];
    const from = Date.parse(race.at) - RULES.baseDays * DAY_MS;
    const earlier = weighed
      .slice(0, i)
      .filter((other) => Date.parse(other.at) >= from)
      .slice(-RULES.weightRaces);
    if (earlier.length === 0) continue;
    const base = median(earlier.map((other) => other.weightKg as number));
    const drop = (kg: number) => (100 * (base - kg)) / base;
    const now = drop(race.weightKg as number);
    const next = drop(weighed[i + 1].weightKg as number);
    if (now < RULES.weightPct || next < RULES.weightPct) continue;
    if (!isRecent("gewicht", race.day, today)) continue;
    let streak = 2;
    while (i + streak < weighed.length && drop(weighed[i + streak].weightKg as number) >= RULES.weightPct) streak += 1;
    return { kind: "gewicht", since: race.day, value: round1(Math.min(now, next)), detail: { races: streak } };
  }
  return null;
}

/**
 * Het Zwift-gewicht van de laatste twee races ligt allebei minstens 3 kg onder
 * het gewicht op het profiel. Het begin is de eerste race van die reeks.
 * Zwaarder in Zwift telt niet: dat is alleen in het nadeel van de renner
 * (besluit eigenaar, 2026-12-02).
 */
export function profileWeightFinding(
  races: MeetcheckRace[],
  profileKg: number | null,
  today: string,
): MeetcheckFinding | null {
  if (profileKg == null || profileKg <= 0) return null;
  const weighed = races.filter((race) => race.weightKg != null && race.weightKg > 0).sort(byTime);
  const off = (race: MeetcheckRace) => profileKg - (race.weightKg as number) >= RULES.profileKg;
  let start = weighed.length;
  while (start > 0 && off(weighed[start - 1])) start -= 1;
  const streak = weighed.slice(start);
  if (streak.length < 2) return null;
  const last = streak[streak.length - 1];
  if (!isRecent("profielgewicht", last.day, today)) return null;
  return {
    kind: "profielgewicht",
    since: streak[0].day,
    value: round1((last.weightKg as number) - profileKg),
    detail: {},
  };
}

/** Alle signalen van één lid. */
export function meetcheckFindings(input: {
  rides: MeetcheckRide[];
  ftp: FtpPoint[];
  races: MeetcheckRace[];
  profileKg: number | null;
  today: string;
}): MeetcheckFinding[] {
  return [
    metersFinding(input.rides, input.today),
    deviceFinding(input.rides, input.ftp, input.today),
    raceFinding(input.races, input.today),
    weightFinding(input.races, input.today),
    profileWeightFinding(input.races, input.profileKg, input.today),
  ].filter((finding): finding is MeetcheckFinding => finding !== null);
}

// ── Wat er met een bestaand signaal gebeurt ──────────────────────────────────

export type StoredSignal = {
  id: string;
  kind: MeetcheckKind;
  since: string;
  lastFoundAt: string;
  closedAt: string | null;
};

/** Zo lang blijft een signaal staan nadat de job het voor het laatst zag. */
export const KEEP_DAYS = 60;

/**
 * Bijwerken of nieuw? Een signaal van dezelfde soort dat nog bewaard wordt,
 * wordt bijgewerkt, ook als het lid het afsloot. Alleen als wat opvalt pas na
 * het afsluiten begon, is het een nieuw signaal (met een nieuwe melding).
 */
export function matchStored(
  finding: MeetcheckFinding,
  stored: StoredSignal[],
  now: Date,
): { action: "update"; id: string } | { action: "insert" } {
  const keepFrom = now.getTime() - KEEP_DAYS * DAY_MS;
  const same = stored
    .filter((row) => row.kind === finding.kind && Date.parse(row.lastFoundAt) >= keepFrom)
    .sort((a, b) => b.lastFoundAt.localeCompare(a.lastFoundAt))[0];
  if (!same) return { action: "insert" };
  if (same.closedAt && finding.since > same.closedAt.slice(0, 10)) return { action: "insert" };
  return { action: "update", id: same.id };
}
