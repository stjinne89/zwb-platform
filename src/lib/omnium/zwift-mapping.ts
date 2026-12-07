import { z } from "zod";
import { normalizeLeague } from "./parse-results";
import { OMNIUM_LEAGUES } from "./scales";

/** Subgroep-ID → league, gecontroleerd tegen de klassen van het seizoen. */
export function leagueMapSchemaFor(leagues: readonly string[]) {
  return z.record(z.string().regex(/^\d+$/), z.string().refine((v) => normalizeLeague(v, leagues) === v));
}
export const leagueMapSchema = leagueMapSchemaFor(OMNIUM_LEAGUES);
export type LeagueMap = z.infer<typeof leagueMapSchema>;
const eventSchema = z.object({ eventSubgroups: z.array(z.object({
  id: z.union([z.string().regex(/^\d+$/), z.number().int().positive()]),
  subgroupLabel: z.string().nullish(), name: z.string().nullish(),
})).min(1) });

export type SubgroupOptions = {
  /** De klassen van het seizoen; standaard de vELO-leagues van het Omnium. */
  leagues?: readonly string[];
  /**
   * League raden uit het label van de subgroep. Alleen bij het Omnium: daar
   * heten de subgroepen naar hun vELO-league. Bij het clubkampioenschap kan
   * de damespen ook "A" heten, dus daar kiest beheer elke pen zelf.
   */
  guess?: boolean;
};

export function mapSubgroups(payload: unknown, overrides: LeagueMap = {}, options: SubgroupOptions = {}) {
  const leagues = options.leagues ?? OMNIUM_LEAGUES;
  const guess = options.guess ?? true;
  return eventSchema.parse(payload).eventSubgroups.map((s) => {
    const id = String(s.id);
    // A–E en racingscoregrenzen zijn geen vELO-leagues. Alleen expliciet bevestigde mappings gebruiken.
    const league = overrides[id] ?? (guess ? normalizeLeague(s.subgroupLabel, leagues) ?? normalizeLeague(s.name, leagues) : null);
    return { id, label: s.subgroupLabel ?? s.name ?? id, name: s.name ?? "", league };
  });
}
