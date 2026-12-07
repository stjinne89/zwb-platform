import "server-only";

// Het voorprogramma van een stream laden (preshow.ts). Bij een onderlinge
// wedstrijd de geloot renners; bij een ladderrace beide ploegen uit de
// aanmeldingen bij Zwift (de live ladderstand). Foto alleen van leden, en niet
// als ze hun avatar verbergen; vermogen van ZwiftRacing en intervals.icu.

import { createAdminClient } from "@/lib/supabase/admin";
import { LADDER_POINTS, routeRatings } from "@/lib/club-ladder/briefing";
import type { LadderLiveView } from "@/lib/club-ladder/live-load";
import { zwiftRouteDemand } from "@/lib/club-ladder/routes";
import { friendlyPoints, type DrawPower, type TeamDraw } from "@/lib/team-draw/draw";
import { loadDrawAvatars, loadRiderPower } from "@/lib/team-draw/load";
import { preshowForecast, type Preshow, type PreshowRider } from "./preshow";

type Admin = ReturnType<typeof createAdminClient>;

/** Sterkte op dit parcours per renner, zoals het racebriefje van de ladder (zonder vELO). */
function ratingsFor(riders: Array<{ key: string; zwiftId: string; power: DrawPower | null }>, routeId: number | null, laps: number | null) {
  const weights = routeId ? (zwiftRouteDemand(routeId, laps ?? 1)?.weights ?? null) : null;
  const byZwiftId = routeRatings(
    riders.map((rider) => ({
      zwiftId: Number(rider.zwiftId),
      wkg: rider.power ? { s15: rider.power.s15, m1: rider.power.m1, m5: rider.power.m5, m20: rider.power.m20 } : null,
    })),
    weights,
  );
  return new Map(riders.map((rider) => [rider.key, byZwiftId.get(Number(rider.zwiftId)) ?? null]));
}

export async function loadPreshow(
  admin: Admin,
  input: {
    startAt: number;
    thumbnail: string;
    routeId: number | null;
    laps: number | null;
    /** Een getrokken loting: de onderlinge wedstrijd. */
    draw: TeamDraw | null;
    /** De live ladderstand, voor een ladderrace. */
    ladder: LadderLiveView | null;
  },
): Promise<Preshow | null> {
  const { draw, ladder } = input;
  if (draw?.drawnAt) {
    const drawn = draw.riders.filter((rider) => rider.team);
    if (drawn.length === 0) return null;
    const [avatars, power] = await Promise.all([
      loadDrawAvatars(admin, drawn.map((rider) => rider.profileId)),
      loadRiderPower(admin, drawn.map((rider) => ({ key: rider.profileId, zwiftId: rider.zwiftId, profileId: rider.profileId }))),
    ]);
    const riders: PreshowRider[] = drawn.map((rider) => ({
      key: rider.profileId,
      name: rider.name,
      team: rider.team!,
      zmap: rider.zmap,
      avatar: avatars[rider.profileId] ?? null,
      power: power[rider.profileId] ?? null,
      pot: rider.pot,
    }));
    const ratings = ratingsFor(
      riders.map((rider, i) => ({ key: rider.key, zwiftId: drawn[i].zwiftId, power: rider.power })),
      input.routeId,
      input.laps,
    );
    return {
      startAt: input.startAt,
      teamA: draw.teamA,
      teamB: draw.teamB,
      label: "Friendly",
      draw: true,
      riders,
      forecast: preshowForecast(riders, ratings, friendlyPoints(riders.length)),
      thumbnail: input.thumbnail,
    };
  }

  if (!ladder || ladder.riders.length === 0) return null;
  const listed = ladder.riders.map((rider) => ({
    key: String(rider.zwiftId),
    zwiftId: String(rider.zwiftId),
    name: rider.name,
    team: rider.own ? ("a" as const) : ("b" as const),
    profileId: rider.own ? (ladder.profiles[String(rider.zwiftId)] ?? null) : null,
  }));
  const [avatars, power] = await Promise.all([
    loadDrawAvatars(admin, listed.map((rider) => rider.profileId).filter((id): id is string => Boolean(id))),
    loadRiderPower(admin, listed),
  ]);
  const ratings = ratingsFor(
    listed.map((rider) => ({ key: rider.key, zwiftId: rider.zwiftId, power: power[rider.key] ?? null })),
    input.routeId,
    input.laps,
  );
  // Per ploeg, de sterkste eerst.
  const riders: PreshowRider[] = listed
    .map((rider) => ({
      key: rider.key,
      name: rider.name,
      team: rider.team,
      zmap: null,
      avatar: rider.profileId ? (avatars[rider.profileId] ?? null) : null,
      power: power[rider.key] ?? null,
      pot: null,
    }))
    .sort((a, b) => a.team.localeCompare(b.team) || (ratings.get(b.key) ?? -1) - (ratings.get(a.key) ?? -1));
  return {
    startAt: input.startAt,
    teamA: ladder.ours,
    teamB: ladder.theirs,
    label: "Club Ladder",
    draw: false,
    riders,
    forecast: preshowForecast(riders, ratings, LADDER_POINTS),
    thumbnail: input.thumbnail,
  };
}
