// Vult de routebibliotheek: per Zwift-fietsroute het hoogteprofiel en de vorm
// uit de streams van het bijbehorende Strava-segment.
//
// Gedraagt zich als calibrateWatopiaCols: een pauze tussen de calls, stoppen bij
// een 429 en rapporteren hoeveel er nog te doen is, zodat een volgende klik
// verdergaat waar deze ophield. Zo blijft één ronde ruim binnen de Netlify-
// functietimeout en binnen de Strava-limieten. Watopia is voor iedereen gelijk,
// dus één sync bedient de hele club en daarna is er geen API-verkeer per lid.

import { routes } from "@/lib/zwift/routes";
import {
  checkProfile,
  elevationGainM,
  fetchSegmentStreams,
  profileFromStreams,
  shapeFromStreams,
  type ProfileCheck,
} from "@/lib/events/zwift-route-streams";

type SupabaseClient = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
};

export type RouteSyncOptions = {
  /** Bovengrens op het aantal routes deze ronde. */
  maxFetches?: number;
  /** Wandklokbudget in ms; de lus stopt zodra dit op is. */
  budgetMs?: number;
  /** Ook routes die al een profiel hebben opnieuw ophalen. */
  refreshAll?: boolean;
};

export type RouteSyncResult = {
  /** Routes die deze ronde een profiel kregen. */
  synced: number;
  /** Routes die het niet haalden (opgeslagen met sync_error). */
  failed: number;
  /** Routes die na deze ronde nog zonder profiel staan. */
  remaining: number;
  /** Opgehaald, maar het segment dekt niet dezelfde afstand als de route. */
  mismatched: number;
  rateLimited: boolean;
  /** Gestopt omdat het tijdbudget op was, niet omdat het werk klaar is. */
  budgetSpent: boolean;
  /** Oudste tijdstempel in de bibliotheek bij aanvang; toont of een sweep opschiet. */
  oldestSyncedAt?: string;
  notes: string[];
};

const PAUSE_MS = 200;
export const DEFAULT_MAX_FETCHES = 25;
/**
 * Een server action draait op Netlify in een functie van ~10 s. Een route kost
 * ophaal plus pauze, dus een aantal vooraf kiezen is gokken; een wandklokbudget
 * niet. Zelfde aanpak als followZwbMembers in zwift-club.ts.
 */
export const DEFAULT_BUDGET_MS = 7000;

type StoredRow = {
  route_id: number;
  synced_at: string | null;
  strava_segment_id: number | string | null;
};

/** Route-id → Strava-segment dat een beheerder zelf invulde. */
export type ManualSegments = ReadonlyMap<number, number>;

/**
 * zwift-data kent niet van elke route het segment (sinds 2.1 nog de Climb
 * Portal-routes); dan geldt wat in /beheer/zwift-routes is ingevuld.
 */
export function routeSegmentId(
  route: (typeof routes)[number],
  manual?: ManualSegments,
): number | null {
  return route.stravaSegmentId ?? manual?.get(route.id!) ?? null;
}

/** Routes waar een pacingplan iets aan heeft: fietsen, met een Strava-segment. */
export function syncableRoutes(manual?: ManualSegments) {
  return routes.filter(
    (route) => route.sports.includes("cycling") && routeSegmentId(route, manual),
  );
}

export function manualSegments(
  rows: Array<{ route_id: number | string; strava_segment_id: number | string | null }>,
): Map<number, number> {
  const manual = new Map<number, number>();
  for (const row of rows) {
    const segmentId = Number(row.strava_segment_id);
    if (row.strava_segment_id != null && segmentId > 0) {
      manual.set(Number(row.route_id), segmentId);
    }
  }
  return manual;
}

export async function syncZwiftRoutes(
  supabase: SupabaseClient,
  accessToken: string,
  options: RouteSyncOptions = {},
): Promise<RouteSyncResult> {
  const maxFetches = Math.max(1, options.maxFetches ?? DEFAULT_MAX_FETCHES);
  const budgetMs = Math.max(1000, options.budgetMs ?? DEFAULT_BUDGET_MS);
  const deadline = Date.now() + budgetMs;
  const { data, error } = await supabase
    .from("zwift_routes")
    .select("route_id, synced_at, strava_segment_id");
  if (error) throw new Error(error.message);

  const manual = manualSegments((data ?? []) as StoredRow[]);
  const candidates = syncableRoutes(manual);

  const syncedAt = new Map(
    ((data ?? []) as StoredRow[]).map((row) => [
      Number(row.route_id),
      row.synced_at,
    ]),
  );

  // Langst niet-ververste eerst, nooit-opgehaald bovenaan. Dat is wat een
  // "alles opnieuw" over meerdere klikken laat opschieten: zonder deze
  // volgorde begon elke klik weer bij dezelfde eerste vijftien routes en kwam
  // de sweep nooit verder dan dat.
  const todo = (
    options.refreshAll
      ? [...candidates]
      : candidates.filter((route) => !syncedAt.get(route.id!))
  ).sort((a, b) => {
    const left = syncedAt.get(a.id!) ?? "";
    const right = syncedAt.get(b.id!) ?? "";
    return left.localeCompare(right);
  });

  const result: RouteSyncResult = {
    synced: 0,
    failed: 0,
    mismatched: 0,
    remaining: todo.length,
    rateLimited: false,
    budgetSpent: false,
    notes: [],
  };

  for (const route of todo.slice(0, maxFetches)) {
    if (Date.now() >= deadline) {
      result.budgetSpent = true;
      break;
    }
    const segmentId = routeSegmentId(route, manual)!;
    const streams = await fetchSegmentStreams(segmentId, accessToken);

    if (!streams.ok && streams.rateLimited) {
      result.rateLimited = true;
      result.notes.push("Strava rate limit — de volgende ronde gaat verder.");
      break;
    }

    if (!streams.ok) {
      await writeRow(supabase, route, segmentId, null, null, null, streams.error);
      result.failed += 1;
      result.remaining -= 1;
      continue;
    }

    const profile = profileFromStreams(streams.streams);
    if (!profile) {
      await writeRow(
        supabase,
        route,
        segmentId,
        null,
        null,
        null,
        "Streams bevatten geen bruikbaar hoogteprofiel.",
      );
      result.failed += 1;
      result.remaining -= 1;
      continue;
    }

    const shape = shapeFromStreams(streams.streams);
    // De ongesmoothde som, puur ter vergelijking met wat zwift-data zegt.
    const rawElevationM = elevationGainM(streams.streams.altitude);
    const check = checkProfile({
      slug: route.slug,
      segmentId,
      expectedKm: route.distance,
      expectedElevationM: route.elevation,
      profile,
      shape,
    });
    // Alleen een afstandsverschil is een echt probleem: dan dekt het
    // Strava-segment niet dezelfde route en zou een pacingplan over het
    // verkeerde parcours gaan. Een hoogteverschil is vrijwel altijd een
    // meetconventie — zwift-data neemt de ruwe optelsom van ZwiftInsider over,
    // wij smoothen eerst en tellen ruis niet als klimwerk mee.
    if (!check.distanceOk) {
      result.mismatched += 1;
      result.notes.push(
        `${route.slug}: segment is ${check.streamKm.toFixed(1)} km, route is ${route.distance} km`,
      );
    }

    await writeRow(supabase, route, segmentId, profile, shape, check, null, rawElevationM);
    result.synced += 1;
    result.remaining -= 1;

    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }

  // Hoe ver de sweep is: de oudste tijdstempel die nog in de bibliotheek staat.
  // Loopt die op, dan schiet "alles opnieuw" op.
  const oldest = [...syncedAt.values()].filter(Boolean).sort()[0];
  if (oldest) result.oldestSyncedAt = oldest;

  return result;
}

async function writeRow(
  supabase: SupabaseClient,
  route: (typeof routes)[number],
  segmentId: number,
  profile: { distanceM: number[]; altitudeM: number[] } | null,
  shape: { lat: number[]; lon: number[] } | null,
  check: ProfileCheck | null,
  syncError: string | null = null,
  rawElevationM: number | null = null,
) {
  const now = new Date().toISOString();
  const { error } = await supabase.from("zwift_routes").upsert(
    {
      route_id: route.id,
      slug: route.slug,
      name: route.name,
      world: route.world,
      strava_segment_id: segmentId,
      profile,
      shape,
      profile_source: profile ? "strava_segment" : null,
      profile_distance_m: profile ? (profile.distanceM.at(-1) ?? null) : null,
      profile_elevation_m: profile
        ? Number(elevationGainM(profile.altitudeM).toFixed(1))
        : null,
      profile_raw_elevation_m:
        rawElevationM == null ? null : Number(rawElevationM.toFixed(1)),
      // Alleen een geslaagde ophaal telt als gesynchroniseerd; anders zou een
      // mislukte route de volgende ronde overgeslagen worden.
      synced_at: check ? now : null,
      sync_error:
        syncError ??
        (check && !check.distanceOk
          ? `Segment is ${check.streamKm.toFixed(1)} km, route is ${check.expectedKm} km.`
          : null),
      updated_at: now,
    },
    { onConflict: "route_id" },
  );
  if (error) throw new Error(error.message);
}
