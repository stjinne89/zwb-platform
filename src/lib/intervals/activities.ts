import type { createAdminClient } from "@/lib/supabase/admin";
import { fetchIntervalsActivities, type IntervalsActivity } from "@/lib/intervals/client";
import { STRAVA_STUB_IMPORT_KEY, STRAVA_STUB_TYPE_KEY } from "@/lib/training/unreadable-rides";

type Admin = ReturnType<typeof createAdminClient>;

/** Hoe oud de opgeslagen belasting mag zijn voordat we opnieuw ophalen. */
export const ACTIVITY_SYNC_MAX_AGE_MS = 6 * 60 * 60 * 1000;
/** Korter voor het krachtspoor: wie net uit de sportschool komt en de app
 * opent, moet zijn training zien, en de krachtregel moet hem kennen. */
export const STRENGTH_SYNC_MAX_AGE_MS = 15 * 60 * 1000;

function positive(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Arbeid in kilojoules. intervals.icu levert dit niet onder één vaste naam, dus
 * we proberen de bekende varianten en vallen anders terug op vermogen x tijd.
 */
export function kilojoulesFromActivity(activity: IntervalsActivity) {
  const joules = positive(activity.icu_joules) ?? positive(activity.joules);
  if (joules) return Math.round(joules / 1000);
  const kilojoules = positive(activity.kilojoules);
  if (kilojoules) return Math.round(kilojoules);
  const watts = positive(activity.average_watts) ?? positive(activity.icu_average_watts);
  const seconds = positive(activity.moving_time);
  if (watts && seconds) return Math.round((watts * seconds) / 1000);
  return null;
}

export function toRow(profileId: string, activity: IntervalsActivity) {
  const startDate = String(activity.start_date_local ?? "").slice(0, 10);
  if (!activity.id || !startDate) return null;
  return {
    profile_id: profileId,
    intervals_id: String(activity.id),
    start_date_local: startDate,
    name: activity.name ?? null,
    type: activity.type ?? null,
    moving_time_seconds: positive(activity.moving_time),
    distance_m: positive(activity.distance),
    elevation_gain_m: positive(activity.total_elevation_gain),
    training_load: positive(activity.icu_training_load),
    intensity: positive(activity.icu_intensity),
    average_watts: positive(activity.average_watts) ?? positive(activity.icu_average_watts),
    normalized_watts:
      positive(activity.icu_weighted_avg_watts) ?? positive(activity.weighted_average_watts),
    average_hr: positive(activity.average_heartrate),
    max_hr: positive(activity.max_heartrate),
    average_cadence: positive(activity.average_cadence),
    kilojoules: kilojoulesFromActivity(activity),
    ftp_watts: positive(activity.icu_ftp),
    raw: activity as unknown as Record<string, unknown>,
    synced_at: new Date().toISOString(),
  };
}

/**
 * Een lege Strava-rij krijgt bij een lid met Strava-koppeling het soort
 * activiteit van Strava zelf in `raw` (stub-types.ts), en soms de reden waarom
 * ZWB de rit niet bij Strava ophaalde (stub-rides.ts). De upsert vervangt `raw`
 * elke run; zonder deze stap zou ZWB dat elk uur opnieuw moeten vragen.
 */
const KEPT_STUB_KEYS = [STRAVA_STUB_TYPE_KEY, STRAVA_STUB_IMPORT_KEY] as const;

async function keepStravaStubTypes(
  admin: Admin,
  profileId: string,
  rows: Array<{ intervals_id: string; type: string | null; raw: Record<string, unknown> }>,
) {
  const stubs = rows.filter(
    (row) => !row.type && String(row.raw.source ?? "").toUpperCase() === "STRAVA",
  );
  if (stubs.length === 0) return;
  const { data, error } = await admin
    .from("intervals_activities")
    .select(
      `intervals_id, sport:raw->>${STRAVA_STUB_TYPE_KEY}, skip:raw->>${STRAVA_STUB_IMPORT_KEY}`,
    )
    .eq("profile_id", profileId)
    .in(
      "intervals_id",
      stubs.map((row) => row.intervals_id),
    )
    .not(`raw->>${STRAVA_STUB_TYPE_KEY}`, "is", null);
  // Mislukt dit, dan vraagt de volgende run het soort gewoon opnieuw.
  if (error) return;
  const known = new Map(
    ((data ?? []) as Array<{ intervals_id: string; sport: string | null; skip: string | null }>).map(
      (row) => [row.intervals_id, [row.sport, row.skip] as const],
    ),
  );
  for (const row of stubs) {
    const values = known.get(row.intervals_id);
    if (!values) continue;
    const kept: Record<string, string> = {};
    KEPT_STUB_KEYS.forEach((key, index) => {
      if (values[index]) kept[key] = values[index]!;
    });
    row.raw = { ...row.raw, ...kept };
  }
}

/**
 * Haalt de laatste N dagen activiteiten op en werkt de opgeslagen rijen bij.
 * Geeft de opgehaalde lijst ook terug, zodat de ritten-sync (ride-sync.ts) er
 * geen tweede call voor hoeft te doen.
 */
export async function syncIntervalsActivities(
  admin: Admin,
  connection: { profile_id: string; athlete_id: string; api_key: string },
  days = 120,
) {
  const activities = await fetchIntervalsActivities(
    connection.api_key,
    connection.athlete_id,
    days,
  );
  const rows = activities.flatMap((activity) => {
    const row = toRow(connection.profile_id, activity);
    return row ? [row] : [];
  });
  if (rows.length === 0) return { synced: 0, activities };
  await keepStravaStubTypes(admin, connection.profile_id, rows);

  const { error } = await admin
    .from("intervals_activities")
    .upsert(rows, { onConflict: "profile_id,intervals_id" });
  if (error) throw new Error(error.message);
  return { synced: rows.length, activities };
}

export type ActivityLoadRow = {
  intervals_id: string;
  start_date_local: string;
  name: string | null;
  type: string | null;
  moving_time_seconds: number | null;
  training_load: number | null;
  intensity: number | null;
  normalized_watts: number | null;
  kilojoules: number | null;
  average_watts?: number | null;
  average_hr?: number | null;
  max_hr?: number | null;
  average_cadence?: number | null;
};

// weeklyLoad staat in @/lib/training/ride-metrics: de weekbelasting wordt nu uit
// Strava-ritten opgebouwd, omdat intervals.icu voor Strava-activiteiten niets
// teruggeeft. De functie werkt met beide rijvormen.
