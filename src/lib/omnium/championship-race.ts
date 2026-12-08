// Tussensprints en live stand van het clubkampioenschap (0389). Puur.
//
// Eén telling voor tijdens en na de race: uit de Zwift-data die de ZRL-live al
// ophaalt (inschrijvers, uitslag, segmentpassages) maakt raceRows de regels
// die de uitslagimport al kent: een finishblok en per tussensprint een blok
// "sprint N". Daarna telt scoreParsedRows zoals bij een geplakte uitslag. Live
// en definitief kunnen zo niet uit elkaar lopen.
//
// Elke doorkomst van een segment op de route is een tussensprint, zoals bij de
// ZRL (eigenaar: "Ik wil verschillende segmenten zoals ZRL"); beheer kan er
// doorkomsten uitzetten (sprint_excluded, index in routevolgorde).

import { racePassages, routePasses, type Passage, type RouteSegment } from "@/lib/zrl-live/scoring";
import type { ParsedResultRow } from "./parse-results";
import { scoreParsedRows } from "./import";
import type { OmniumScoring } from "./scales";
import type { ScoredResult } from "./scoring";
import { formatRaceTime } from "./zwift-results";

/** Na de finishtijd nog even passages toelaten (dezelfde marge als de ZRL-live). */
const FINISH_MARGIN_MS = 10 * 1000;

export type SprintPass = { index: number; segmentId: string; name: string; lap: number };

/** De doorkomsten op een route, in rijvolgorde, voor de keuze in beheer. */
export function routeSprintPasses(route: RouteSegment[]): SprintPass[] {
  return routePasses(route, []).map(({ index, segmentId, name, lap }) => ({ index, segmentId, name, lap }));
}

export function activeSprintPasses(route: RouteSegment[], excluded: readonly number[]): SprintPass[] {
  const off = new Set(excluded);
  return routeSprintPasses(route).filter((pass) => !off.has(pass.index));
}

export type RaceGroup = {
  league: string;
  startAt: number;
  route: RouteSegment[] | null;
  /** Alleen leden: gasten tellen niet en schuiven niemand op. */
  entrants: Array<{ zwiftId: string; name: string }>;
  /** Zwift-uitslag in volgorde. */
  results: Array<{ profileId: number; rank: number; durationMs: number | null }>;
};

function finishMoments(group: RaceGroup): Map<number, number> {
  return new Map(
    group.results
      .filter((r) => r.durationMs != null)
      .map((r) => [r.profileId, group.startAt + (r.durationMs as number) + FINISH_MARGIN_MS]),
  );
}

const emptyRow = {
  raw: "Zwift",
  teamName: null,
  timeText: null,
  timeSeconds: null,
  segmentSeconds: null,
  points: null,
  deltaSeconds: null,
} as const;

/** Per tussensprint wie er in welke volgorde over kwam, per pen. */
export function sprintRows(groups: RaceGroup[], passages: Passage[], excluded: readonly number[]): ParsedResultRow[] {
  const rows: ParsedResultRow[] = [];
  for (const group of groups) {
    if (!group.route) continue;
    const nameOf = new Map(group.entrants.map((e) => [Number(e.zwiftId), e.name]));
    const riders = group.entrants.map((e) => ({ athleteId: Number(e.zwiftId), name: e.name, team: null }));
    const inRace = racePassages({ riders, passages, startAt: group.startAt, finishedAt: finishMoments(group) });
    const off = new Set(excluded);
    const active = routePasses(group.route, inRace).filter((pass) => !off.has(pass.index));
    active.forEach((pass, k) => {
      pass.crossings.forEach((crossing, i) => {
        rows.push({
          ...emptyRow,
          lineNumber: 0,
          name: nameOf.get(crossing.athleteId) ?? String(crossing.athleteId),
          league: group.league,
          zwiftId: String(crossing.athleteId),
          position: i + 1,
          status: "finished",
          block: `sprint ${k + 1}`,
        });
      });
    });
  }
  return rows;
}

/** De finish uit de Zwift-uitslag, alleen leden. Nog niet binnen: geen regel. */
export function finishRows(groups: RaceGroup[]): ParsedResultRow[] {
  const rows: ParsedResultRow[] = [];
  for (const group of groups) {
    const nameOf = new Map(group.entrants.map((e) => [Number(e.zwiftId), e.name]));
    for (const result of [...group.results].sort((a, b) => a.rank - b.rank)) {
      const name = nameOf.get(result.profileId);
      if (!name) continue;
      const timeSeconds = result.durationMs == null ? null : result.durationMs / 1000;
      rows.push({
        ...emptyRow,
        lineNumber: 0,
        name,
        league: group.league,
        zwiftId: String(result.profileId),
        position: result.rank > 0 ? result.rank : null,
        timeSeconds,
        timeText: timeSeconds == null ? null : formatRaceTime(timeSeconds),
        status: result.rank > 0 && timeSeconds != null ? "finished" : "dnf",
        block: "finish",
      });
    }
  }
  return rows;
}

export function numberRows(rows: ParsedResultRow[]): ParsedResultRow[] {
  return rows.map((row, i) => ({ ...row, lineNumber: i + 1 }));
}

export type LiveRow = {
  zwiftId: string;
  name: string;
  league: string;
  /** Punten per actieve tussensprint, in volgorde. */
  sprints: number[];
  finishPosition: number | null;
  finishPoints: number;
  points: number;
  finished: boolean;
};

export type LivePen = { league: string; rows: LiveRow[] };

/**
 * De live stand van één onderdeel per pen. Scratch: wie binnen is, op de
 * finish. Puntenrace: tussensprints plus finish, zoals de Crit Royale.
 */
export function liveStandings(input: {
  discipline: "scratch" | "crit";
  groups: RaceGroup[];
  passages: Passage[];
  excluded: readonly number[];
  scoring: OmniumScoring;
}): LivePen[] {
  const finish = finishRows(input.groups);
  const sprints = input.discipline === "crit" ? sprintRows(input.groups, input.passages, input.excluded) : [];
  const rows = numberRows([...finish, ...sprints]);
  const idOf = (row: ParsedResultRow) => row.zwiftId ?? row.name;
  const scored: ScoredResult[] = rows.length
    ? scoreParsedRows(rows, {
        discipline: input.discipline,
        mode: input.discipline === "crit" ? "crit_detailed" : "finish",
        scoring: input.scoring,
        idOf,
      })
    : [];

  const sprintCount = Math.max(0, ...sprints.map((row) => Number(row.block?.slice(7) ?? 0)));
  const sprintPoints = new Map<string, number[]>();
  if (input.discipline === "crit") {
    for (let k = 1; k <= sprintCount; k++) {
      const block = rows.filter((row) => row.block === `sprint ${k}`);
      const perSprint = scoreParsedRows(block.map((row) => ({ ...row, block: "finish" })), {
        discipline: "scratch",
        mode: "finish",
        scoring: { ...input.scoring, scales: { ...input.scoring.scales, scratch: input.scoring.scales.critSprint } },
        idOf,
      });
      for (const result of perSprint) {
        const list = sprintPoints.get(result.riderId) ?? Array(sprintCount).fill(0);
        list[k - 1] = result.points;
        sprintPoints.set(result.riderId, list);
      }
    }
  }

  const people = new Map<string, { name: string; league: string }>();
  for (const group of input.groups) for (const e of group.entrants) people.set(e.zwiftId, { name: e.name, league: group.league });
  const finishById = new Map(finish.map((row) => [row.zwiftId!, row]));
  const scoredById = new Map(scored.map((result) => [result.riderId, result]));

  const pens = new Map<string, LiveRow[]>();
  for (const [zwiftId, person] of people) {
    const result = scoredById.get(zwiftId);
    const finishRow = finishById.get(zwiftId);
    const sprintList = sprintPoints.get(zwiftId) ?? Array(sprintCount).fill(0);
    const finishPoints = input.discipline === "crit" ? (result?.finishPoints ?? 0) : (result?.points ?? 0);
    const row: LiveRow = {
      zwiftId,
      name: person.name,
      league: person.league,
      sprints: sprintList,
      finishPosition: result?.position ?? null,
      finishPoints,
      // Bij de puntenrace de som van wat er al verdiend is; de Crit Royale-regels
      // (zoals de nulregel) gelden pas in de definitieve uitslag.
      points: input.discipline === "crit" ? sprintList.reduce((sum, p) => sum + p, 0) + finishPoints : finishPoints,
      finished: finishRow?.status === "finished",
    };
    pens.set(person.league, [...(pens.get(person.league) ?? []), row]);
  }
  return [...pens].map(([league, list]) => ({
    league,
    rows: list.sort(
      (a, b) =>
        b.points - a.points ||
        (a.finishPosition ?? Number.MAX_SAFE_INTEGER) - (b.finishPosition ?? Number.MAX_SAFE_INTEGER) ||
        a.name.localeCompare(b.name, "nl"),
    ),
  }));
}
