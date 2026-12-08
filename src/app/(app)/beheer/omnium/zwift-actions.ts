"use server";
import { revalidatePath } from "next/cache";
import { requireOmniumAccess } from "@/lib/omnium/access";
import { fetchZwiftEvent } from "@/lib/events/zwift-club";
import { leagueMapSchemaFor, mapSubgroups, type LeagueMap } from "@/lib/omnium/zwift-mapping";
import { seasonOfPart, subgroupOptions } from "@/lib/omnium/season-of";
import { syncOmniumEntrants } from "@/lib/omnium/zwift-entrants";
import { eventRoute, sprintSegmentOptions } from "@/lib/omnium/segment-results";
import { routeSprintPasses } from "@/lib/omnium/championship-race";

type Admin = Awaited<ReturnType<typeof requireOmniumAccess>>["admin"];

/** Apart gelezen, zodat de andere onderdelen blijven werken zolang 0190 er niet is. */
async function sprintSegmentId(admin: Admin, partId: string): Promise<string | null> {
  const { data, error } = await admin.from("omnium_edition_events").select("zwift_segment_id").eq("id", partId).single();
  if (error) throw new Error(error.message);
  return (data.zwift_segment_id as string | null) ?? null;
}

export async function loadZwiftGroups(partId: string) {
  try {
    const { admin } = await requireOmniumAccess();
    const { data, error } = await admin
      .from("omnium_edition_events")
      .select("zwift_event_id, subgroup_leagues, discipline, sprint_excluded")
      .eq("id", partId)
      .single();
    if (error) throw new Error(error.message);
    if (!data.zwift_event_id) throw new Error("Vul eerst het Zwift-event-ID in.");
    const event = await fetchZwiftEvent(data.zwift_event_id);
    const sprint = data.discipline === "sprint";
    // Puntenrace: elke segmentdoorkomst op de route is een tussensprint (0389).
    const route = data.discipline === "crit" ? eventRoute(event) : null;
    const options = subgroupOptions(await seasonOfPart(admin, partId));
    // Een opgeslagen indeling die niet bij de klassen past (soort gewisseld) telt niet.
    const stored = leagueMapSchemaFor(options.leagues).safeParse(data.subgroup_leagues);
    return {
      ok: true as const,
      eventId: String(data.zwift_event_id),
      leagues: options.leagues,
      groups: mapSubgroups(event, stored.success ? stored.data : {}, options),
      segments: sprint ? sprintSegmentOptions(event) : null,
      segmentId: sprint ? await sprintSegmentId(admin, partId) : null,
      passes: route ? (route.route ? routeSprintPasses(route.route) : []) : null,
      mixedRoutes: route?.mixed ?? false,
      excluded: ((data.sprint_excluded as number[] | null) ?? []),
    };
  } catch (e) { return { ok: false as const, error: e instanceof Error ? e.message : "Ophalen mislukt." }; }
}

/**
 * `segmentId` alleen bij de Sprint Quali, `excluded` alleen bij de puntenrace;
 * undefined laat de kolom ongemoeid.
 */
export async function saveZwiftGroups(partId: string, eventId: string, mapping: LeagueMap, segmentId?: string | null, excluded?: number[]) {
  try {
    const { admin } = await requireOmniumAccess();
    const options = subgroupOptions(await seasonOfPart(admin, partId));
    const parsed = leagueMapSchemaFor(options.leagues).parse(mapping);
    const event = await fetchZwiftEvent(eventId);
    const groups = mapSubgroups(event, parsed, options);
    if (groups.some((g) => !g.league)) throw new Error("Kies voor elke subgroep een league.");
    if (segmentId && !sprintSegmentOptions(event).some((s) => s.segmentId === segmentId)) {
      throw new Error("Dit segment ligt niet op de route van het Zwift-event.");
    }
    let sprintColumns = {};
    if (excluded !== undefined) {
      const route = eventRoute(event).route;
      if (!route) throw new Error("Route onbekend: geen tussensprints.");
      const passes = routeSprintPasses(route);
      const clean = [...new Set(excluded)].filter((index) => Number.isInteger(index) && index >= 0 && index < passes.length).sort((a, b) => a - b);
      sprintColumns = { sprint_excluded: clean, sprint_count: passes.length - clean.length };
    }
    const { data, error } = await admin
      .from("omnium_edition_events")
      .update({
        subgroup_leagues: parsed,
        zwift_subgroup_ids: groups.map((group) => group.id),
        ...(segmentId === undefined ? {} : { zwift_segment_id: segmentId }),
        ...sprintColumns,
      })
      .eq("id", partId)
      .eq("zwift_event_id", eventId)
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Event-ID gewijzigd; laad de subgroepen opnieuw.");
    return { ok: true as const };
  } catch (e) { return { ok: false as const, error: e instanceof Error ? e.message : "Opslaan mislukt." }; }
}

export async function syncEntrantsAction(editionId: string) {
  try {
    const { admin } = await requireOmniumAccess();
    const result = await syncOmniumEntrants(admin, editionId);
    revalidatePath("/omnium", "layout");
    revalidatePath(`/beheer/omnium/${editionId}`);
    return { ok: true as const, ...result };
  } catch (e) { return { ok: false as const, error: e instanceof Error ? e.message : "Ophalen mislukt." }; }
}
