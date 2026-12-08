// Onderlinge tijden van een ZRL-raceweek (wens eigenaar, 2026-12-08): alle
// ZWB'ers die dezelfde route reden, in één ranglijst met de tussentijd bij elk
// segment onderweg en de eindtijd. Teams rijden in verschillende Zwift-events en
// divisies, maar op dezelfde route zijn de tijden onderling te vergelijken.
//
// Bron: de bevroren Zwift-data per teamrace (zrl_race_snapshots, migr. 0197),
// dus geen Zwift-aanroepen. Een tussentijd is het moment van de segmentpassage
// min de eigen start (finishmoment min rittijd). Puur, zodat het te testen is.

import type { Passage } from "@/lib/zrl-live/scoring";
import { routeSegments } from "@/lib/zwift/route-segments";
import type { ClubSplitRow } from "./club-splits-view";

export type { ClubSplitRow };

/** Zo lang na de eigen finish telt een passage nog mee (zoals FINISH_MARGIN_MS in snapshot.ts). */
const FINISH_MARGIN_MS = 10 * 1000;

/** Een segment dat op de finish ligt, geeft dezelfde tijd als de finish: die kolom vervalt. */
const SAME_AS_FINISH_S = 3;

type SnapshotResult = {
  profileId: number | string;
  durationMs: number | null;
  finishedAt?: number | null;
};

export type SplitRaceData = {
  subgroups: Array<{
    label: string;
    startAt: number;
    routeId: string | null;
    laps: number;
    results: SnapshotResult[];
  }>;
  passages: Passage[];
};

export type SplitRace = {
  zwiftEventId: string;
  /** De ZWB-teams die in dit Zwift-event reden (soms meer dan één). */
  teams: Array<{ id: string; name: string }>;
  data: SplitRaceData;
};

export type SplitMember = { profileId: string; name: string };

export type ClubSplitColumn = { name: string };

export type ClubSplitTable = {
  key: string;
  routeId: string;
  laps: number;
  columns: ClubSplitColumn[];
  /** Op eindtijd. */
  rows: ClubSplitRow[];
};

/**
 * Het team van een renner in een Zwift-event. Reden er meer ZWB-teams in, dan
 * eerst de opstelling, dan het teamlidmaatschap, dan de categorie (A2 in groep A).
 */
function pickTeam(
  teams: SplitRace["teams"],
  profileId: string,
  label: string,
  lineupTeams: ReadonlyMap<string, readonly string[]>,
  memberTeams: ReadonlyMap<string, readonly string[]>,
): string | null {
  if (teams.length <= 1) return teams[0]?.name ?? null;
  for (const source of [lineupTeams, memberTeams]) {
    const ids = new Set(source.get(profileId) ?? []);
    const hits = teams.filter((team) => ids.has(team.id));
    if (hits.length === 1) return hits[0].name;
  }
  const byLabel = teams.filter((team) => label && team.name.toUpperCase().startsWith(label.toUpperCase()));
  return byLabel.length === 1 ? byLabel[0].name : null;
}

export function clubSplitTables({
  races,
  members,
  lineupTeams = new Map(),
  memberTeams = new Map(),
}: {
  races: SplitRace[];
  /** Zwift-ID → lid. */
  members: ReadonlyMap<string, SplitMember>;
  /** Profiel-ID → team-id's uit de opstelling van de raceweek. */
  lineupTeams?: ReadonlyMap<string, readonly string[]>;
  /** Profiel-ID → team-id's waar het lid in zit. */
  memberTeams?: ReadonlyMap<string, readonly string[]>;
}): ClubSplitTable[] {
  const tables = new Map<string, ClubSplitTable>();
  // Per tabel: welk segment elke kolom is, en de hoeveelste passage (bij meer ronden).
  const refsOf = new Map<string, Array<{ segmentId: string; occurrence: number }>>();
  const seen = new Set<string>();

  for (const race of races) {
    const passagesOf = new Map<string, Passage[]>();
    for (const passage of race.data.passages ?? []) {
      const key = `${passage.athleteId}:${passage.segmentId}`;
      const list = passagesOf.get(key) ?? [];
      list.push(passage);
      passagesOf.set(key, list);
    }
    for (const list of passagesOf.values()) list.sort((a, b) => a.ts - b.ts);

    for (const subgroup of race.data.subgroups ?? []) {
      if (!subgroup.routeId) continue;
      const laps = Math.max(1, Number(subgroup.laps) || 1);
      const key = `${subgroup.routeId}:${laps}`;
      let table = tables.get(key);
      if (!table) {
        const segments = routeSegments(subgroup.routeId, laps) ?? [];
        const count = new Map<string, number>();
        const refs = segments.map((segment) => {
          const occurrence = count.get(segment.segmentId) ?? 0;
          count.set(segment.segmentId, occurrence + 1);
          return { segmentId: segment.segmentId, occurrence };
        });
        const total = (id: string) => segments.filter((segment) => segment.segmentId === id).length;
        table = {
          key,
          routeId: subgroup.routeId,
          laps,
          columns: segments.map((segment, index) => ({
            name: total(segment.segmentId) > 1 ? `${segment.name} (${refs[index].occurrence + 1})` : segment.name,
          })),
          rows: [],
        };
        tables.set(key, table);
        refsOf.set(key, refs);
      }

      for (const result of subgroup.results ?? []) {
        const zwiftId = String(result.profileId);
        const member = members.get(zwiftId);
        if (!member || !result.durationMs || result.durationMs <= 0 || seen.has(zwiftId)) continue;
        seen.add(zwiftId);
        const finishedAt = result.finishedAt ?? null;
        const start = finishedAt != null ? finishedAt - result.durationMs : null;
        const splits = (refsOf.get(key) ?? []).map(({ segmentId, occurrence }) => {
          if (start == null || finishedAt == null) return null;
          const inRace = (passagesOf.get(`${zwiftId}:${segmentId}`) ?? []).filter(
            (passage) => passage.ts >= start && passage.ts <= finishedAt + FINISH_MARGIN_MS,
          );
          const passage = inRace[occurrence];
          return passage ? Math.min(passage.ts - start, result.durationMs!) / 1000 : null;
        });
        table.rows.push({
          zwiftId,
          profileId: member.profileId,
          name: member.name,
          team: pickTeam(race.teams, member.profileId, subgroup.label, lineupTeams, memberTeams),
          splits,
          finish: result.durationMs / 1000,
        });
      }
    }
  }

  return [...tables.values()]
    .filter((table) => table.rows.length > 0)
    .map((table) => {
      // Alleen kolommen met tijden die niet gelijk zijn aan de finish.
      const keep = table.columns.map((_, index) => {
        const values = table.rows.map((row) => ({ split: row.splits[index], finish: row.finish }));
        const present = values.filter((value) => value.split != null);
        return present.length > 0 && present.some((value) => value.finish - value.split! > SAME_AS_FINISH_S);
      });
      return {
        ...table,
        columns: table.columns.filter((_, index) => keep[index]),
        rows: table.rows
          .map((row) => ({ ...row, splits: row.splits.filter((_, index) => keep[index]) }))
          .sort((a, b) => a.finish - b.finish || a.name.localeCompare(b.name, "nl")),
      };
    })
    .sort((a, b) => b.rows.length - a.rows.length);
}
