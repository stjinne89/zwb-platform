// Hoe vaak een renner dit ZRL-seizoen voor welk subteam reed (wens eigenaar,
// 2026-11-30), voor de stand Gereden van de teamindeling.
//
// Bron per teamrace:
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

/** Gereden races voor één team; `wtrl` daarvan kwam uit de WTRL-uitslag. */
export type RacedCount = { races: number; wtrl: number };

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
 * Telt per renner per team de gereden races. `snapshots`: Zwift-event → de
 * Zwift-ID's met een plek. `wtrlTeamOf`: WTRL-teamnaam → team-id. De WTRL-uitslag
 * hoort bij de laatste ronde: een race uit een eerdere ronde, of een die na de
 * import pas startte, krijgt er niets uit. Puur.
 */
export function racedPerTeam({
  races,
  snapshots,
  wtrl,
  wtrlTeamOf,
}: {
  races: RacedRace[];
  snapshots: Map<string, string[]>;
  wtrl: RacedWtrlRace[];
  wtrlTeamOf: Map<string, string>;
}): RacedByRider {
  const perEvent = new Map<string, number>();
  for (const race of races) {
    if (race.zwiftEventId) perEvent.set(race.zwiftEventId, (perEvent.get(race.zwiftEventId) ?? 0) + 1);
  }
  const latest = [...races].sort((a, b) => b.startAt.localeCompare(a.startAt))[0];
  const latestRound = latest ? roundOfTitle(latest.title) : null;

  const out: RacedByRider = new Map();
  const add = (zwiftId: string, teamId: string, fromWtrl: boolean) => {
    const counts = out.get(zwiftId) ?? {};
    const count = (counts[teamId] ??= { races: 0, wtrl: 0 });
    count.races += 1;
    if (fromWtrl) count.wtrl += 1;
    out.set(zwiftId, counts);
  };

  for (const race of races) {
    const zwiftEventId = race.zwiftEventId;
    const snapshot = zwiftEventId && perEvent.get(zwiftEventId) === 1 ? snapshots.get(zwiftEventId) : undefined;
    if (snapshot) {
      for (const zwiftId of new Set(snapshot)) add(zwiftId, race.teamId, false);
      continue;
    }
    const riders = wtrlRiders(race, wtrl, wtrlTeamOf, latestRound);
    for (const zwiftId of riders) add(zwiftId, race.teamId, true);
  }
  return out;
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
