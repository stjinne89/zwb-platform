// Weergave van het clubkampioenschap voor leden (0388): per pen de stand, de
// startlijst en de uitslag per onderdeel. Puur: geen I/O.

import type { Discipline, ResultStatus } from "./scoring";

export type ChampionshipRider = {
  riderId: string;
  name: string;
  zwiftId: string | null;
};

export type ChampionshipPart = {
  id: string;
  discipline: Discipline;
  title: string;
};

export type ChampionshipEntrant = ChampionshipRider & { partId: string; league: string | null };

export type ChampionshipResult = ChampionshipRider & {
  partId: string;
  league: string;
  status: ResultStatus;
  position: number | null;
  points: number;
  timeText: string | null;
};

export type ChampionshipStanding = ChampionshipRider & {
  league: string;
  rank: number;
  rankShared: boolean;
  provisional: boolean;
  /** Punten per onderdeel, op discipline. */
  points: Partial<Record<Discipline, number>>;
  total: number;
};

export type PenView = {
  league: string;
  standings: ChampionshipStanding[];
  /** Ingeschreven leden, op naam; leeg als de startlijst nog niet is opgehaald. */
  startlist: ChampionshipRider[];
  /** Per onderdeel de uitslag in volgorde; finishers eerst. */
  results: Array<{ part: ChampionshipPart; rows: ChampionshipResult[] }>;
};

const STATUS_ORDER: Record<ResultStatus, number> = { finished: 0, dnf: 1, dns: 2, dsq: 3 };

function byName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name, "nl");
}

/**
 * De pennen in de volgorde van het seizoen. Een pen zonder inschrijvingen,
 * uitslag of stand valt weg; een league die niet bij het seizoen hoort (oude
 * data) komt achteraan.
 */
export function championshipPens(input: {
  leagues: readonly string[];
  parts: ChampionshipPart[];
  entrants: ChampionshipEntrant[];
  results: ChampionshipResult[];
  standings: ChampionshipStanding[];
}): PenView[] {
  const seen = new Set<string>();
  for (const row of [...input.entrants, ...input.results, ...input.standings]) {
    if (row.league) seen.add(row.league);
  }
  const order = [...input.leagues.filter((league) => seen.has(league)), ...[...seen].filter((league) => !input.leagues.includes(league))];

  return order.map((league) => {
    const startlist = new Map<string, ChampionshipRider>();
    for (const entrant of input.entrants) {
      if (entrant.league !== league || startlist.has(entrant.riderId)) continue;
      startlist.set(entrant.riderId, { riderId: entrant.riderId, name: entrant.name, zwiftId: entrant.zwiftId });
    }
    return {
      league,
      standings: input.standings
        .filter((row) => row.league === league)
        .sort((a, b) => a.rank - b.rank || byName(a, b)),
      startlist: [...startlist.values()].sort(byName),
      results: input.parts.map((part) => ({
        part,
        rows: input.results
          .filter((row) => row.partId === part.id && row.league === league)
          .sort(
            (a, b) =>
              STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
              (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) ||
              byName(a, b),
          ),
      })),
    };
  });
}

/** Hoe lang na de start een editie nog "de huidige" is. */
export const EDITION_CURRENT_FOR_MS = 12 * 60 * 60 * 1000;

/**
 * De editie die de pagina toont: de eerstvolgende (of die van vandaag), anders
 * de laatste die gereden is.
 */
export function pickEdition<T extends { startsAt: string }>(editions: T[], now: number = Date.now()): T | null {
  const sorted = [...editions].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return sorted.find((edition) => Date.parse(edition.startsAt) + EDITION_CURRENT_FOR_MS >= now) ?? sorted.at(-1) ?? null;
}
