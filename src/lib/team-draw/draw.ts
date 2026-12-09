// Teamloting voor een onderlinge ladderwedstrijd (0387). Puur: geen I/O.
//
// Eerlijk loten (keuze eigenaar 2026-12-07, "Potten op zMAP"): de renners op
// zMAP van hoog naar laag, per twee in een pot; per pot gaat er één naar elk
// team. Bij een oneven aantal staat de laatste alleen in een pot.
//
// Welke kant elke pot op valt, was eerst per pot een muntworp. Dat kon toch
// scheve teams geven (eigenaar, later op 2026-12-07: "ik wil eigenlijk dat de
// loting kijkt naar de gemiddelde zmap van het team"). Nu rekent de loting
// alle uitkomsten van de potten door en loot alleen tussen de uitkomsten
// waarbij het gemiddelde zMAP van beide teams het dichtst bij elkaar ligt
// (binnen DRAW_TOLERANCE van de beste). De show blijft pot voor pot.

export type DrawTeam = "a" | "b";

export type DrawRider = {
  /**
   * Sleutel van de renner: het profiel-id, of bij `roster` het id van de
   * rosterregel (lid zonder account, eigenaar 2026-12-09).
   */
  profileId: string;
  zwiftId: string;
  name: string;
  /** zMAP in W/kg: de Spread Value van de ladder, anders de live-waarde, anders onze schatting. */
  zmap: number | null;
  /** Pot vanaf 1 (de sterkste twee). */
  pot: number;
  team: DrawTeam | null;
  /** De zMAP is met de hand ingevuld: geen bron had hem. */
  manual?: boolean;
  /** Rosterregel zonder account: geen profiel, foto of profiellink. */
  roster?: boolean;
};

export type TeamDraw = {
  eventId: string;
  teamA: string;
  teamB: string;
  /** In potvolgorde; binnen een pot de sterkste eerst. */
  riders: DrawRider[];
  drawnAt: string | null;
};

export type DrawCandidate = Omit<DrawRider, "pot" | "team">;

/** Geldige zMAP in W/kg voor het invulveld. */
export function parseManualZmap(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(n) && n >= 1 && n <= 10 ? Math.round(n * 100) / 100 : null;
}

/** Vul ontbrekende zMAP aan met de hand ingevulde waarden; een bekende waarde gaat voor. */
export function withManualZmap(candidates: DrawCandidate[], manual: Record<string, number>): DrawCandidate[] {
  return candidates.map((candidate) => {
    if (candidate.zmap != null || manual[candidate.profileId] == null) return candidate;
    return { ...candidate, zmap: manual[candidate.profileId], manual: true };
  });
}

/** Op zMAP van hoog naar laag; zonder zMAP achteraan, dan op naam. */
export function sortForDraw<T extends { zmap: number | null; name: string }>(riders: T[]): T[] {
  return [...riders].sort(
    (a, b) => (b.zmap ?? -1) - (a.zmap ?? -1) || a.name.localeCompare(b.name, "nl"),
  );
}

/** De renners in potten van twee, zonder team. */
export function potsFor(candidates: DrawCandidate[]): DrawRider[] {
  return sortForDraw(candidates).map((rider, index) => ({ ...rider, pot: Math.floor(index / 2) + 1, team: null }));
}

/** Uitkomsten die zoveel W/kg van de eerlijkste afliggen, doen ook mee in het lot. */
export const DRAW_TOLERANCE = 0.05;
/** Tot zoveel potten alle uitkomsten doorrekenen (2^20); daarboven een steekproef. */
const EXHAUSTIVE_POTS = 20;
const SAMPLES = 50_000;

/** Verschil in gemiddeld zMAP als elke pot `bits` volgt (bit aan: de eerste naar team a). */
function meanGap(riders: DrawRider[], bits: number[]): number {
  const total = { a: 0, b: 0 };
  const count = { a: 0, b: 0 };
  for (let i = 0; i < riders.length; i += 2) {
    const firstTo: DrawTeam = bits[i / 2] ? "a" : "b";
    const pair: Array<[DrawRider | undefined, DrawTeam]> = [
      [riders[i], firstTo],
      [riders[i + 1], firstTo === "a" ? "b" : "a"],
    ];
    for (const [rider, team] of pair) {
      if (rider?.zmap == null) continue;
      total[team] += rider.zmap;
      count[team] += 1;
    }
  }
  if (!count.a || !count.b) return count.a || count.b ? Infinity : 0;
  return Math.abs(total.a / count.a - total.b / count.b);
}

/**
 * De loting zelf. `random` geeft een getal in [0, 1); de server gebruikt
 * crypto, de tests een vaste reeks. Elke pot geeft één renner aan elk team;
 * het lot kiest tussen de uitkomsten met het kleinste verschil in gemiddeld
 * zMAP (tot DRAW_TOLERANCE erboven). Elke uitkomst zit er ook gespiegeld in,
 * dus het lot bepaalt altijd welk team welke helft krijgt.
 */
export function drawTeams(candidates: DrawCandidate[], random: () => number, tolerance = DRAW_TOLERANCE): DrawRider[] {
  const riders = potsFor(candidates);
  const pots = Math.ceil(riders.length / 2);
  const outcomes: Array<{ bits: number[]; gap: number }> = [];
  if (pots <= EXHAUSTIVE_POTS) {
    for (let mask = 0; mask < 2 ** pots; mask++) {
      const bits = Array.from({ length: pots }, (_, p) => (mask >> p) & 1);
      outcomes.push({ bits, gap: meanGap(riders, bits) });
    }
  } else {
    for (let n = 0; n < SAMPLES; n++) {
      const bits = Array.from({ length: pots }, () => (random() < 0.5 ? 1 : 0));
      outcomes.push({ bits, gap: meanGap(riders, bits) });
    }
  }
  const best = Math.min(...outcomes.map((o) => o.gap));
  const fair = outcomes.filter((o) => o.gap <= best + tolerance + 1e-9);
  const chosen = fair[Math.min(fair.length - 1, Math.floor(random() * fair.length))] ?? { bits: [] };
  for (let i = 0; i < riders.length; i += 2) {
    const firstTo: DrawTeam = chosen.bits[i / 2] ? "a" : "b";
    riders[i].team = firstTo;
    if (riders[i + 1]) riders[i + 1].team = firstTo === "a" ? "b" : "a";
  }
  return riders;
}

/** Het verschil in gemiddeld zMAP tussen de teams; null zolang een team niets bekends heeft. */
export function drawMeanGap(riders: DrawRider[]): number | null {
  const a = teamSummary(riders, "a").zmapMean;
  const b = teamSummary(riders, "b").zmapMean;
  return a == null || b == null ? null : Math.abs(a - b);
}

export type DrawPot = { pot: number; riders: DrawRider[] };

export function drawPots(riders: DrawRider[]): DrawPot[] {
  const pots = new Map<number, DrawRider[]>();
  for (const rider of riders) pots.set(rider.pot, [...(pots.get(rider.pot) ?? []), rider]);
  return [...pots.entries()].sort((a, b) => a[0] - b[0]).map(([pot, list]) => ({ pot, riders: list }));
}

export type DrawTeamSummary = { riders: DrawRider[]; zmapSum: number; zmapMean: number | null };

export function teamSummary(riders: DrawRider[], team: DrawTeam): DrawTeamSummary {
  const list = riders.filter((rider) => rider.team === team);
  const known = list.filter((rider) => rider.zmap != null);
  const sum = known.reduce((total, rider) => total + (rider.zmap ?? 0), 0);
  return { riders: list, zmapSum: sum, zmapMean: known.length ? sum / known.length : null };
}

/** "Beautiful Bandits vs A Band of Beauty's" → de twee teamnamen. */
export function teamNamesFromTitle(title: string): { a: string; b: string } {
  const parts = title.split(/\s+(?:vs\.?|versus|tegen|–|-)\s+/i).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 2) return { a: parts[0].slice(0, 60), b: parts[1].slice(0, 60) };
  return { a: "Team A", b: "Team B" };
}

/**
 * Punten voor een onderlinge wedstrijd (keuze eigenaar 2026-12-07, "Iedereen
 * scoort"): zoals de ladder van hoog naar laag per plek, maar doorlopend tot de
 * laatste renner, dus N‥1 bij N renners.
 */
export function friendlyPoints(riders: number): number[] {
  return Array.from({ length: Math.max(0, riders) }, (_, i) => riders - i);
}

/** Leest de opgeslagen riders-kolom; wat niet klopt valt weg. */
export function parseDrawRiders(value: unknown): DrawRider[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row): DrawRider[] => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    const profileId = typeof r.profileId === "string" ? r.profileId : null;
    const zwiftId = typeof r.zwiftId === "string" && /^\d+$/.test(r.zwiftId) ? r.zwiftId : null;
    const pot = Number(r.pot);
    if (!profileId || !zwiftId || !Number.isInteger(pot) || pot < 1) return [];
    const zmap = typeof r.zmap === "number" && Number.isFinite(r.zmap) ? r.zmap : null;
    const team = r.team === "a" || r.team === "b" ? r.team : null;
    const rider: DrawRider = { profileId, zwiftId, name: typeof r.name === "string" ? r.name : "Onbekend", zmap, pot, team };
    if (r.manual === true && zmap != null) rider.manual = true;
    if (r.roster === true) rider.roster = true;
    return [rider];
  });
}

/**
 * De duren in de show: die van de ladder-matchup, plus 2 minuten sinds het
 * voorprogramma van de stream (eigenaar 2026-12-08).
 */
export const DRAW_POWER_KEYS = ["s15", "m1", "m2", "m5", "m20"] as const;
export type DrawPowerKey = (typeof DRAW_POWER_KEYS)[number];
export const DRAW_POWER_LABELS: Record<DrawPowerKey, string> = { s15: "15 s", m1: "1 min", m2: "2 min", m5: "5 min", m20: "20 min" };
/** W/kg per duur; null waar geen bron een waarde had. */
export type DrawPower = Record<DrawPowerKey, number | null>;

/** Gemiddelde W/kg per duur over de renners die er een waarde voor hebben. */
export function teamPowerMeans(riders: DrawRider[], power: Record<string, DrawPower | null>): DrawPower {
  const out = { s15: null, m1: null, m2: null, m5: null, m20: null } as DrawPower;
  for (const key of DRAW_POWER_KEYS) {
    const values = riders.map((rider) => power[rider.profileId]?.[key]).filter((v): v is number => v != null);
    out[key] = values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
  }
  return out;
}
