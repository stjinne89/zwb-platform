// Soorten seizoen op de Omnium-motor (0388).
//
// Het Omnium is de publieke reeks in vier onderdelen, gereden in vELO-leagues.
// Het clubkampioenschap draait op dezelfde tabellen en dezelfde telling, maar
// alleen voor leden: een scratch en een puntenrace, met pennen op de pacing
// category van Zwift (A, B, C) en een damespen. Puur: geen I/O.

import { OMNIUM_LEAGUES } from "./scales";

export type SeasonKind = "omnium" | "clubkampioenschap";

export const SEASON_KINDS: readonly SeasonKind[] = ["omnium", "clubkampioenschap"];

export const SEASON_KIND_LABEL: Record<SeasonKind, string> = {
  omnium: "Omnium",
  clubkampioenschap: "Clubkampioenschap",
};

/** De pennen van het clubkampioenschap, in de volgorde van de stand. */
export const CLUB_CHAMPIONSHIP_LEAGUES = ["A", "B", "C", "Dames"] as const;

export function seasonKind(raw: unknown): SeasonKind {
  return raw === "clubkampioenschap" ? "clubkampioenschap" : "omnium";
}

export function defaultLeaguesFor(kind: SeasonKind): readonly string[] {
  return kind === "clubkampioenschap" ? CLUB_CHAMPIONSHIP_LEAGUES : OMNIUM_LEAGUES;
}

/**
 * De klassen van een seizoen: wat er in `omnium_seasons.leagues` staat, anders
 * de standaard van zijn soort. Een seizoen van vóór 0388 heeft geen kolom en is
 * dus een Omnium met de vijf vELO-leagues.
 */
export function seasonLeagues(season: { kind?: unknown; leagues?: unknown } | null | undefined): readonly string[] {
  const stored = season?.leagues;
  if (Array.isArray(stored)) {
    const leagues = stored.filter((value): value is string => typeof value === "string" && value.trim() !== "");
    if (leagues.length > 0) return leagues;
  }
  return defaultLeaguesFor(seasonKind(season?.kind));
}
