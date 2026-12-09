import "server-only";

// Het voorprogramma van een stream laden (preshow.ts). Bij een onderlinge
// wedstrijd de geloot renners; bij een ladderrace beide ploegen uit de
// aanmeldingen bij Zwift (de live ladderstand); bij de ZRL ons team en de
// verwachting van de racepagina. Foto alleen van leden, en niet
// als ze hun avatar verbergen; vermogen van ZwiftRacing en intervals.icu.

import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClub } from "@/lib/club";
import { LADDER_POINTS, routeRatings } from "@/lib/club-ladder/briefing";
import type { LadderLiveView } from "@/lib/club-ladder/live-load";
import { zwiftRouteDemand } from "@/lib/club-ladder/routes";
import { friendlyPoints, type DrawPower, type TeamDraw } from "@/lib/team-draw/draw";
import { loadDrawAvatars, loadRiderPower } from "@/lib/team-draw/load";
import { loadZrlExpectedResult } from "@/lib/race-briefing/load";
import { preshowForecast, preshowTeamRows, type LadderPreshow, type PreshowForecast, type PreshowRider, type ZrlPreshow } from "./preshow";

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

/**
 * De verwachte uitslag van een onderlinge wedstrijd voor de racepagina, ook
 * vóór de loting (team null): dezelfde rekensom als het voorprogramma. Na de
 * loting laat de stand per team zien of de loting eerlijk uitpakt (eigenaar
 * 2026-12-08: "check daarmee of een loting fair is").
 */
export async function loadDrawForecast(
  admin: Admin,
  draw: TeamDraw,
  routeId: number | null,
  laps: number | null,
): Promise<PreshowForecast | null> {
  if (draw.riders.length < 2) return null;
  const power = await loadRiderPower(
    admin,
    draw.riders.map((rider) => ({ key: rider.profileId, zwiftId: rider.zwiftId, profileId: rider.roster ? null : rider.profileId })),
  );
  const ratings = ratingsFor(
    draw.riders.map((rider) => ({ key: rider.profileId, zwiftId: rider.zwiftId, power: power[rider.profileId] ?? null })),
    routeId,
    laps,
  );
  return preshowForecast(
    draw.riders.map((rider) => ({ key: rider.profileId, name: rider.name, team: draw.drawnAt ? rider.team : null })),
    ratings,
    friendlyPoints(draw.riders.length),
  );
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
): Promise<LadderPreshow | null> {
  const { draw, ladder } = input;
  if (draw?.drawnAt) {
    const drawn = draw.riders.filter((rider) => rider.team);
    if (drawn.length === 0) return null;
    const [avatars, power] = await Promise.all([
      loadDrawAvatars(admin, drawn.filter((rider) => !rider.roster).map((rider) => rider.profileId)),
      loadRiderPower(admin, drawn.map((rider) => ({ key: rider.profileId, zwiftId: rider.zwiftId, profileId: rider.roster ? null : rider.profileId }))),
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
      kind: "ladder",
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
    kind: "ladder",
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

/** De zMAP van WTRL per Zwift-ID (de ZRL-teamgegevens); de hoogste als iemand in meer teams staat. */
async function wtrlZmap(admin: Admin, zwiftIds: string[]): Promise<Map<string, number>> {
  if (zwiftIds.length === 0) return new Map();
  const { data } = await admin.from("wtrl_team_riders").select("zwift_id, zmap_wkg").in("zwift_id", zwiftIds);
  const out = new Map<string, number>();
  for (const row of (data ?? []) as Array<{ zwift_id: string; zmap_wkg: number | string | null }>) {
    const value = Number(row.zmap_wkg);
    if (Number.isFinite(value) && value > 0 && value > (out.get(row.zwift_id) ?? 0)) out.set(row.zwift_id, Math.round(value * 100) / 100);
  }
  return out;
}

type ZrlPreshowData = Omit<ZrlPreshow, "startAt" | "thumbnail">;

async function buildZrlPreshow(eventId: string): Promise<ZrlPreshowData | null> {
  const expected = await loadZrlExpectedResult(eventId);
  const projection = expected?.projection;
  if (!expected || !projection || projection.order.length === 0) return null;
  const admin = createAdminClient();
  const ownField = projection.order.filter((rider) => rider.own);
  if (ownField.length === 0) return null;
  const ownIds = ownField.map((rider) => String(rider.zwiftId));
  const [{ data: profileRows }, zmap] = await Promise.all([
    admin.from("profiles").select("id, zwift_id").eq("is_test", false).in("zwift_id", ownIds),
    wtrlZmap(admin, ownIds),
  ]);
  const profileOf = new Map(
    ((profileRows ?? []) as Array<{ id: string; zwift_id: string | null }>).map((row) => [row.zwift_id?.trim() ?? "", row.id]),
  );
  const listed = ownField.map((rider) => ({ key: String(rider.zwiftId), zwiftId: String(rider.zwiftId), profileId: profileOf.get(String(rider.zwiftId)) ?? null }));
  const [avatars, power] = await Promise.all([
    loadDrawAvatars(admin, listed.map((rider) => rider.profileId).filter((id): id is string => Boolean(id))),
    loadRiderPower(admin, listed),
  ]);
  const avatarOf = (zwiftId: number) => {
    const profileId = profileOf.get(String(zwiftId));
    return profileId ? (avatars[profileId] ?? null) : null;
  };
  const ownTeamKey = projection.teams.find((team) => team.own)?.team ?? ownField[0].team;
  const label = (key: string | null) => (key ? (expected.teamLabels[key] ?? key) : null);
  const ttt = expected.format === "ttt";
  return {
    kind: "zrl",
    label: "ZRL",
    team: label(ownTeamKey) ?? "ZWB",
    riders: ownField.map((rider) => ({
      key: String(rider.zwiftId),
      name: rider.name,
      team: "a",
      zmap: zmap.get(String(rider.zwiftId)) ?? null,
      avatar: avatarOf(rider.zwiftId),
      power: power[String(rider.zwiftId)] ?? null,
      pot: null,
    })),
    ttt,
    basis: projection.basis,
    top:
      ttt || projection.basis === null
        ? []
        : projection.order.slice(0, 5).map((rider, index) => ({
            key: String(rider.zwiftId),
            name: rider.name,
            team: label(rider.team),
            own: rider.own,
            place: index + 1,
            avatar: rider.own ? avatarOf(rider.zwiftId) : null,
          })),
    teams: preshowTeamRows(
      projection.teams.map((team, index) => ({
        key: team.team,
        name: label(team.team) ?? team.team,
        own: team.own,
        place: index + 1,
        starters: team.starters,
        points: team.points,
        strength: team.strength ? Math.round(team.strength.wkg * 100) / 100 : null,
      })),
    ),
  };
}

/**
 * De verwachting haalt startlijst, ZwiftRacing en de ronde op; de overlay
 * ververst elke 15 seconden, dus een minuut bewaard.
 */
const cachedZrlPreshow = unstable_cache(buildZrlPreshow, ["stream-preshow-zrl", "v1"], { revalidate: 60 });

/** "A2" → "ZWB A2": de eigen ploeg heet in de database vaak alleen naar zijn divisie. */
export function withClubName(team: string, shortName: string): string {
  return !shortName || team.toLowerCase().includes(shortName.toLowerCase()) ? team : `${shortName} ${team}`;
}

export async function loadZrlPreshow(input: { eventId: string; startAt: number; thumbnail: string }): Promise<ZrlPreshow | null> {
  const data = await cachedZrlPreshow(input.eventId);
  if (!data) return null;
  const { texts } = await getClub();
  const team = withClubName(data.team, texts.shortName);
  return {
    ...data,
    team,
    top: data.top.map((rider) => (rider.own ? { ...rider, team } : rider)),
    teams: data.teams.map((row) => (row.own ? { ...row, name: team } : row)),
    startAt: input.startAt,
    thumbnail: input.thumbnail,
  };
}
