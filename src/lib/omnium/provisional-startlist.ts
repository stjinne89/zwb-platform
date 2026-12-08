// Voorlopige startlijst van het clubkampioenschap (2026-12-08). Puur.
//
// Alle leden met een Zwift-ID, verdeeld over de pens zoals ze zich
// waarschijnlijk inschrijven, met per renner of hij voor Belofte in aanmerking
// komt (eigenaar: "wie er in aanmerking komen voor de devs"). Zelfde schatting
// van zFTP en zMAP als de ZRL-teamindeling (`estimateZ`).
//
// Leden en rosternamen zonder account (eigenaar: "Ook rosternamen").
//
// Pen: een vrouw in Dames; anders de hoogste van de Zwift-categorie en de
// categorie volgens de WTRL-tabel uit de laatste WTRL-plak (eigenaar: "Hoogste
// van beide"; Zwift gaf Bart B, WTRL A). A+ en A in A, D en E in C. Beheer kan
// een lid met de hand in een pen zetten (0390). Zodra er een startlijst is,
// geldt de pen waarin iemand zich inschreef en staat wie niet inschreef apart.
//
// Dev: een oordeel uit de tabel omnium_development (WTRL, eigen opgave of
// beheer) gaat voor; anders de schatting tegen het Dev-plafond van de pen. Een
// harde grens, wel of geen Dev, zonder "krap" (eigenaar: "geen twijfelgevallen,
// wel of geen dev renner"): zFTP én zMAP onder het plafond, zoals
// `fitsDevelopment` en het definitieve oordeel. Bij de dames telt alleen de
// Zwift-categorie.

import { rankRider, type RankedRider, type RankingRider } from "@/lib/teams/zrl-ranking";
import { fitsDevelopment, type Category } from "@/lib/teams/wtrl-roster";
import { WOMEN_PEN, type DevRow, type DevSource } from "./development";

export const NOT_ENTERED = "Niet ingeschreven";
export const NO_CATEGORY = "Zonder categorie";

const WOMEN_BELOFTE = new Set(["C", "D", "E"]);
const RANK = ["A+", "A", "B", "C", "D", "E"];
const OPEN_PENS = new Set(["A", "B", "C", "D"]);

export type ProvisionalMember = RankingRider & {
  zwiftId: string;
  sex: string | null;
  /** Pacing category uit Zwift (cache `zwift_rider_metrics`). */
  zwiftCategory: string | null;
  /** Categorie volgens de WTRL-tabel (open) uit de laatste WTRL-plak. */
  wtrlCategory: string | null;
  /** Met de hand gekozen pen (0390; per Zwift-ID sinds 0391). */
  override: string | null;
  /** Rij uit omnium_development, als die er is. */
  development: DevRow | null;
};

export type ProvisionalRider = Omit<RankedRider, "dev"> & {
  zwiftId: string;
  zwiftCategory: string | null;
  wtrlCategory: string | null;
  pen: string | null;
  /** De pen zonder handmatige keuze. */
  autoPen: string | null;
  override: string | null;
  /** Null: onbekend (een waarde of de categorie ontbreekt). */
  dev: boolean | null;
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
): { dev: boolean | null; devSource: ProvisionalRider["devSource"] } {
  if (!pen) return { dev: null, devSource: null };
  const known = member.development;
  if (known && known.league === pen && known.development !== null && known.source) {
    return { dev: known.development, devSource: known.source };
  }
  if (pen === WOMEN_PEN) {
    const category = member.zwiftCategory?.trim().toUpperCase();
    return category ? { dev: WOMEN_BELOFTE.has(category), devSource: "zwift" } : { dev: null, devSource: null };
  }
  if (!OPEN_PENS.has(pen) || !ranked.zftp || !ranked.zmap) return { dev: null, devSource: null };
  const fits = fitsDevelopment({ zftpW: null, zftpWkg: ranked.zftp.value, zmapWkg: ranked.zmap.value }, pen as Category, false);
  return { dev: fits, devSource: "estimate" };
}

export const SORT_KEYS = ["name", "zwift", "wtrl", "zrs", "zftp", "zmap", "dev"] as const;
export type StartlistSortKey = (typeof SORT_KEYS)[number];

/** Hoger is sterker; categorieën als A+ = 6 … E = 1. */
function sortValue(rider: ProvisionalRider, key: StartlistSortKey): number | null {
  const category = (value: string | null) => {
    const index = value ? RANK.indexOf(value.trim().toUpperCase()) : -1;
    return index < 0 ? null : RANK.length - index;
  };
  switch (key) {
    case "zwift":
      return category(rider.zwiftCategory);
    case "wtrl":
      return category(rider.wtrlCategory);
    case "zrs":
      return rider.zrs ?? null;
    case "zftp":
      return rider.zftp?.value ?? null;
    case "zmap":
      return rider.zmap?.value ?? null;
    case "dev":
      return rider.dev == null ? null : rider.dev ? 1 : 0;
    default:
      return null;
  }
}

/**
 * Sorteren op een kolom: naam van A naar Z, de rest sterkste of Dev boven;
 * `reverse` draait dat om. Zonder waarde altijd onderaan; gelijk: op zFTP,
 * dan op naam.
 */
export function sortStartlist(riders: ProvisionalRider[], key: StartlistSortKey, reverse = false): ProvisionalRider[] {
  const sign = reverse ? -1 : 1;
  const byName = (a: ProvisionalRider, b: ProvisionalRider) => a.name.localeCompare(b.name, "nl");
  return [...riders].sort((a, b) => {
    if (key === "name") return sign * byName(a, b);
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if (x == null && y != null) return 1;
    if (y == null && x != null) return -1;
    if (x != null && y != null && x !== y) return sign * (y - x);
    const fx = a.zftp?.value ?? -1;
    const fy = b.zftp?.value ?? -1;
    return fy - fx || byName(a, b);
  });
}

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
    riders: sortStartlist(riders.filter((rider) => rider.pen === league), "zftp"),
  }));
  const rest = sortStartlist(riders.filter((rider) => !rider.pen || !leagues.includes(rider.pen)), "zftp");
  if (rest.length) blocks.push({ name: entrants ? NOT_ENTERED : NO_CATEGORY, pen: null, riders: rest });
  return blocks;
}
