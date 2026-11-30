// Hoe vaak een renner dit ZRL-seizoen voor welk subteam reed (wens eigenaar,
// 2026-11-30), voor de stand Gereden van de teamindeling.
//
// Eerst wat WTRL zelf telt (0377): per renner op het WTRL-roster van het team
// de optredens deze ronde en in de eerdere rondes, uit de teamgegevens van het
// WTRL-script. De Race of Truth van ronde 1 telt WTRL niet. Races die na die
// import startten, komen erbij uit de eigen telling.
//
// De eigen telling, voor wie niet (meer) op het WTRL-roster staat, per teamrace:
// 1. De bevroren Zwift-uitslag (zrl_race_snapshots, 0197): wie in het
//    Zwift-event van het team een plek kreeg. Alleen als geen ander ZWB-team in
//    dat event reed, want Zwift zegt niet voor welk team iemand rijdt.
// 2. Anders de WTRL-uitslag (zrl_wtrl_results, 0363): de renners onder de
//    WTRL-naam van het team. Dat is alleen de ronde die het WTRL-script inlas.
// De opstelling telt niet: die zegt wie er stond, niet wie reed.

import { roundOfTitle } from "@/lib/teams/zrl-ranking";

export type RacedRace = {
  eventId: string;
  teamId: string;
  title: string;
  startAt: string;
  zwiftEventId: string | null;
};

export type RacedWtrlRace = {
  race: number;
  importedAt: string;
  teams: Array<{ name: string; zwiftEventId?: string | number | null; riders?: Array<{ zwiftId?: string | number | null }> }>;
};

/**
 * Gereden races voor één team. `wtrl`: het deel dat WTRL zelf telt; null als het
 * hele getal uit de eigen telling komt.
 */
export type RacedCount = { races: number; wtrl: number | null };

/** Per team de WTRL-optredens (0377): wanneer ingelezen, en per Zwift-ID het aantal. */
export type RacedOfficial = Map<string, { importedAt: string; riders: Map<string, number> }>;

/** Zwift-ID → team-id → telling. */
export type RacedByRider = Map<string, Record<string, RacedCount>>;

/** "ZRL 2026/27 · R2 · W1 · B1" → "2026/27". */
export function zrlSeasonOfTitle(title: string): string | null {
  return /\bZRL\s+(\d{4}\/\d{2})\b/.exec(title)?.[1] ?? null;
}

/** "… · W3 · …" → 3. */
function weekOfTitle(title: string): number | null {
  const match = /\bW(\d+)\b/.exec(title);
  return match ? Number(match[1]) : null;
}

const idOf = (value: string | number | null | undefined) => {
  const text = value == null ? "" : String(value).trim();
  return /^\d+$/.test(text) ? text : null;
};

/**
 * Telt per renner per team de gereden races. `official`: de WTRL-optredens per
 * team (0377); wie daar op het roster staat, krijgt dat aantal plus de eigen
 * telling van races na de import. `snapshots`: Zwift-event → de Zwift-ID's met
 * een plek. `wtrlTeamOf`: WTRL-teamnaam → team-id. De WTRL-uitslag hoort bij de
 * laatste ronde: een race uit een eerdere ronde, of een die na de import pas
 * startte, krijgt er niets uit. Puur.
 */
export function racedPerTeam({
  races,
  snapshots,
  wtrl,
  wtrlTeamOf,
  official = new Map(),
}: {
  races: RacedRace[];
  snapshots: Map<string, string[]>;
  wtrl: RacedWtrlRace[];
  wtrlTeamOf: Map<string, string>;
  official?: RacedOfficial;
}): RacedByRider {
  const own = ownCounts(races, snapshots, wtrl, wtrlTeamOf);
  const out: RacedByRider = new Map();
  const set = (zwiftId: string, teamId: string, count: RacedCount) => {
    const counts = out.get(zwiftId) ?? {};
    counts[teamId] = count;
    out.set(zwiftId, counts);
  };
  for (const [zwiftId, perTeam] of own.all) {
    for (const [teamId, races] of Object.entries(perTeam)) {
      if (!official.get(teamId)?.riders.has(zwiftId)) set(zwiftId, teamId, { races, wtrl: null });
    }
  }
  for (const [teamId, team] of official) {
    for (const [zwiftId, appearances] of team.riders) {
      const later = own.after(zwiftId, teamId, team.importedAt);
      set(zwiftId, teamId, { races: appearances + later, wtrl: appearances });
    }
  }
  return out;
}

/** De eigen telling: per renner per team, en hoeveel daarvan na een tijdstip startten. */
function ownCounts(
  races: RacedRace[],
  snapshots: Map<string, string[]>,
  wtrl: RacedWtrlRace[],
  wtrlTeamOf: Map<string, string>,
) {
  const perEvent = new Map<string, number>();
  for (const race of races) {
    if (race.zwiftEventId) perEvent.set(race.zwiftEventId, (perEvent.get(race.zwiftEventId) ?? 0) + 1);
  }
  const latest = [...races].sort((a, b) => b.startAt.localeCompare(a.startAt))[0];
  const latestRound = latest ? roundOfTitle(latest.title) : null;

  const all = new Map<string, Record<string, number>>();
  // Zwift-ID → team-id → starttijden van de gereden races.
  const startsOf = new Map<string, Record<string, string[]>>();
  const add = (zwiftId: string, race: RacedRace) => {
    const counts = all.get(zwiftId) ?? {};
    counts[race.teamId] = (counts[race.teamId] ?? 0) + 1;
    all.set(zwiftId, counts);
    const starts = startsOf.get(zwiftId) ?? {};
    (starts[race.teamId] ??= []).push(race.startAt);
    startsOf.set(zwiftId, starts);
  };

  for (const race of races) {
    const zwiftEventId = race.zwiftEventId;
    const snapshot = zwiftEventId && perEvent.get(zwiftEventId) === 1 ? snapshots.get(zwiftEventId) : undefined;
    const riders = snapshot ? new Set(snapshot) : wtrlRiders(race, wtrl, wtrlTeamOf, latestRound);
    for (const zwiftId of riders) add(zwiftId, race);
  }
  const after = (zwiftId: string, teamId: string, at: string) =>
    (startsOf.get(zwiftId)?.[teamId] ?? []).filter((startAt) => Date.parse(startAt) > Date.parse(at)).length;
  return { all, after };
}

function wtrlRiders(
  race: RacedRace,
  wtrl: RacedWtrlRace[],
  wtrlTeamOf: Map<string, string>,
  latestRound: string | null,
): Set<string> {
  const week = weekOfTitle(race.title);
  const inLatestRound = latestRound != null && roundOfTitle(race.title) === latestRound;
  const found = new Set<string>();
  for (const result of wtrl) {
    for (const team of result.teams) {
      if (wtrlTeamOf.get(team.name) !== race.teamId) continue;
      const teamEvent = idOf(team.zwiftEventId);
      const matches =
        teamEvent && race.zwiftEventId
          ? teamEvent === race.zwiftEventId
          : inLatestRound && week === result.race && race.startAt <= result.importedAt;
      if (!matches) continue;
      for (const rider of team.riders ?? []) {
        const zwiftId = idOf(rider.zwiftId);
        if (zwiftId) found.add(zwiftId);
      }
    }
  }
  return found;
}
