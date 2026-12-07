// De live ladderstand in het formaat van de Sauce-mod ZWB ZRL Live
// (sauce-mod/zwb-zrl-live), zodat de mod een ladderrace toont zonder dat iemand
// hem opnieuw installeert. Het endpoint /api/live/zrl/[zwiftEventId]/[subgroupId]
// valt hierop terug als het Zwift-event geen ZRL-race is (2026-12-03).
// Puur: geen I/O.

import type { LadderLive } from "./live";

export type LadderSauceInput = {
  eventId: string;
  title: string;
  ours: string;
  theirs: string;
  startAt: number;
  fetchedAt: number;
  live: LadderLive;
  /**
   * Onderlinge wedstrijd met geloot teams (0387): beide ploegen zijn van ons,
   * dus geen "eigen" ploeg; de mod licht dan de ploeg van de renner in beeld op.
   */
  friendly?: boolean;
};

/** Hetzelfde JSON als de ZRL-stand; de mod rekent niets zelf. */
export function ladderSauceJson(input: LadderSauceInput) {
  const { live } = input;
  const current = live.current;

  // Segmentpunten per renner over alle punten tot nu toe, naar soort.
  const fal = new Map<number, number>();
  const fts = new Map<number, number>();
  for (const checkpoint of live.checkpoints) {
    const kind = checkpoint.bonus?.kind;
    const target = kind === "fal" ? fal : kind === "fts" ? fts : null;
    if (!target) continue;
    for (const place of checkpoint.places) {
      if (place.bonus > 0) target.set(place.zwiftId, (target.get(place.zwiftId) ?? 0) + place.bonus);
    }
  }

  const riders = (current?.places ?? []).map((place) => {
    const falPoints = fal.get(place.zwiftId) ?? 0;
    const ftsPoints = fts.get(place.zwiftId) ?? 0;
    return {
      id: place.zwiftId,
      name: place.name,
      team: place.own ? input.ours : input.theirs,
      fal: falPoints,
      fts: ftsPoints,
      fin: place.points,
      total: place.points + falPoints + ftsPoints,
      time: null,
      void: false,
    };
  });

  const score = current?.score ?? null;
  const teams = score
    ? [
        { team: input.ours, total: score.ours, own: true },
        { team: input.theirs, total: score.theirs, own: false },
      ]
    : [];
  // De winnaar bovenaan, zoals de stream-overlay.
  if (score && !(score.win ?? score.ours >= score.theirs)) teams.reverse();

  return {
    status: "ok" as const,
    title: input.title,
    liveUrl: `/events/${input.eventId}/live`,
    // De mod zet hier "ZRL · " voor.
    subgroup: input.friendly ? "Friendly" : "Ladder",
    startAt: input.startAt,
    fetchedAt: input.fetchedAt,
    format: "points" as const,
    final: live.final,
    standing: current ? (current.kind === "finish" ? "na de finish" : `na ${current.name}`) : null,
    starters: live.starters,
    ownTeam: input.friendly ? null : input.ours,
    teams: teams.map((team, i) => ({
      rank: i + 1,
      team: team.team,
      riders: riders.filter((rider) => rider.team === team.team).length,
      total: team.total,
      finishers: null,
      time: null,
      league: null,
      own: !input.friendly && team.own,
    })),
    riders,
    splits: [],
    lastPass: current
      ? {
          name: current.bonus?.label ?? current.name,
          lap: 1,
          top: current.places
            .filter((place) => place.gapMs !== null)
            .slice(0, 3)
            .map((place, i) => ({ id: place.zwiftId, name: place.name, fal: i + 1, place: i + 1 })),
        }
      : null,
  };
}
