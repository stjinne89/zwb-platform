// Voorlopige startlijst van het clubkampioenschap (2026-12-08). Puur.
//
// Alle leden met een Zwift-ID, verdeeld over de pens zoals ze zich
// waarschijnlijk inschrijven, met per renner of hij voor Belofte in aanmerking
// komt (eigenaar: "wie er in aanmerking komen voor de devs"). Zelfde schatting
// van zFTP en zMAP als de ZRL-teamindeling (`estimateZ`).
//
// Pen: een vrouw in Dames; anders de hoogste van de Zwift-categorie en de
// categorie volgens de WTRL-tabel uit de laatste WTRL-plak (eigenaar: "Hoogste
// van beide"; Zwift gaf Bart B, WTRL A). A+ en A in A, D en E in C. Beheer kan
// een lid met de hand in een pen zetten (0390). Zodra er een startlijst is,
// geldt de pen waarin iemand zich inschreef en staat wie niet inschreef apart.
//
// Dev: een oordeel uit de tabel omnium_development (WTRL, eigen opgave of
// beheer) gaat voor; anders de schatting tegen het Dev-plafond van de pen, met
// "krap" binnen de foutmarge. Bij de dames telt alleen de Zwift-categorie.

import { rankRider, type LimitStatus, type RankedRider, type RankingRider } from "@/lib/teams/zrl-ranking";
import type { Category } from "@/lib/teams/wtrl-roster";
import { WOMEN_PEN, type DevRow, type DevSource } from "./development";

export const NOT_ENTERED = "Niet ingeschreven";
export const NO_CATEGORY = "Zonder categorie";

const WOMEN_BELOFTE = new Set(["C", "D", "E"]);
const RANK = ["A+", "A", "B", "C", "D", "E"];

export type ProvisionalMember = RankingRider & {
  zwiftId: string;
  sex: string | null;
  /** Pacing category uit Zwift (cache `zwift_rider_metrics`). */
  zwiftCategory: string | null;
  /** Categorie volgens de WTRL-tabel (open) uit de laatste WTRL-plak. */
  wtrlCategory: string | null;
  /** Met de hand gekozen pen (0390). */
  override: string | null;
  /** Rij uit omnium_development, als die er is. */
  development: DevRow | null;
};

export type ProvisionalRider = RankedRider & {
  zwiftId: string;
  zwiftCategory: string | null;
  wtrlCategory: string | null;
  pen: string | null;
  /** De pen zonder handmatige keuze. */
  autoPen: string | null;
  override: string | null;
  devStatus: LimitStatus | null;
  /** Waar het Dev-oordeel vandaan komt; "estimate" bij een schatting. */
  devSource: DevSource | "estimate" | null;
};

export type ProvisionalBlock = { name: string; pen: string | null; riders: ProvisionalRider[] };

/** De hoogste van twee categorieën; null als geen van beide bekend is. */
export function highestCategory(...categories: Array<string | null | undefined>): string | null {
  const known = categories
    .map((category) => category?.trim().toUpperCase() ?? "")
    .filter((category) => RANK.includes(category))
    .sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b));
  return known[0] ?? null;
}

/** De pen waarin een lid waarschijnlijk start; null zonder categorie. */
export function provisionalPen(member: {
  sex: string | null;
  zwiftCategory: string | null;
  wtrlCategory?: string | null;
}): string | null {
  if (member.sex === "vrouw") return WOMEN_PEN;
  switch (highestCategory(member.zwiftCategory, member.wtrlCategory)) {
    case "A+":
    case "A":
      return "A";
    case "B":
      return "B";
    case "C":
    case "D":
    case "E":
      return "C";
    default:
      return null;
  }
}

function devOf(
  member: ProvisionalMember,
  ranked: RankedRider,
  pen: string | null,
): { devStatus: LimitStatus | null; devSource: ProvisionalRider["devSource"] } {
  if (!pen) return { devStatus: null, devSource: null };
  const known = member.development;
  if (known && known.league === pen && known.development !== null && known.source) {
    return { devStatus: known.development ? "ok" : "over", devSource: known.source };
  }
  if (pen === WOMEN_PEN) {
    const category = member.zwiftCategory?.trim().toUpperCase();
    return category ? { devStatus: WOMEN_BELOFTE.has(category) ? "ok" : "over", devSource: "zwift" } : { devStatus: null, devSource: null };
  }
  const dev = rankRider(member, pen as Category, false).dev;
  return { devStatus: dev, devSource: dev ? "estimate" : null };
}

const byZftp = (a: ProvisionalRider, b: ProvisionalRider) => {
  const x = a.zftp?.value ?? null;
  const y = b.zftp?.value ?? null;
  if (x == null && y == null) return a.name.localeCompare(b.name, "nl");
  if (x == null) return 1;
  if (y == null) return -1;
  return y - x || a.name.localeCompare(b.name, "nl");
};

/**
 * Blokken per pen in de volgorde van het seizoen, sterkste boven op zFTP; dan
 * wie geen categorie heeft en, met een startlijst, wie niet inschreef.
 * `entrants`: Zwift-ID → pen uit de startlijst; null zolang er geen is.
 */
export function provisionalStartlist(
  members: ProvisionalMember[],
  leagues: readonly string[],
  entrants: Map<string, string | null> | null,
): ProvisionalBlock[] {
  const riders = members.map((member): ProvisionalRider => {
    const entered = entrants?.has(member.zwiftId) ?? false;
    const autoPen = provisionalPen(member);
    const override = member.override && leagues.includes(member.override) ? member.override : null;
    const pen = entrants ? (entered ? (entrants.get(member.zwiftId) ?? null) : null) : (override ?? autoPen);
    const ranked = rankRider(member, null, false);
    return {
      ...ranked,
      zwiftId: member.zwiftId,
      zwiftCategory: member.zwiftCategory,
      wtrlCategory: member.wtrlCategory,
      pen,
      autoPen,
      override: entrants ? null : override,
      ...devOf(member, ranked, pen),
    };
  });
  const blocks: ProvisionalBlock[] = leagues.map((league) => ({
    name: league,
    pen: league,
    riders: riders.filter((rider) => rider.pen === league).sort(byZftp),
  }));
  const rest = riders.filter((rider) => !rider.pen || !leagues.includes(rider.pen)).sort(byZftp);
  if (rest.length) blocks.push({ name: entrants ? NOT_ENTERED : NO_CATEGORY, pen: null, riders: rest });
  return blocks;
}
