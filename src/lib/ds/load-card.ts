// De racekaart van een kalenderevent, voor de download op de eventpagina en
// voor de race-analyse met een DS-opname. Leest het event met de rechten van de
// meegegeven client.

import type { SupabaseClient } from "@supabase/supabase-js";
import { dsRaceCard, sauceRouteName, type DsCardFormat, type DsRaceCard } from "@/lib/ds/race-card";
import { zrlFormatFromTitle, zrlFormatFromZwift } from "@/lib/events/zrl-format";
import { withParentRoute } from "@/lib/events/route-source";
import { loadPacingRoute } from "@/lib/pacing/route-loader";
import { archPowerupList } from "@/lib/race-briefing/arches";
import { routeKeyPoints } from "@/lib/race-briefing/route";
import { segmentIdsForRoute } from "@/lib/race-briefing/segment-bests";
import { archPowerups, powerupChances, powerupsDisabled, startingPowerup } from "@/lib/zwift/powerups";

const EVENT_FIELDS =
  "id, title, type, start_at, gpx_path, distance_km, elevation_m, zwift_event_id, zwift_route_id, laps, parent_event_id, zwift_event_type, zwift_rules, zwift_tags";

function formatOf(event: { type: string; title: string; zwift_event_type: string | null; zwift_tags: string[] | null }): DsCardFormat {
  if (event.type === "zrl") {
    const format = zrlFormatFromZwift({ tags: event.zwift_tags, eventType: event.zwift_event_type }) ?? zrlFormatFromTitle(event.title);
    if (format) return format;
  }
  if (event.zwift_event_type === "TEAM_TIME_TRIAL") return "ttt";
  if (event.zwift_event_type === "TIME_TRIAL") return "tt";
  return "race";
}

/** De tags van het event en alle subgroepen staan samen; verschillen de bogen per subgroep, dan weten we ze niet. */
function archTags(tags: string[] | null): string[] | null {
  const archs = new Set((tags ?? []).filter((tag) => tag.split("=")[0].trim().toLowerCase() === "arch_powerup"));
  return archs.size > 1 ? null : tags;
}

export type DsCardOutcome =
  | { status: "ok"; card: DsRaceCard; routeName: string; startAt: string | null }
  | { status: "not-found" | "no-route" };

export async function loadDsRaceCard(supabase: SupabaseClient, eventId: string): Promise<DsCardOutcome> {
  const { data: event } = await supabase.from("events").select(EVENT_FIELDS).eq("id", eventId).maybeSingle();
  if (!event) return { status: "not-found" };
  const { data: parent } = event.parent_event_id
    ? await supabase.from("events").select("gpx_path, zwift_route_id, laps").eq("id", event.parent_event_id).maybeSingle()
    : { data: null };
  const routeEvent = withParentRoute(event, parent);
  if (!routeEvent.zwift_route_id) return { status: "no-route" };

  const result = await loadPacingRoute(supabase, routeEvent);
  if (!result.ok) return { status: "no-route" };
  const loaded = result.loaded;
  const routeName = loaded.routeName ? sauceRouteName(loaded.routeName, loaded.world, Number(routeEvent.zwift_route_id)) : null;
  if (!routeName) return { status: "no-route" };
  const keyPoints = routeKeyPoints({
    segments: loaded.route.segments,
    accents: loaded.route.accents,
    totalKm: loaded.route.totalKm,
    laps: Number(routeEvent.laps) || 1,
    lapSegments: loaded.lapSegments,
  });

  const tags = event.zwift_tags as string[] | null;
  const noPowerups = powerupsDisabled(event.zwift_rules, tags);
  const known = archTags(tags);
  const arches = noPowerups
    ? []
    : archPowerupList({
        segments: keyPoints.segments,
        totalKm: keyPoints.totalKm,
        arches: known ? archPowerups(known) : null,
        start: known ? startingPowerup(known) : null,
        random: known !== null && (powerupChances(tags)?.length ?? 0) > 0,
      });

  const card = dsRaceCard({
    eventId: event.id,
    title: event.title,
    startAt: event.start_at,
    routeName,
    totalKm: keyPoints.totalKm,
    format: formatOf(event),
    segments: keyPoints.segments,
    segmentIds: segmentIdsForRoute(Number(routeEvent.zwift_route_id)),
    arches,
  });
  return { status: "ok", card, routeName, startAt: event.start_at };
}
