import { NextResponse } from "next/server";
import { loadZrlLiveForZwift } from "@/lib/zrl-live/snapshot";
import { standingLabel } from "@/lib/zrl-live/scoring";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadLadderLive } from "@/lib/club-ladder/live-load";
import { ladderSauceJson } from "@/lib/club-ladder/live-sauce";
import { loadChampionshipLive } from "@/lib/omnium/championship-live";
import { leagueMapSchemaFor } from "@/lib/omnium/zwift-mapping";
import { seasonLeagues } from "@/lib/omnium/kinds";

// Live ZRL-stand als JSON voor de Sauce for Zwift-mod (sauce-mod/zwb-zrl-live).
// De mod kent het Zwift-event en de subgroep van de renner in beeld. Dezelfde
// gegevens als de publieke pagina /live/zrl/[eventId], daarom CORS voor iedereen:
// de mod draait op de lokale Sauce-webserver, niet op ons domein.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store, max-age=0",
};

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ zwiftEventId: string; subgroupId: string }> },
) {
  const { zwiftEventId, subgroupId } = await params;
  const outcome = await loadZrlLiveForZwift(zwiftEventId, subgroupId);
  // Geen ZRL-race: misschien een ladderrace (2026-12-03, de Advent-race met segmentpunten).
  if (outcome.status === "not-found") {
    const ladder = await ladderForZwift(zwiftEventId);
    if (ladder) return NextResponse.json(ladder, { headers: CORS });
    // Of een onderdeel van het clubkampioenschap (0389).
    const championship = await championshipForZwift(zwiftEventId, subgroupId);
    if (championship) return NextResponse.json(championship, { headers: CORS });
  }
  if (outcome.status !== "ok") {
    return NextResponse.json(
      { status: outcome.status },
      { status: outcome.status === "error" ? 502 : 404, headers: CORS },
    );
  }

  const { view } = outcome;
  const { score } = view;
  const label = (team: string | null) => (team ? view.teamLabels[team] ?? team : null);
  // Puntenrace: FAL op de laatste boog. Scratch: de doorkomst daar.
  const lastPass =
    score.format === "ttt" ? undefined : [...score.passes].reverse().find((pass) => pass.crossings.length > 0);
  const nameById = new Map(view.entrants.map((rider) => [rider.athleteId, rider.name]));

  return NextResponse.json(
    {
      status: "ok",
      title: view.event.title,
      liveUrl: `/live/zrl/${view.event.id}`,
      subgroup: view.subgroupLabel,
      startAt: view.startAt,
      fetchedAt: view.fetchedAt,
      format: score.format,
      final: score.final,
      /** Scratch, voorlopig: "na Epic KOM" of "na de finish". */
      standing: standingLabel(score.standing),
      starters: score.starters,
      ownTeam: label(view.ownTeam),
      teams: score.teams.map((team) => ({
        rank: team.rank,
        team: label(team.team),
        riders: team.riders,
        total: team.total,
        finishers: team.finishers,
        /** TTT: tijd van de vierde renner in ms. */
        time: team.time,
        league: team.league,
        own: team.team === view.ownTeam,
      })),
      riders: score.riders.map((rider) => ({
        id: rider.athleteId,
        name: rider.name,
        team: label(rider.team),
        fal: rider.fal,
        fts: rider.fts,
        fin: rider.fin + rider.podium,
        total: rider.total,
        time: rider.time,
        void: rider.void,
      })),
      /** TTT: per segment de achterstand op de snelste ploeg in ms. */
      splits: score.splits
        .filter((split) => split.teams.length > 0)
        .map((split) => ({
          name: split.name,
          lap: split.lap,
          teams: split.teams.map((team) => ({
            team: label(team.team),
            gap: team.gap,
            own: team.team === view.ownTeam,
          })),
        })),
      lastPass: lastPass && {
        name: lastPass.name,
        lap: lastPass.lap,
        top: lastPass.crossings.slice(0, 3).map((c, i) => ({
          id: c.athleteId,
          name: nameById.get(c.athleteId) ?? String(c.athleteId),
          fal: c.fal,
          /** Plek bij de doorkomst. */
          place: i + 1,
        })),
      },
    },
    { headers: CORS },
  );
}

/**
 * De live ladderstand voor de mod; null als dit Zwift-event geen ladderrace van
 * ons is. Een onderlinge wedstrijd met geloot teams (0387) telt ook.
 */
async function ladderForZwift(zwiftEventId: string) {
  if (!/^\d+$/.test(zwiftEventId)) return null;
  const admin = createAdminClient();
  const { data: ladderEvent } = await admin
    .from("events")
    .select("id")
    .eq("type", "ladder")
    .eq("zwift_event_id", zwiftEventId)
    .not("team_id", "is", null)
    .limit(1)
    .maybeSingle();
  const { data: drawEvent } = ladderEvent
    ? { data: null }
    : await admin
        .from("event_team_draws")
        .select("event_id, events!inner(zwift_event_id)")
        .eq("events.zwift_event_id", zwiftEventId)
        .not("drawn_at", "is", null)
        .limit(1)
        .maybeSingle();
  const event = ladderEvent ?? (drawEvent ? { id: drawEvent.event_id as string } : null);
  if (!event) return null;
  const outcome = await loadLadderLive(event.id as string);
  if (outcome.status === "ok") {
    const { view } = outcome;
    return ladderSauceJson({
      eventId: view.event.id,
      title: view.event.title,
      ours: view.ours,
      theirs: view.theirs,
      startAt: view.event.startAt,
      fetchedAt: view.fetchedAt,
      live: view.live,
      friendly: view.friendly,
    });
  }
  // Vóór het livevenster: de mod toont "Start 19:00" en "Nog geen punten".
  if (outcome.status === "waiting") {
    return ladderSauceJson({
      eventId: outcome.event.id,
      title: outcome.event.title,
      ours: "",
      theirs: "",
      startAt: outcome.event.startAt,
      fetchedAt: Date.now(),
      live: { starters: 0, finished: 0, final: false, checkpoints: [], current: null },
      friendly: !ladderEvent,
    });
  }
  return null;
}

/**
 * De live stand van het clubkampioenschap voor de mod, in de vorm van de
 * ZRL-stand zonder teams: alleen de pen van de renner in beeld. Null als dit
 * Zwift-event geen gepubliceerd onderdeel van het kampioenschap is.
 */
async function championshipForZwift(zwiftEventId: string, subgroupId: string) {
  if (!/^\d+$/.test(zwiftEventId)) return null;
  const admin = createAdminClient();
  const { data: part } = await admin
    .from("omnium_edition_events")
    .select("id, subgroup_leagues, omnium_editions!inner(published_at, omnium_seasons!inner(kind, leagues))")
    .eq("zwift_event_id", zwiftEventId)
    .eq("omnium_editions.omnium_seasons.kind", "clubkampioenschap")
    .not("omnium_editions.published_at", "is", null)
    .in("discipline", ["scratch", "crit"])
    .limit(1)
    .maybeSingle();
  if (!part) return null;
  type Season = { kind: string; leagues: string[] | null };
  type Edition = { omnium_seasons: Season | Season[] };
  const edition = (part as unknown as { omnium_editions: Edition | Edition[] }).omnium_editions;
  const seasonRow = (Array.isArray(edition) ? edition[0] : edition)?.omnium_seasons;
  const season = Array.isArray(seasonRow) ? seasonRow[0] : seasonRow;
  const map = leagueMapSchemaFor(seasonLeagues(season ?? { kind: "clubkampioenschap" })).safeParse(part.subgroup_leagues);
  const league = map.success ? map.data[subgroupId] : undefined;
  if (!league) return null;
  const live = await loadChampionshipLive(admin, part.id as string).catch(() => null);
  if (!live || live.status !== "ok") return null;
  const pen = live.pens.find((row) => row.league === league);
  const riders = pen?.rows ?? [];
  return {
    status: "ok",
    title: `${live.part.title} · pen ${league}`,
    liveUrl: "/clubkampioenschap",
    subgroup: league,
    startAt: null,
    fetchedAt: live.fetchedAt,
    format: live.part.discipline === "crit" ? "points" : "scratch",
    final: false,
    standing: null,
    starters: riders.length,
    ownTeam: null,
    teams: [],
    riders: riders.map((rider) => {
      const sprintPoints = rider.sprints.reduce((sum, points) => sum + points, 0);
      return {
        id: Number(rider.zwiftId),
        name: rider.name,
        team: null,
        fal: sprintPoints,
        fts: 0,
        fin: rider.finishPoints,
        total: rider.points,
        time: null,
        void: false,
      };
    }),
    splits: [],
    lastPass: null,
  };
}
