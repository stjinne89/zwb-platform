import "server-only";

// Laden voor ZWBeter racen: welke races een lid mag zien, de analyse van de
// ploeg uit Zwift, en de eigen rit uit intervals.icu.
//
// Wie wat ziet (eigenaar, 2026-10-15): een lid alleen zijn eigen races (in de
// opstelling, of met de eigen Zwift-ID in de uitslag van het team); een captain
// alle races van de teams waar hij captain of co-captain is, ook de subteams
// van een hoofdteam; wie uitslagen of rosters beheert alles. De ploeganalyse
// toont alleen Zwift-data. De eigen rit leest met de sleutel van het lid zelf en
// is alleen voor dat lid.

import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CurrentUserAccess } from "@/lib/auth/permissions";
import {
  fetchIntervalsActivities,
  fetchIntervalsActivityStreams,
  fetchIntervalsEventById,
  fetchIntervalsPowerCurve,
  fetchIntervalsWellnessBetween,
} from "@/lib/intervals/client";
import { loadZrlLive, loadZwiftRaceData, raceSettled, type RaceData, type ZrlLiveView } from "@/lib/zrl-live/snapshot";
import { analysePersonalRace, raceKindOf, type PersonalRace, type RaceKind } from "@/lib/zrl-analysis/personal";
import { loadFrrStandingRows } from "@/lib/frr/zwb-standings";
import { analyseRace, segmentKind, type RaceAnalysis, type RiderAnalysis } from "@/lib/zrl-analysis/race";
import { analyseRide, type RideAnalysis, type RideAnchor } from "@/lib/zrl-analysis/ride";
import { climbHistory, rideContext, type ClimbEffortRow, type ClimbHistory, type RideContext } from "@/lib/zrl-analysis/ride-context";
import {
  ownAdvice,
  personalAdvice,
  riderRaceAdvice,
  storyAdvice,
  strengthAdvice,
  teamAdvice,
  tttPlanAdvice,
  type Advice,
  type PlanRider,
} from "@/lib/zrl-analysis/advice";
import {
  compareSegments,
  raceContribution,
  raceRecord,
  raceTrend,
  zrsTrend,
  type ZrsTrend,
  type RaceContribution,
  type RaceRecord,
  type RaceTrend,
  type SegmentComparison,
} from "@/lib/zrl-analysis/history";
import { loadSegmentBests } from "@/lib/race-briefing/segment-bests";
import { routeSegments } from "@/lib/zwift/route-segments";
import { activityStartMs, pickRaceActivity, type ActivityWithStart } from "@/lib/zrl-analysis/activity";
import { getClub } from "@/lib/club";
import { loadRaceExpectations, type ZrRaceExpectation } from "@/lib/zwiftracing/race-expectations";

type Access = Pick<CurrentUserAccess, "has">;

const BOARD_PERMISSIONS = ["teams.manage_results", "teams.manage_roster"] as const;
const CAPTAIN_ROLES = ["captain", "co-captain"];
/** Zo ver terug toont de lijst races. */
const LIST_DAYS = 120;
/** Zoveel tips voor jezelf, inclusief die uit je eerdere races. */
const OWN_TIPS = 4;

/** Waarom iemand een race mag zien; bepaalt ook welke tips er bovenaan staan. */
export type ViewerRole = "rider" | "captain" | "board";

export type ZrlRaceListItem = {
  id: string;
  /** Waar de analyse staat: per kalenderevent, of per Zwift-event voor een geplakte link. */
  href: string;
  /** ZRL-teamrace, FRR-tijdslot of een andere Zwift-race. */
  kind: "zrl" | "frr" | "zwift";
  title: string;
  startAt: string;
  teamName: string | null;
  ttt: boolean;
  /** Gereden of in de opstelling. */
  own: boolean;
  /** Van een team waar dit lid captain is. */
  captain: boolean;
};

function isBoard(access: Access) {
  return BOARD_PERMISSIONS.some((permission) => access.has(permission));
}

/** Teams waar dit lid captain of co-captain is, met de subteams van een hoofdteam. */
export async function captainTeamIds(userId: string): Promise<Set<string>> {
  const admin = createAdminClient();
  const [{ data: roles }, { data: led }] = await Promise.all([
    admin.from("team_members").select("team_id").eq("profile_id", userId).in("role", CAPTAIN_ROLES),
    admin.from("teams").select("id").eq("captain_id", userId),
  ]);
  const ids = new Set([...(roles ?? []).map((r) => r.team_id as string), ...(led ?? []).map((t) => t.id as string)]);
  if (ids.size === 0) return ids;
  const { data: children } = await admin.from("teams").select("id").in("parent_team_id", [...ids]);
  for (const child of children ?? []) ids.add(child.id as string);
  return ids;
}

type EventRow = {
  id: string;
  title: string;
  start_at: string;
  zwift_event_type: string | null;
  team_id: string;
  parent_event_id: string | null;
  zwift_event_id: number | null;
  teams: { name?: string } | null;
};

const EVENT_COLUMNS = "id, title, start_at, zwift_event_type, team_id, parent_event_id, zwift_event_id, teams(name)";

/** Een eigen race-activiteit met het Zwift-event erbij (0317). */
type OwnZwiftRace = { zwiftEventId: string; name: string | null; racedAt: string };

/**
 * De Zwift-events van de eigen race-activiteiten sinds `since`, uit de
 * activiteitenlijst die de racejob per lid bijhoudt (src/lib/racen/zwift-races.ts).
 * Leeg zonder tabel of kolommen (0317 niet toegepast). Per verzoek één keer.
 */
const ownZwiftRaces = cache(async (zwiftId: number, since: string): Promise<OwnZwiftRace[]> => {
  const { data, error } = await createAdminClient()
    .from("zwift_race_scores")
    .select("zwift_event_id, event_name, raced_at")
    .eq("zwift_id", zwiftId)
    .gte("raced_at", since)
    .not("zwift_event_id", "is", null)
    .order("raced_at", { ascending: false })
    .limit(300);
  if (error) return [];
  return ((data ?? []) as Array<{ zwift_event_id: number | string; event_name: string | null; raced_at: string }>).map((row) => ({
    zwiftEventId: String(row.zwift_event_id),
    name: row.event_name,
    racedAt: row.raced_at,
  }));
});

/**
 * Teamraces die dit lid zelf reed: de opstelling (op de race of op de
 * raceweek erboven), de eigen Zwift-ID in de bevroren uitslag, of een eigen
 * race-activiteit bij dat Zwift-event (0317), bij een team waar het lid in zit
 * of in de opstelling stond.
 */
async function ownRaceIds(userId: string, since: string): Promise<Set<string>> {
  const admin = createAdminClient();
  const [{ data: lineups }, { data: memberships }, { data: profile }] = await Promise.all([
    admin.from("team_event_lineups").select("event_id, team_id").eq("profile_id", userId),
    admin.from("team_members").select("team_id").eq("profile_id", userId),
    admin.from("profiles").select("zwift_id").eq("id", userId).maybeSingle(),
  ]);
  const ids = new Set<string>();
  const lineupKeys = new Set((lineups ?? []).map((l) => `${l.event_id}:${l.team_id}`));
  const lineupEvents = [...new Set((lineups ?? []).map((l) => l.event_id as string))];
  if (lineupEvents.length) {
    const { data } = await admin
      .from("events")
      .select("id, team_id, parent_event_id")
      .eq("type", "zrl")
      .gte("start_at", since)
      .or(`id.in.(${lineupEvents.join(",")}),parent_event_id.in.(${lineupEvents.join(",")})`);
    for (const e of data ?? []) {
      if (lineupKeys.has(`${e.id}:${e.team_id}`) || lineupKeys.has(`${e.parent_event_id}:${e.team_id}`)) ids.add(e.id as string);
    }
  }
  const zwiftId = Number(profile?.zwift_id);
  const teamIds = [...new Set([...(memberships ?? []).map((m) => m.team_id as string), ...(lineups ?? []).map((l) => l.team_id as string)])];
  if (zwiftId && teamIds.length) {
    const [{ data: snaps }, raced] = await Promise.all([
      admin
        .from("zrl_race_snapshots")
        .select("zwift_event_id")
        .contains("data", { subgroups: [{ results: [{ profileId: zwiftId }] }] }),
      ownZwiftRaces(zwiftId, since),
    ]);
    const zwiftEvents = [
      ...new Set([...(snaps ?? []).map((s) => String(s.zwift_event_id)), ...raced.map((r) => r.zwiftEventId)]),
    ];
    if (zwiftEvents.length) {
      const { data } = await admin
        .from("events")
        .select("id")
        .eq("type", "zrl")
        .gte("start_at", since)
        .in("zwift_event_id", zwiftEvents)
        .in("team_id", teamIds);
      for (const e of data ?? []) ids.add(e.id as string);
    }
  }
  return ids;
}

/** Gereden ZRL-races die dit lid mag zien: de eigen, en als captain die van zijn teams. */
export async function listZrlRaces(userId: string, access: Access): Promise<ZrlRaceListItem[]> {
  const admin = createAdminClient();
  const since = new Date(Date.now() - LIST_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const board = isBoard(access);
  const [own, captainOf] = await Promise.all([ownRaceIds(userId, since), captainTeamIds(userId)]);
  if (!board && own.size === 0 && captainOf.size === 0) return [];

  let query = admin
    .from("events")
    .select(EVENT_COLUMNS)
    .eq("type", "zrl")
    .not("team_id", "is", null)
    .not("zwift_event_id", "is", null)
    .gte("start_at", since)
    .lte("start_at", new Date().toISOString())
    .order("start_at", { ascending: false })
    .limit(80);
  if (!board) {
    const filters = [
      own.size ? `id.in.(${[...own].join(",")})` : null,
      captainOf.size ? `team_id.in.(${[...captainOf].join(",")})` : null,
    ].filter(Boolean);
    query = query.or(filters.join(","));
  }
  const { data } = await query;
  return ((data ?? []) as unknown as EventRow[]).map((row) => ({
    id: row.id,
    href: `/zwbeter-worden/racen/${row.id}`,
    kind: "zrl" as const,
    title: row.title,
    startAt: row.start_at,
    teamName: row.teams?.name ?? null,
    ttt: row.zwift_event_type === "TEAM_TIME_TRIAL",
    own: own.has(row.id),
    captain: captainOf.has(row.team_id),
  }));
}

export type RideOutcome =
  | { status: "ok"; analysis: RideAnalysis; ftp: number | null; activityName: string | null; context: RideContext; climbs: ClimbHistory[] }
  | { status: "not-riding" }
  | { status: "no-intervals" }
  | { status: "no-ride" }
  | { status: "strava-only" }
  | { status: "error" };

export type RaceAnalysisOutcome =
  | {
      status: "ok";
      event: { id: string; title: string; startAt: string; teamName: string | null; zwiftEventId: string };
      analysis: RaceAnalysis;
      viewer: ViewerRole;
      /** Lijn in de rennerstabel die het lid zelf is. */
      ownAthleteId: number | null;
      ride: RideOutcome;
      /** Tips voor het lid zelf, als hij reed. */
      ownTips: Advice[];
      /** Verdieping voor het lid zelf, als hij reed. */
      depth: RaceDepth | null;
      /** Voor captain en bestuur: tips voor de ploeg en per renner. */
      teamTips: Advice[];
      riderTips: Array<{ athleteId: number; name: string; tips: Advice[] }>;
    }
  | { status: "not-found" }
  | { status: "no-access" }
  | { status: "no-data" };

/** Captain, bestuur of iemand uit de opstelling; null als alleen de uitslag nog kan beslissen. */
async function roleBeforeRace(
  eventRow: { id: string; team_id: string | null; parent_event_id: string | null },
  userId: string,
  access: Access,
): Promise<ViewerRole | null> {
  if (!eventRow.team_id) return isBoard(access) ? "board" : null;
  const admin = createAdminClient();
  const [captainOf, { count: lineup }] = await Promise.all([
    captainTeamIds(userId),
    admin
      .from("team_event_lineups")
      .select("profile_id", { count: "exact", head: true })
      .in("event_id", [eventRow.id, eventRow.parent_event_id].filter((id): id is string => Boolean(id)))
      .eq("team_id", eventRow.team_id)
      .eq("profile_id", userId),
  ]);
  if (captainOf.has(eventRow.team_id)) return "captain";
  if (isBoard(access)) return "board";
  return lineup ? "rider" : null;
}

export async function loadRaceAnalysis(
  eventId: string,
  user: { id: string },
  access: Access,
  supabase: SupabaseClient,
): Promise<RaceAnalysisOutcome> {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return { status: "not-found" };
  const admin = createAdminClient();
  const [{ data: eventRow }, { data: profile }] = await Promise.all([
    admin
      .from("events")
      .select("id, title, type, start_at, team_id, parent_event_id, zwift_event_id, teams(name)")
      .eq("id", eventId)
      .maybeSingle(),
    supabase.from("profiles").select("zwift_id, ftp_watts, weight_kg").eq("id", user.id).maybeSingle(),
  ]);
  if (!eventRow || eventRow.type !== "zrl" || !eventRow.zwift_event_id) return { status: "not-found" };

  const ownZwiftId = Number(profile?.zwift_id) || null;
  const before = await roleBeforeRace(eventRow as { id: string; team_id: string | null; parent_event_id: string | null }, user.id, access);
  // Zonder rol kan alleen de uitslag nog zeggen dat dit lid meereed.
  if (!before && ownZwiftId === null) return { status: "no-access" };
  if (Date.parse(eventRow.start_at as string) > Date.now()) return { status: "no-data" };

  const live = await loadZrlLive(eventId);
  if (live.status !== "ok") return { status: "no-data" };
  const view = live.view;
  const rode = ownZwiftId !== null && view.ownRiders.includes(ownZwiftId);
  const viewer: ViewerRole | null = before ?? (rode ? "rider" : null);
  if (!viewer) return { status: "no-access" };

  const { analysis, data, subgroup } = await analyseView(view, eventRow.title as string);
  const ftp = Number(profile?.ftp_watts) || null;

  const ride = rode && data && subgroup
    ? await loadOwnRide({ data, subgroup, zwiftId: ownZwiftId as number, ftp, userId: user.id, supabase, zwiftEventId: String(eventRow.zwift_event_id), weightKg: Number(profile?.weight_kg) || null })
    : ({ status: "not-riding" } as const);

  const ownRider = rode ? analysis.riders.find((r) => r.athleteId === ownZwiftId) ?? null : null;
  const depth = ownRider && subgroup
    ? await loadDepth(ownRider, subgroup, { zwiftEventId: String(eventRow.zwift_event_id), title: eventRow.title as string })
    : null;
  const leads = viewer === "captain" || viewer === "board";
  const plan = leads && analysis.format === "ttt"
    ? await loadTttPlan([eventRow.id as string, eventRow.parent_event_id as string | null], eventRow.team_id as string | null)
    : [];
  return {
    status: "ok",
    event: {
      id: eventRow.id as string,
      title: eventRow.title as string,
      startAt: eventRow.start_at as string,
      teamName: ((eventRow.teams as { name?: string } | null)?.name ?? null) as string | null,
      zwiftEventId: String(eventRow.zwift_event_id),
    },
    analysis,
    viewer,
    ownAthleteId: rode ? ownZwiftId : null,
    ride,
    ownTips: rode
      ? [
          ...[
            ...(ride.status === "ok" ? storyAdvice(ride.analysis, ride.context, analysis.format === "ttt" ? "ttt" : "race") : []),
            ...ownAdvice(analysis, ownRider, ride.status === "ok" ? ride.analysis : null, ftp),
          ].slice(0, OWN_TIPS - (depth?.tips.length ?? 0)),
          ...(depth?.tips ?? []),
        ]
      : [],
    depth,
    teamTips: leads ? [...tttPlanAdvice(analysis, plan), ...teamAdvice(analysis)].slice(0, 5) : [],
    riderTips: leads
      ? analysis.riders
          .filter((r) => r.athleteId !== ownZwiftId)
          .map((r) => ({ athleteId: r.athleteId, name: r.name, tips: riderRaceAdvice(analysis, r) }))
          .filter((r) => r.tips.length > 0)
      : [],
  };
}

async function loadOwnRide({
  data,
  subgroup,
  zwiftId,
  ftp,
  userId,
  supabase,
  zwiftEventId,
  weightKg,
}: {
  data: RaceData;
  subgroup: RaceData["subgroups"][number];
  zwiftId: number;
  ftp: number | null;
  userId: string;
  supabase: SupabaseClient;
  /** Voor de klimmen tegenover eerdere keren (0321); zonder ID geen vergelijking. */
  zwiftEventId?: string | null;
  weightKg?: number | null;
}): Promise<RideOutcome> {
  const result = subgroup.results.find((r) => r.profileId === zwiftId);
  if (!result?.durationMs) return { status: "not-riding" };
  const { data: connection } = await supabase
    .from("intervals_connections")
    .select("athlete_id, api_key")
    .eq("profile_id", userId)
    .maybeSingle();
  if (!connection?.api_key || !connection.athlete_id) return { status: "no-intervals" };

  const ownStart = result.finishedAt ? result.finishedAt - result.durationMs : subgroup.startAt;
  try {
    const days = Math.min(LIST_DAYS, Math.ceil((Date.now() - ownStart) / (24 * 60 * 60 * 1000)) + 1);
    const activities = (await fetchIntervalsActivities(connection.api_key, connection.athlete_id, days)) as ActivityWithStart[];
    const activity = pickRaceActivity(activities, ownStart);
    if (!activity) return { status: "no-ride" };
    // Een rit die via Strava binnenkwam, heeft bij intervals.icu geen streams.
    if (!String(activity.id).startsWith("i") || activity.source === "STRAVA") return { status: "strava-only" };
    const fileStart = activityStartMs(activity) as number;
    const raw = activity as unknown as Record<string, unknown>;
    const raceDay = amsterdamDay(ownStart);
    const pairedEvent = raw.paired_event_id;

    const [streams, curve, wellness, planned, climbRows] = await Promise.all([
      fetchIntervalsActivityStreams(connection.api_key, String(activity.id), RIDE_STREAMS),
      fetchIntervalsPowerCurve(connection.api_key, connection.athlete_id, "90d", { includeFatigue: true }).catch(() => null),
      fetchIntervalsWellnessBetween(connection.api_key, connection.athlete_id, shiftDay(raceDay, -28), raceDay).catch(() => []),
      pairedEvent
        ? fetchIntervalsEventById(connection.api_key, connection.athlete_id, String(pairedEvent)).catch(() => null)
        : Promise.resolve(null),
      zwiftEventId && subgroup.routeId
        ? createAdminClient()
            .from("race_climb_efforts")
            .select("zwift_event_id, climb_index, route_id, raced_at, start_km, gain_m, seconds, avg_watts, wkg")
            .eq("profile_id", userId)
            .eq("route_id", Number(subgroup.routeId))
            .limit(500)
            .then(({ data: rows, error }) => (error ? [] : ((rows ?? []) as ClimbEffortRow[])))
        : Promise.resolve([] as ClimbEffortRow[]),
    ]);
    const byType = new Map(streams.map((s) => [s.type, s.data]));
    const time = (byType.get("time") ?? []).map((t) => Number(t));
    const watts = byType.get("watts") ?? [];
    if (time.length === 0 || watts.length === 0) return { status: "no-ride" };

    const anchors: RideAnchor[] = data.passages
      .filter((p) => p.athleteId === zwiftId && p.ts >= ownStart && p.ts <= ownStart + result.durationMs! + 10_000)
      .sort((a, b) => a.ts - b.ts)
      .flatMap((p) => {
        const name = routeName(subgroup, p.segmentId);
        return [{ name, end: (p.ts - ownStart) / 1000, elapsed: p.elapsed, avgPower: p.avgPower ?? null, climb: segmentKind(name) === "klim" }];
      });

    const weight = result.weightKg || weightKg || null;
    const icuCp = Number(raw.icu_pm_cp);
    const icuWPrime = Number(raw.icu_pm_w_prime) || Number(raw.icu_rolling_w_prime);
    const analysis = analyseRide({
      streams: {
        time,
        watts,
        heartrate: byType.get("heartrate"),
        cadence: byType.get("cadence"),
        altitude: byType.get("altitude"),
        distance: byType.get("distance"),
        torque: byType.get("torque"),
      },
      startOffset: (fileStart - ownStart) / 1000,
      finish: result.durationMs / 1000,
      anchors,
      ftp,
      curve: (curve?.points ?? []).map((p) => ({ seconds: p.seconds, watts: p.watts, activityId: p.activityId ?? null })),
      model: icuCp > 0 && icuWPrime > 0 ? { cp: icuCp, wPrime: icuWPrime } : null,
      weightKg: weight,
      lthr: Number(raw.lthr) || null,
      activityId: String(activity.id),
      fatigue: (curve?.fatigueCurves ?? []).map((c) => ({ afterKj: c.afterKj, points: c.points.map((p) => ({ seconds: p.seconds, watts: p.watts })) })),
    });
    const context = rideContext({
      activity: raw,
      ride: analysis,
      profileFtp: ftp,
      wellness,
      raceDay,
      planned,
      finishSeconds: result.durationMs / 1000,
      results: subgroup.results,
      ownId: zwiftId,
    });

    const racedAt = new Date(ownStart).toISOString();
    const terrainClimbs = analysis.terrain ? analysis.phases.filter((p) => p.climb) : [];
    const climbs = zwiftEventId ? climbHistory(terrainClimbs, climbRows, zwiftEventId, racedAt) : [];
    if (zwiftEventId && subgroup.routeId && terrainClimbs.length > 0) {
      const rows = terrainClimbs.flatMap((p, index) =>
        p.startKm !== null && p.gain !== null && p.distance && p.distance > 0 && p.to > p.from
          ? [
              {
                profile_id: userId,
                zwift_event_id: Number(zwiftEventId),
                climb_index: index,
                route_id: Number(subgroup.routeId),
                raced_at: racedAt,
                start_km: p.startKm,
                length_m: p.distance,
                gain_m: p.gain,
                seconds: Math.round(p.to - p.from),
                avg_watts: p.avgWatts,
                wkg: p.wkg,
              },
            ]
          : [],
      );
      // Bewaren na het antwoord; een fout (bv. 0321 nog niet toegepast) laat de pagina heel.
      after(async () => {
        await createAdminClient().from("race_climb_efforts").upsert(rows, { onConflict: "profile_id,zwift_event_id,climb_index" });
      });
    }
    return { status: "ok", analysis, ftp, activityName: activity.name ?? null, context, climbs };
  } catch {
    return { status: "error" };
  }
}

/** De streams van de eigen rit; hoogte en afstand voor de klimmen zonder Zwift-segmenten. */
const RIDE_STREAMS = ["time", "watts", "heartrate", "cadence", "altitude", "distance", "torque"];

/** De kalenderdag in Amsterdam van een moment, als YYYY-MM-DD. */
function amsterdamDay(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

function shiftDay(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Naam van een segment op de route van deze subgroep. */
function routeName(subgroup: RaceData["subgroups"][number], segmentId: string): string {
  const refs = subgroup.routeId ? routeSegments(subgroup.routeId, subgroup.laps) : null;
  return refs?.find((ref) => ref.segmentId === segmentId)?.name ?? segmentId;
}

// ---------------------------------------------------------------------------
// Individuele Zwift-races: FRR-etappes, andere races uit de kalender en races
// waarvan een lid de Zwift-link plakte (eigenaar, 2026-10-15). Alleen voor wie
// meereed; andere ZWB'ers in de race staan er met plek en tijd bij, zoals FRR
// en Zwift die ook openbaar tonen.

/** Zwift-ID → naam van iedereen die bij ZWB hoort: profiel, anders het roster. */
export async function zwbRiderNames(): Promise<Map<number, string>> {
  const admin = createAdminClient();
  const [{ data: members }, { data: roster }] = await Promise.all([
    admin.from("profiles").select("display_name, zwift_id").not("zwift_id", "is", null),
    admin.from("roster_entries").select("name, zwift_id").not("zwift_id", "is", null),
  ]);
  const names = new Map<number, string>();
  for (const row of roster ?? []) {
    const id = Number(row.zwift_id);
    if (id && row.name) names.set(id, String(row.name));
  }
  for (const row of members ?? []) {
    const id = Number(row.zwift_id);
    if (id && row.display_name) names.set(id, String(row.display_name));
  }
  return names;
}

export type FrrContext = {
  stage: number;
  /** ZWB'ers in deze etappe, over alle tijdsloten. */
  peers: Array<{ zwiftId: number; name: string; pen: string | null; slot: string; timeS: number; own: boolean }>;
  /** Eigen plek in het klassement van FRR, na de laatst verwerkte etappe. */
  gc: { position: number; genderClass: string; egapS: number | null; afterStage: number } | null;
};

/** Laatste deel van de slottitel: "FRR Ignite · Etappe 8 · Koninginnenrit · 19:30" → "19:30". */
function slotLabel(title: string | null) {
  return (title ?? "").split("·").pop()?.trim() ?? "";
}

async function loadFrrContext(tourId: string, stage: number, zwiftId: number, names: Map<number, string>): Promise<FrrContext> {
  const admin = createAdminClient();
  const [{ data: results }, { data: slots }, gcRows] = await Promise.all([
    admin.from("frr_stage_results").select("slot_event_id, zwift_id, pen, time_s").eq("tour_id", tourId).eq("stage", stage).limit(5000),
    admin.from("events").select("id, title").eq("frr_tour_id", tourId).eq("frr_stage", stage),
    loadFrrStandingRows(admin, tourId, { zwiftIds: [String(zwiftId)] }),
  ]);
  const slotTitle = new Map((slots ?? []).map((e) => [e.id as string, slotLabel(e.title as string | null)]));
  const peers = (results ?? [])
    .filter((r) => names.has(Number(r.zwift_id)) || Number(r.zwift_id) === zwiftId)
    .map((r) => ({
      zwiftId: Number(r.zwift_id),
      name: names.get(Number(r.zwift_id)) ?? "Jij",
      pen: (r.pen as string | null) ?? null,
      slot: slotTitle.get(r.slot_event_id as string) ?? "",
      timeS: Number(r.time_s),
      own: Number(r.zwift_id) === zwiftId,
    }))
    .sort((a, b) => (a.pen ?? "").localeCompare(b.pen ?? "") || a.timeS - b.timeS);
  const gc = [...gcRows].sort((a, b) => b.after_stage - a.after_stage)[0];
  return {
    stage,
    peers,
    gc: gc
      ? {
          position: gc.position,
          genderClass: gc.gender_class,
          egapS: gc.egap_s === null || gc.egap_s === undefined ? null : Number(gc.egap_s),
          afterStage: gc.after_stage,
        }
      : null,
  };
}

export type PersonalRaceOutcome =
  | {
      status: "ok";
      title: string;
      startAt: number;
      kind: RaceKind;
      race: PersonalRace;
      ride: RideOutcome;
      tips: Advice[];
      depth: RaceDepth;
      frr: FrrContext | null;
      /** Het kalenderevent, voor de link naar de eventpagina; null bij een geplakte link. */
      calendarEventId: string | null;
      zwiftEventId: string;
    }
  | { status: "not-found" }
  | { status: "no-zwift-id" }
  | { status: "not-riding" }
  | { status: "no-data" };

type CalendarRace = { id: string; title: string; zwiftEventType: string | null; frrTourId: string | null; frrStage: number | null };

async function loadPersonal(
  zwiftEventId: string,
  user: { id: string },
  supabase: SupabaseClient,
  calendar: CalendarRace | null,
): Promise<PersonalRaceOutcome> {
  const clubTexts = (await getClub()).texts;
  const { data: profile } = await supabase.from("profiles").select("zwift_id, ftp_watts, weight_kg").eq("id", user.id).maybeSingle();
  const zwiftId = Number(profile?.zwift_id) || null;
  if (!zwiftId) return { status: "no-zwift-id" };
  const names = await zwbRiderNames();
  const data = await loadZwiftRaceData(zwiftEventId, { keepDetailsOf: new Set([...names.keys(), zwiftId]), requireRider: zwiftId });
  if (!data) return { status: "not-riding" };
  const kind = raceKindOf(data.eventType ?? calendar?.zwiftEventType, calendar?.title ?? data.eventName);
  const race = analysePersonalRace(data, zwiftId, names, kind, undefined, clubTexts.memberNoun);
  if (!race) return { status: "not-riding" };
  const subgroup = data.subgroups.find((s) => s.results.some((r) => r.profileId === zwiftId));
  const ftp = Number(profile?.ftp_watts) || null;
  const [ride, frr, depth] = await Promise.all([
    subgroup
      ? loadOwnRide({ data, subgroup, zwiftId, ftp, userId: user.id, supabase, zwiftEventId, weightKg: Number(profile?.weight_kg) || null })
      : Promise.resolve<RideOutcome>({ status: "not-riding" }),
    calendar?.frrTourId && calendar.frrStage
      ? loadFrrContext(calendar.frrTourId, calendar.frrStage, zwiftId, names)
      : Promise.resolve(null),
    subgroup ? loadDepth(race.rider, subgroup, { zwiftEventId, title: calendar?.title ?? data.eventName }) : Promise.resolve<RaceDepth>({ segments: [], trend: raceTrend([]), tips: [] }),
  ]);
  return {
    status: "ok",
    title: calendar?.title ?? data.eventName,
    startAt: race.startAt,
    kind,
    race,
    ride,
    tips: [
      ...[
        ...(ride.status === "ok" ? storyAdvice(ride.analysis, ride.context, kind) : []),
        ...personalAdvice(race, ride.status === "ok" ? ride.analysis : null, ftp),
      ].slice(0, OWN_TIPS - depth.tips.length),
      ...depth.tips,
    ],
    depth,
    frr,
    calendarEventId: calendar?.id ?? null,
    zwiftEventId,
  };
}

/** Een Zwift-race uit de kalender die geen ZRL is: een FRR-tijdslot of een andere race. */
export async function loadCalendarPersonalRace(eventId: string, user: { id: string }, supabase: SupabaseClient): Promise<PersonalRaceOutcome> {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return { status: "not-found" };
  const { data: event } = await createAdminClient()
    .from("events")
    .select("id, title, type, start_at, zwift_event_id, zwift_event_type, frr_tour_id, frr_stage")
    .eq("id", eventId)
    .maybeSingle();
  if (!event?.zwift_event_id || event.type === "zrl") return { status: "not-found" };
  if (Date.parse(event.start_at as string) > Date.now()) return { status: "no-data" };
  return loadPersonal(String(event.zwift_event_id), user, supabase, {
    id: event.id as string,
    title: event.title as string,
    zwiftEventType: (event.zwift_event_type as string | null) ?? null,
    frrTourId: (event.frr_tour_id as string | null) ?? null,
    frrStage: (event.frr_stage as number | null) ?? null,
  });
}

/** Het type van een kalenderevent, om te kiezen tussen de ZRL-pagina en de eigen race. */
export async function raceEventType(eventId: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return null;
  const { data } = await createAdminClient().from("events").select("type").eq("id", eventId).maybeSingle();
  return (data?.type as string | undefined) ?? null;
}

/**
 * De uitslag van een Zwift-race uit de kalender (geen ZRL) één keer bewaren,
 * met details alleen van de ZWB'ers, zoals bij het openen van de race. Dan staat
 * hij in "Jouw races" bij iedereen die meereed, ook zonder dat iemand hem opende.
 * Voor de cron `/api/zrl/freeze`.
 */
export async function freezeCalendarRace(zwiftEventId: string): Promise<"bewaard" | "nog niet compleet" | "fout"> {
  const names = await zwbRiderNames();
  const data = await loadZwiftRaceData(zwiftEventId, { keepDetailsOf: new Set(names.keys()) });
  if (!data) return "fout";
  return raceSettled(data) ? "bewaard" : "nog niet compleet";
}

/** Het kalenderevent bij een Zwift-event, als dat er is: dan hoort de analyse daar. */
export async function calendarEventForZwift(zwiftEventId: string): Promise<string | null> {
  if (!/^\d+$/.test(zwiftEventId)) return null;
  const { data } = await createAdminClient()
    .from("events")
    .select("id, type, team_id")
    .eq("zwift_event_id", zwiftEventId)
    .order("start_at", { ascending: true })
    .limit(10);
  const rows = (data ?? []) as Array<{ id: string; type: string; team_id: string | null }>;
  // Een ZRL-race hoort bij het teamevent; de raceweek erboven heeft geen team.
  return rows.find((r) => r.type !== "zrl" || r.team_id)?.id ?? null;
}

/** Een Zwift-race buiten de kalender, via een geplakte link. Alleen als het lid meereed. */
export async function loadZwiftLinkRace(zwiftEventId: string, user: { id: string }, supabase: SupabaseClient): Promise<PersonalRaceOutcome> {
  if (!/^\d+$/.test(zwiftEventId)) return { status: "not-found" };
  return loadPersonal(zwiftEventId, user, supabase, null);
}

/**
 * Alle races van dit lid: ZRL (eigen en als captain), en individuele Zwift-races
 * die het reed: FRR-tijdsloten met een eigen finishtijd, en elke bewaarde race
 * met het eigen Zwift-ID in de uitslag (ook geplakte links).
 */
export async function listRaces(userId: string, access: Access): Promise<ZrlRaceListItem[]> {
  const admin = createAdminClient();
  const since = Date.now() - LIST_DAYS * 24 * 60 * 60 * 1000;
  const [zrl, { data: profile }] = await Promise.all([
    listZrlRaces(userId, access),
    admin.from("profiles").select("zwift_id").eq("id", userId).maybeSingle(),
  ]);
  const zwiftId = Number(profile?.zwift_id);
  if (!zwiftId) return zrl;

  const [{ data: frrRows }, { data: snaps }, raced] = await Promise.all([
    admin.from("frr_stage_results").select("slot_event_id").eq("zwift_id", String(zwiftId)),
    admin
      .from("zrl_race_snapshots")
      .select("zwift_event_id, name:data->>eventName, start:data->subgroups->0->>startAt")
      .contains("data", { subgroups: [{ results: [{ profileId: zwiftId }] }] }),
    ownZwiftRaces(zwiftId, new Date(since).toISOString()),
  ]);
  const snapshots = (snaps ?? []) as unknown as Array<{ zwift_event_id: string | number; name: string | null; start: string | null }>;
  const slotIds = [...new Set((frrRows ?? []).map((r) => r.slot_event_id as string))];
  const zwiftIds = [...new Set([...snapshots.map((s) => String(s.zwift_event_id)), ...raced.map((r) => r.zwiftEventId)])];
  const columns = "id, title, type, start_at, zwift_event_id, zwift_event_type";
  const [bySlot, byZwift] = await Promise.all([
    slotIds.length ? admin.from("events").select(columns).in("id", slotIds) : Promise.resolve({ data: [] }),
    zwiftIds.length ? admin.from("events").select(columns).in("zwift_event_id", zwiftIds) : Promise.resolve({ data: [] }),
  ]);
  type Row = { id: string; title: string; type: string; start_at: string; zwift_event_id: number | string | null; zwift_event_type: string | null };
  const calendar = [...((bySlot.data ?? []) as Row[]), ...((byZwift.data ?? []) as Row[])];
  const inCalendar = new Set(calendar.map((e) => String(e.zwift_event_id)));
  const items = new Map<string, ZrlRaceListItem>();
  for (const e of calendar) {
    if (e.type === "zrl" || !e.zwift_event_id || Date.parse(e.start_at) < since || Date.parse(e.start_at) > Date.now()) continue;
    items.set(e.id, {
      id: e.id,
      href: `/zwbeter-worden/racen/${e.id}`,
      kind: e.type === "flamme_rouge" ? "frr" : "zwift",
      title: e.title,
      startAt: e.start_at,
      teamName: null,
      ttt: e.zwift_event_type === "TEAM_TIME_TRIAL",
      own: true,
      captain: false,
    });
  }
  for (const snap of snapshots) {
    const id = String(snap.zwift_event_id);
    const start = Number(snap.start);
    if (inCalendar.has(id) || !Number.isFinite(start) || start < since) continue;
    items.set(`zwift-${id}`, {
      id: `zwift-${id}`,
      href: `/zwbeter-worden/racen/zwift/${id}`,
      kind: "zwift",
      title: snap.name || `Zwift-race ${id}`,
      startAt: new Date(start).toISOString(),
      teamName: null,
      ttt: false,
      own: true,
      captain: false,
    });
  }
  // Eigen races buiten de kalender zonder bewaarde uitslag: de uitslag komt pas
  // bij het openen, net als bij een geplakte link.
  for (const race of raced) {
    const key = `zwift-${race.zwiftEventId}`;
    if (inCalendar.has(race.zwiftEventId) || items.has(key)) continue;
    items.set(key, {
      id: key,
      href: `/zwbeter-worden/racen/zwift/${race.zwiftEventId}`,
      kind: "zwift",
      title: race.name || `Zwift-race ${race.zwiftEventId}`,
      startAt: new Date(race.racedAt).toISOString(),
      teamName: null,
      ttt: false,
      own: true,
      captain: false,
    });
  }
  return [...zrl, ...items.values()].sort((a, b) => b.startAt.localeCompare(a.startAt));
}

/**
 * Het plan uit de TTT Planner voor dit event en team: het laatst bijgewerkte,
 * met FTP en kopbeurten per renner. Leeg zonder plan.
 */
export async function loadTttPlan(eventIds: Array<string | null>, teamId: string | null): Promise<PlanRider[]> {
  const ids = eventIds.filter((id): id is string => Boolean(id));
  if (ids.length === 0 || !teamId) return [];
  const admin = createAdminClient();
  const { data: plans } = await admin
    .from("ttt_plans")
    .select("id, published_at, api_response")
    .in("event_id", ids)
    .eq("team_id", teamId)
    .order("updated_at", { ascending: false })
    .limit(5);
  // Een concept dat nooit gedeeld is, zegt niets over wat de ploeg reed (Bdev
  // had op 13 oktober een ongebruikt concept met een andere renner).
  const used = (plans ?? []).find(
    (p) => p.published_at || (p.api_response as { source?: string } | null)?.source === "zwiftgopher",
  );
  const planId = used?.id as string | undefined;
  if (!planId) return [];
  const { data: riders } = await admin
    .from("ttt_plan_riders")
    .select("zwift_id, name, ftp_watts, pull_watts, pull_duration_seconds")
    .eq("plan_id", planId);
  return (riders ?? []).map((r) => ({
    zwiftId: Number(r.zwift_id) || null,
    name: String(r.name),
    ftp: r.ftp_watts == null ? null : Number(r.ftp_watts),
    pullWatts: r.pull_watts == null ? null : Number(r.pull_watts),
    pullSeconds: r.pull_duration_seconds == null ? null : Number(r.pull_duration_seconds),
  }));
}

/** De ploeganalyse bij een live-stand: ruwe data met vermogen erbij, en platformnamen. */
async function analyseView(view: ZrlLiveView, title: string) {
  const data = await loadZwiftRaceData(view.event.zwiftEventId);
  const subgroup = data?.subgroups.find((s) => s.startAt === view.startAt && s.label === view.subgroupLabel);
  const { data: members } = view.ownRiders.length
    ? await createAdminClient().from("profiles").select("zwift_id, display_name").in("zwift_id", view.ownRiders.map(String))
    : { data: [] };
  const names = new Map(
    (members ?? []).flatMap((m) => (m.display_name ? [[Number(m.zwift_id), String(m.display_name)] as const] : [])),
  );
  const noDraft = /race of truth/i.test(`${title} ${data?.eventName ?? ""}`);
  return { analysis: analyseRace(view, subgroup?.results ?? [], data?.passages ?? [], names, { noDraft }), data, subgroup };
}

/** Een gereden ZRL-ploegentijdrit met de analyse van de ploeg en het plan dat gebruikt is. */
export type TttRaceRecord = {
  eventId: string;
  title: string;
  startAt: string;
  teamId: string;
  teamName: string | null;
  analysis: RaceAnalysis;
  plan: PlanRider[];
};

/**
 * Alle gereden ZRL-ploegentijdritten van de ZWB-teams, voor de cheatsheet in de
 * TTT Planner. Alleen races die bevroren zijn: zo kost het laden geen
 * Zwift-verzoeken, behalve één keer het aanvullen van vermogen bij een oude
 * snapshot. Zonder toegangscheck: de aanroeper laat dit alleen zien aan wie
 * teams beheert of captain is.
 */
export async function loadTttRaces(): Promise<TttRaceRecord[]> {
  const admin = createAdminClient();
  const { data: events } = await admin
    .from("events")
    .select("id, title, start_at, team_id, parent_event_id, zwift_event_id, teams(name)")
    .eq("type", "zrl")
    .eq("zwift_event_type", "TEAM_TIME_TRIAL")
    .not("team_id", "is", null)
    .not("zwift_event_id", "is", null)
    .lte("start_at", new Date().toISOString())
    .order("start_at", { ascending: false })
    .limit(60);
  const rows = (events ?? []) as Array<{
    id: string;
    title: string;
    start_at: string;
    team_id: string;
    parent_event_id: string | null;
    zwift_event_id: number;
    teams: { name?: string } | null;
  }>;
  if (rows.length === 0) return [];
  const { data: frozen } = await admin
    .from("zrl_race_snapshots")
    .select("zwift_event_id")
    .in("zwift_event_id", [...new Set(rows.map((r) => String(r.zwift_event_id)))]);
  const isFrozen = new Set((frozen ?? []).map((f) => String(f.zwift_event_id)));
  const records: TttRaceRecord[] = [];
  for (const row of rows.filter((r) => isFrozen.has(String(r.zwift_event_id)))) {
    const live = await loadZrlLive(row.id);
    if (live.status !== "ok") continue;
    const { analysis } = await analyseView(live.view, row.title);
    if (analysis.format !== "ttt" || !analysis.team) continue;
    records.push({
      eventId: row.id,
      title: row.title,
      startAt: row.start_at,
      teamId: row.team_id,
      teamName: row.teams?.name ?? null,
      analysis,
      plan: await loadTttPlan([row.id, row.parent_event_id], row.team_id),
    });
  }
  return records;
}

// ---------------------------------------------------------------------------
// Verdieping voor de renner zelf (eigenaar, 2026-10-28): de eigen sprints en
// klimmen naast eerdere races, de eigen PR en de richttijd van het racebriefje,
// en over alle bewaarde races waar de punten vandaan komen. Alleen uit wat al
// bewaard is: geen Zwift-verzoeken tijdens het laden.

export type RaceDepth = {
  segments: SegmentComparison[];
  trend: RaceTrend;
  tips: Advice[];
  zrs?: ZrsTrend | null;
  /** De verwachting van ZwiftRacing voor deze race (0326), als de sync hem heeft. */
  zwiftRacing?: ZrRaceExpectation | null;
};

/** De verwachtingen van ZwiftRacing van een renner; één keer per verzoek. */
const zwiftRacingExpectations = cache((zwiftId: number) => loadRaceExpectations(createAdminClient(), zwiftId));

/** Zoveel tijd krijgt het aanvullen van de ZRS in oude races na het antwoord. */
const SCORE_BACKFILL_MS = 20_000;

/**
 * De samenvatting van bewaarde races, gecachet: de bewaarde uitslagen zijn
 * samen zo'n megabyte per renner, en egress is krap. De sleutel bevat per race
 * of vermogen en ZRS er al zijn, dus een aangevulde race wordt opnieuw gelezen.
 */
const summarizeRaces = unstable_cache(
  async (zwiftId: number, keys: string[]): Promise<RaceRecord[]> => {
    const ids = keys.map((key) => key.split(":")[0]);
    const admin = createAdminClient();
    const [{ data: snaps }, { data: events }] = await Promise.all([
      admin.from("zrl_race_snapshots").select("zwift_event_id, data").in("zwift_event_id", ids),
      admin.from("events").select("title, type, zwift_event_id, zwift_event_type").in("zwift_event_id", ids),
    ]);
    const calendar = new Map<string, { title: string; type: string; zwift_event_type: string | null }>();
    for (const e of (events ?? []) as Array<{ title: string; type: string; zwift_event_id: number | string; zwift_event_type: string | null }>) {
      if (!calendar.has(String(e.zwift_event_id))) calendar.set(String(e.zwift_event_id), e);
    }
    const records: RaceRecord[] = [];
    for (const row of (snaps ?? []) as Array<{ zwift_event_id: string | number; data: RaceData }>) {
      const id = String(row.zwift_event_id);
      const data = row.data;
      const event = calendar.get(id);
      const zrl = event?.type === "zrl";
      const title = event?.title ?? data.eventName;
      const kind: RaceKind = zrl && data.format === "ttt" ? "ttt" : raceKindOf(data.eventType ?? event?.zwift_event_type, title);
      const race = analysePersonalRace(data, zwiftId, new Map(), kind, zrl ? data.format : undefined);
      if (race) records.push(raceRecord(race.rider, { zwiftEventId: id, title, startAt: race.startAt, kind, finishers: race.finishers }));
    }
    return records;
  },
  ["zwbeter-race-history", "v2"],
  { revalidate: 7 * 24 * 60 * 60 },
);

/**
 * Gereden races van een renner uit de bewaarde Zwift-uitslagen, samengevat. Een
 * groepsrit telt niet. Een ZRL-race telt zoals de ZRL (met segmentpunten), de
 * rest zoals de eigen race. Races zonder ZRS van vóór de race worden na het
 * antwoord aangevuld, een paar per bezoek. Eén keer per verzoek: de trainer
 * laadt alle races van een lid achter elkaar.
 */
const loadRaceHistory = cache(async (zwiftId: number): Promise<RaceRecord[]> => {
  const since = Date.now() - LIST_DAYS * 24 * 60 * 60 * 1000;
  // Eerst alleen welke races er zijn (klein); de uitslagen zelf alleen bij een nieuwe sleutel.
  const { data: list } = await createAdminClient()
    .from("zrl_race_snapshots")
    .select("zwift_event_id, type:data->>eventType, start:data->subgroups->0->>startAt, power:data->>withPower, scores:data->>withScores")
    .contains("data", { subgroups: [{ results: [{ profileId: zwiftId }] }] });
  const rows = ((list ?? []) as unknown as Array<{ zwift_event_id: string | number; type: string | null; start: string | null; power: string | null; scores: string | null }>)
    .filter((r) => r.type !== "GROUP_RIDE" && Number(r.start) >= since);
  if (rows.length === 0) return [];
  const flag = (value: string | null) => (value === "true" ? 1 : 0);
  const keys = rows.map((r) => `${r.zwift_event_id}:${flag(r.power)}${flag(r.scores)}`).sort();
  const [summaries, zr] = await Promise.all([summarizeRaces(zwiftId, keys), zwiftRacingExpectations(zwiftId)]);
  // Buiten de cache: de sync vult ZwiftRacing later aan dan de race bewaard is.
  const records = summaries.map((record) => {
    const hit = zr.get(record.zwiftEventId);
    return { ...record, zrExpected: hit?.expected ?? null, zrPlace: hit?.position ?? null };
  });

  // Alleen data die al vermogen heeft: dan haalt het aanvullen alleen de uitslag opnieuw.
  const missingScores = rows.filter((r) => r.power === "true" && r.scores !== "true").map((r) => String(r.zwift_event_id));
  if (missingScores.length > 0) {
    after(async () => {
      const started = Date.now();
      for (const id of missingScores) {
        if (Date.now() - started > SCORE_BACKFILL_MS) break;
        await loadZwiftRaceData(id).catch(() => null);
      }
    });
  }
  return records;
});

/** De verdieping voor de renner in deze race. */
async function loadDepth(
  rider: RiderAnalysis,
  subgroup: RaceData["subgroups"][number],
  current?: { zwiftEventId: string; title: string },
): Promise<RaceDepth> {
  const field = [...new Set([...subgroup.entrants.map((e) => Number(e.zwiftId)), ...subgroup.results.map((r) => r.profileId)])];
  const segmentIds = [...new Set(rider.segments.map((s) => s.segmentId))];
  const since = new Date(Date.now() - LIST_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const [history, bests, scores, zr] = await Promise.all([
    loadRaceHistory(rider.athleteId),
    loadSegmentBests(field, segmentIds),
    current ? ownZwiftScores(rider.athleteId, since) : Promise.resolve([]),
    zwiftRacingExpectations(rider.athleteId),
  ]);
  const own = subgroup.results.find((r) => r.profileId === rider.athleteId);
  const raceStart = own?.finishedAt && own.durationMs ? own.finishedAt - own.durationMs : subgroup.startAt;
  const trend = raceTrend(history);
  return {
    segments: compareSegments({ rider, raceStart, weightKg: own?.weightKg ?? null, history, bests: bests ?? [], field }),
    trend,
    tips: strengthAdvice(trend),
    zrs: current ? zrsTrend(history, scores, { ...current, startAt: raceStart, before: own?.scoreBefore ?? null }) : null,
    zwiftRacing: current ? (zr.get(current.zwiftEventId) ?? null) : null,
  };
}

/** De ZRS-historie van een renner (0271, 0317): de score voor en na elke race. */
async function ownZwiftScores(zwiftId: number, since: string) {
  const { data, error } = await createAdminClient()
    .from("zwift_race_scores")
    .select("zwift_event_id, event_name, raced_at, score_before, score_after")
    .eq("zwift_id", zwiftId)
    .gte("raced_at", since)
    .not("zwift_event_id", "is", null)
    .not("score_before", "is", null)
    .limit(300);
  if (error) return [];
  type Row = { zwift_event_id: number | string; event_name: string | null; raced_at: string; score_before: number | null; score_after: number | null };
  return ((data ?? []) as Row[]).map((row) => ({
    zwiftEventId: String(row.zwift_event_id),
    title: row.event_name,
    startAt: Date.parse(row.raced_at),
    before: row.score_before === null ? null : Number(row.score_before),
    after: row.score_after === null ? null : Number(row.score_after),
  }));
}

/**
 * Voor het weekoverzicht: de eigen race en bijdrage in een gereden ZRL-race van
 * het team. Null als de renner niet in de ploeg reed. De race is dan al bevroren
 * (er is een teamuitslag); alleen een oude snapshot wordt nog aangevuld.
 */
export async function loadRaceContribution(eventId: string, zwiftId: number): Promise<RaceContribution | null> {
  const live = await loadZrlLive(eventId);
  if (live.status !== "ok" || !live.view.ownRiders.includes(zwiftId)) return null;
  const { analysis } = await analyseView(live.view, live.view.event.title);
  return raceContribution(analysis, zwiftId);
}
