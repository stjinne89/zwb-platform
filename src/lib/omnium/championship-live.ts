import "server-only";

// Zwift-data van een onderdeel omzetten naar de telling van het
// clubkampioenschap (0389): voor de uitslagimport en de live stand.

import type { createAdminClient } from "@/lib/supabase/admin";
import { routeSegments } from "@/lib/zwift/route-segments";
import { loadLiveRaceData, type RaceData } from "@/lib/zrl-live/snapshot";
import { activeSprintPasses, liveStandings, type LivePen, type RaceGroup, type SprintPass } from "./championship-race";
import { leagueMapSchemaFor } from "./zwift-mapping";
import { resolveScoring } from "./scales";
import { seasonOfPart, subgroupOptions } from "./season-of";
import type { Discipline } from "./scoring";

type Admin = ReturnType<typeof createAdminClient>;

export type PartRow = {
  id: string;
  edition_id: string;
  discipline: Discipline;
  title: string;
  starts_at: string;
  duration_minutes: number | null;
  zwift_event_id: string | null;
  subgroup_leagues: unknown;
  sprint_excluded: number[] | null;
  entrants_synced_at: string | null;
};

const PART_COLUMNS =
  "id, edition_id, discipline, title, starts_at, duration_minutes, zwift_event_id, subgroup_leagues, sprint_excluded, entrants_synced_at";

export async function loadPart(admin: Admin, partId: string): Promise<PartRow | null> {
  const { data, error } = await admin.from("omnium_edition_events").select(PART_COLUMNS).eq("id", partId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as PartRow | null) ?? null;
}

/**
 * Per Zwift-subgroep de pen, de route en de renners die meetellen. Met een
 * opgehaalde startlijst alleen die renners (bij het kampioenschap: leden);
 * zonder startlijst iedereen, zoals bij het Omnium.
 */
export async function raceGroups(admin: Admin, part: PartRow, data: RaceData): Promise<RaceGroup[]> {
  const options = subgroupOptions(await seasonOfPart(admin, part.id));
  const leagueMap = leagueMapSchemaFor(options.leagues).parse(part.subgroup_leagues ?? {});
  let registered: Set<string> | null = null;
  if (part.entrants_synced_at) {
    const { data: rows, error } = await admin
      .from("omnium_entrants")
      .select("omnium_riders!inner(zwift_id)")
      .eq("edition_event_id", part.id);
    if (error) throw new Error(error.message);
    type Row = { omnium_riders: { zwift_id: string | null } | Array<{ zwift_id: string | null }> };
    registered = new Set(
      ((rows ?? []) as Row[])
        .map((row) => (Array.isArray(row.omnium_riders) ? row.omnium_riders[0] : row.omnium_riders)?.zwift_id)
        .filter((id): id is string => !!id),
    );
  }
  return data.subgroups.flatMap((subgroup) => {
    const league = leagueMap[subgroup.id];
    if (!league) return [];
    const route = subgroup.routeId ? routeSegments(subgroup.routeId, subgroup.laps) : null;
    return [{
      league,
      startAt: subgroup.startAt,
      route: route ? route.map(({ segmentId, name }) => ({ segmentId, name })) : null,
      entrants: subgroup.entrants.filter((e) => registered === null || registered.has(e.zwiftId)),
      results: subgroup.results.map((r) => ({ profileId: r.profileId, rank: r.rank, durationMs: r.durationMs })),
    }];
  });
}

export type ChampionshipLive =
  | { status: "waiting" | "no-zwift-event" | "unmapped"; part: { id: string; title: string } }
  | {
      status: "ok";
      part: { id: string; title: string; discipline: "scratch" | "crit" };
      fetchedAt: number;
      sprints: SprintPass[];
      pens: LivePen[];
      /** De route staat niet in de segmenttabel: geen tussensprints live. */
      noRoute: boolean;
    };

/** Hoe lang voor de start de live stand al ophaalt. */
const LIVE_LEAD_MS = 15 * 60 * 1000;

/**
 * De live stand van het onderdeel dat nu loopt, met dezelfde Zwift-data en
 * cache (15 s) als de ZRL- en Ladder-live.
 */
export async function loadChampionshipLive(admin: Admin, partId: string, now = Date.now()): Promise<ChampionshipLive> {
  const part = await loadPart(admin, partId);
  if (!part || (part.discipline !== "scratch" && part.discipline !== "crit")) throw new Error("Onderdeel niet gevonden.");
  const head = { id: part.id, title: part.title };
  if (!part.zwift_event_id) return { status: "no-zwift-event", part: head };
  if (Date.parse(part.starts_at) - LIVE_LEAD_MS > now) return { status: "waiting", part: head };
  const data = await loadLiveRaceData(part.zwift_event_id);
  const groups = await raceGroups(admin, part, data);
  if (!groups.length) return { status: "unmapped", part: head };

  const { data: season } = await admin
    .from("omnium_editions")
    .select("omnium_seasons!inner(scoring)")
    .eq("id", part.edition_id)
    .maybeSingle();
  const seasonRow = (season as { omnium_seasons: { scoring: unknown } | Array<{ scoring: unknown }> } | null)?.omnium_seasons;
  const scoring = resolveScoring((Array.isArray(seasonRow) ? seasonRow[0] : seasonRow)?.scoring);
  const excluded = part.sprint_excluded ?? [];
  const firstRoute = groups.find((g) => g.route)?.route ?? null;

  return {
    status: "ok",
    part: { ...head, discipline: part.discipline },
    fetchedAt: data.fetchedAt,
    sprints: part.discipline === "crit" && firstRoute ? activeSprintPasses(firstRoute, excluded) : [],
    pens: liveStandings({ discipline: part.discipline, groups, passages: data.passages, excluded, scoring }),
    noRoute: part.discipline === "crit" && !firstRoute,
  };
}
