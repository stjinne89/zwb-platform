// Development en de prijs Belofte bij het clubkampioenschap (0389). Puur.
//
// A, B en C: development als zFTP én zMAP onder het WTRL Dev-plafond van de pen
// blijven (dezelfde grenzen als de ZRL, fitsDevelopment). Dames: de beste
// renster met Zwift-vrouwencategorie C of lager (eigenaar, 2026-12-08: "bij de
// dames is de belofte de beste C renster").

import { fitsDevelopment, type Category } from "@/lib/teams/wtrl-roster";

export const WOMEN_PEN = "Dames";
export const DEV_SOURCES = ["wtrl", "self", "zwift", "board"] as const;
export type DevSource = (typeof DEV_SOURCES)[number];
export const DEV_SOURCE_LABEL: Record<DevSource, string> = {
  wtrl: "WTRL",
  self: "Eigen opgave",
  zwift: "Zwift",
  board: "Beheer",
};
export const ZWIFT_CATEGORIES = ["A+", "A", "B", "C", "D", "E"] as const;

const WOMEN_BELOFTE = new Set(["C", "D", "E"]);
const OPEN_PENS = new Set<string>(["A", "B", "C", "D"]);

export type DevValues = {
  zftpWkg: number | null;
  zmapWkg: number | null;
  zwiftCategory: string | null;
};

/** Null: onbekend, telt niet mee voor Belofte. */
export function developmentVerdict(league: string | null, values: DevValues): boolean | null {
  if (!league) return null;
  if (league === WOMEN_PEN) {
    return values.zwiftCategory ? WOMEN_BELOFTE.has(values.zwiftCategory.toUpperCase()) : null;
  }
  if (!OPEN_PENS.has(league)) return null;
  if (values.zftpWkg == null || values.zmapWkg == null) return null;
  return fitsDevelopment({ zftpW: null, zftpWkg: values.zftpWkg, zmapWkg: values.zmapWkg }, league as Category, false);
}

export type DevRow = DevValues & {
  zwiftId: string;
  league: string | null;
  source: DevSource | null;
  selfZftpWkg: number | null;
  selfZmapWkg: number | null;
  development: boolean | null;
  frozenAt: string | null;
};

export type WtrlValues = { zftpWkg: number | null; zmapWkg: number | null; zftpW?: number | null };

/**
 * De waarden voor het oordeel, in volgorde: een correctie van beheer blijft
 * staan, dan WTRL (zFTP én zMAP), dan de eigen opgave. Bij de damespen telt
 * alleen de categorie; die komt uit Zwift, tenzij beheer hem corrigeerde.
 */
export function resolveDevelopment(input: {
  zwiftId: string;
  league: string | null;
  existing: DevRow | null;
  wtrl: WtrlValues | null;
  zwiftCategory: string | null;
}): DevRow {
  const existing = input.existing;
  const self = { selfZftpWkg: existing?.selfZftpWkg ?? null, selfZmapWkg: existing?.selfZmapWkg ?? null };
  const base = { zwiftId: input.zwiftId, league: input.league, frozenAt: existing?.frozenAt ?? null, ...self };

  if (existing?.source === "board") {
    const values = { zftpWkg: existing.zftpWkg, zmapWkg: existing.zmapWkg, zwiftCategory: existing.zwiftCategory };
    return { ...base, ...values, source: "board", development: developmentVerdict(input.league, values) };
  }
  if (input.league === WOMEN_PEN) {
    const values = { zftpWkg: null, zmapWkg: null, zwiftCategory: input.zwiftCategory };
    return { ...base, ...values, source: input.zwiftCategory ? "zwift" : null, development: developmentVerdict(input.league, values) };
  }
  const wtrl = input.wtrl;
  const pick: { values: WtrlValues; source: DevSource } | null =
    wtrl && wtrl.zftpWkg != null && wtrl.zmapWkg != null
      ? { values: wtrl, source: "wtrl" }
      : self.selfZftpWkg != null && self.selfZmapWkg != null
        ? { values: { zftpWkg: self.selfZftpWkg, zmapWkg: self.selfZmapWkg }, source: "self" }
        : null;
  const values = { zftpWkg: pick?.values.zftpWkg ?? null, zmapWkg: pick?.values.zmapWkg ?? null, zwiftCategory: null };
  return { ...base, ...values, source: pick?.source ?? null, development: developmentVerdict(input.league, values) };
}

/**
 * Per pen de Belofte: de best geklasseerde renner met een vastgezet oordeel
 * "development". `standings` in volgorde van de stand.
 */
export function beloftePerPen<T extends { league: string; rank: number; zwiftId: string | null }>(
  standings: T[],
  isDevelopment: (zwiftId: string) => boolean,
): Map<string, T> {
  const best = new Map<string, T>();
  for (const row of [...standings].sort((a, b) => a.rank - b.rank)) {
    if (!row.zwiftId || best.has(row.league) || !isDevelopment(row.zwiftId)) continue;
    best.set(row.league, row);
  }
  return best;
}

/** W/kg uit een formulier: komma of punt, twee decimalen, binnen de grenzen van 0389. */
export function parseWkg(raw: unknown, max: number): number | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const value = Number(raw.trim().replace(",", "."));
  if (!Number.isFinite(value) || value <= 0 || value > max) return null;
  return Math.round(value * 100) / 100;
}
