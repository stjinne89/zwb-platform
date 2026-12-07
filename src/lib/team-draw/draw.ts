// Teamloting voor een onderlinge ladderwedstrijd (0387). Puur: geen I/O.
//
// Eerlijk loten (keuze eigenaar 2026-12-07, "Potten op zMAP"): de renners op
// zMAP van hoog naar laag, per twee in een pot, en per pot beslist het lot wie
// naar welk team gaat. Bij een oneven aantal staat de laatste alleen in een pot
// en gaat naar het team met de laagste zMAP-som tot dan toe.

export type DrawTeam = "a" | "b";

export type DrawRider = {
  profileId: string;
  zwiftId: string;
  name: string;
  /** zMAP in W/kg: de Spread Value van de ladder, anders de live-waarde, anders onze schatting. */
  zmap: number | null;
  /** Pot vanaf 1 (de sterkste twee). */
  pot: number;
  team: DrawTeam | null;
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

const zmapSum = (riders: DrawRider[], team: DrawTeam) =>
  riders.reduce((sum, rider) => sum + (rider.team === team ? (rider.zmap ?? 0) : 0), 0);

/**
 * De loting zelf. `random` geeft een getal in [0, 1); de server gebruikt
 * crypto, de tests een vaste reeks.
 */
export function drawTeams(candidates: DrawCandidate[], random: () => number): DrawRider[] {
  const riders = potsFor(candidates);
  for (let i = 0; i < riders.length; i += 2) {
    const first = riders[i];
    const second = riders[i + 1];
    if (second) {
      const firstTo: DrawTeam = random() < 0.5 ? "a" : "b";
      first.team = firstTo;
      second.team = firstTo === "a" ? "b" : "a";
    } else {
      const a = zmapSum(riders, "a");
      const b = zmapSum(riders, "b");
      first.team = a === b ? (random() < 0.5 ? "a" : "b") : a < b ? "a" : "b";
    }
  }
  return riders;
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
    return [{ profileId, zwiftId, name: typeof r.name === "string" ? r.name : "Onbekend", zmap, pot, team }];
  });
}
