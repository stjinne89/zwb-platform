import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUserAccess } from "@/lib/auth/permissions";
import { dsRaceCard, dsRaceCardFilename, sauceRouteName, type DsCardFormat } from "@/lib/ds/race-card";
import { zrlFormatFromTitle, zrlFormatFromZwift } from "@/lib/events/zrl-format";
import { withParentRoute } from "@/lib/events/route-source";
import { loadPacingRoute } from "@/lib/pacing/route-loader";
import { archPowerupList } from "@/lib/race-briefing/arches";
import { routeKeyPoints } from "@/lib/race-briefing/route";
import { segmentIdsForRoute } from "@/lib/race-briefing/segment-bests";
import { archPowerups, powerupChances, powerupsDisabled, startingPowerup } from "@/lib/zwift/powerups";
import { createClient } from "@/lib/supabase/server";

// Racekaart voor de Sauce-mod Director Sportif (src/lib/ds/race-card.ts). Voor
// ingelogde leden; het event wordt met hun eigen rechten gelezen. Een ZRL-race
// heeft de route van de eigen subgroep al op het event staan (zrl-route-sync).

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

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const access = await getCurrentUserAccess(supabase);
  if (!access.user) return new NextResponse("unauthorized", { status: 401 });

  const { data: event } = await supabase.from("events").select(EVENT_FIELDS).eq("id", id).maybeSingle();
  if (!event) return new NextResponse("not found", { status: 404 });
  const { data: parent } = event.parent_event_id
    ? await supabase.from("events").select("gpx_path, zwift_route_id, laps").eq("id", event.parent_event_id).maybeSingle()
    : { data: null };
  const routeEvent = withParentRoute(event, parent);
  if (!routeEvent.zwift_route_id) return new NextResponse("no zwift route", { status: 404 });

  const result = await loadPacingRoute(supabase, routeEvent);
  if (!result.ok) return new NextResponse("route not loaded", { status: 404 });
  const loaded = result.loaded;
  const routeName = loaded.routeName ? sauceRouteName(loaded.routeName, loaded.world, Number(routeEvent.zwift_route_id)) : null;
  if (!routeName) return new NextResponse("route not loaded", { status: 404 });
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

  return new NextResponse(JSON.stringify(card, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${dsRaceCardFilename(routeName, event.start_at)}"`,
      "cache-control": "private, no-store",
    },
  });
}
