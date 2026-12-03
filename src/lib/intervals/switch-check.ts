// Controle vóór ritten via intervals.icu: komen de ritten daar echt binnen?
//
// intervals.icu geeft activiteiten die het zelf van Strava kreeg alleen als stub
// door (isStravaStub). Een lid dat zijn ritten alleen via Strava naar intervals.icu
// stuurt, krijgt na de overstap dus niets meer binnen. Bij Karen (2026-12-02)
// bleek dat pas achteraf. Deze controle vergelijkt vooraf de Strava-ritten die al
// in ZWB staan met wat intervals.icu over dezelfde periode echt teruggeeft.
//
// De beslissing is puur (intervalsCoverage), het ophalen zit in
// checkIntervalsCoverage.

import { fetchIntervalsActivities } from "@/lib/intervals/client";
import {
  intervalsActivityToRideRow,
  isStravaStub,
  type IntervalsRideInput,
} from "@/lib/intervals/rides";
import { isDuplicateRecording, type RideSpan } from "@/lib/rides/same-ride";
import { isCyclingSportType } from "@/lib/strava/sports";

/** Zo ver kijken we terug. */
export const SWITCH_CHECK_DAYS = 60;
/** Ritten van de laatste dag tellen niet: die kunnen nog onderweg zijn. */
const SETTLE_MS = 86400_000;
/** Onder dit aantal ritten zegt de vergelijking te weinig. */
export const SWITCH_CHECK_MIN_RIDES = 2;
/** Zoveel van de Strava-ritten moet intervals.icu zelf hebben. */
export const SWITCH_CHECK_MIN_SHARE = 0.5;

export const SWITCH_BLOCKED_ERROR =
  "intervals.icu krijgt je ritten via Strava. Koppel Garmin of Zwift rechtstreeks.";
export const SWITCH_UNREACHABLE_ERROR =
  "intervals.icu gaf geen antwoord. Probeer het later opnieuw.";

export type IntervalsCoverage = {
  /** Strava-ritten in ZWB binnen het venster. */
  stravaRides: number;
  /** Daarvan ook als bruikbare rit bij intervals.icu. */
  covered: number;
  /** Fietsritten die intervals.icu alleen als Strava-stub kent. */
  stubs: number;
  /** Bruikbare fietsritten bij intervals.icu. */
  usable: number;
  ok: boolean;
};

export function intervalsCoverage(
  profileId: string,
  stravaRides: readonly RideSpan[],
  activities: readonly IntervalsRideInput[],
  now: Date = new Date(),
): IntervalsCoverage {
  const from = now.getTime() - SWITCH_CHECK_DAYS * 86400_000;
  const until = now.getTime() - SETTLE_MS;
  const inWindow = (start: string | null | undefined) => {
    const at = start ? Date.parse(start) : NaN;
    return Number.isFinite(at) && at >= from && at <= until;
  };

  const rows = activities
    .map((activity) => intervalsActivityToRideRow(profileId, activity, { now }))
    .filter((row): row is NonNullable<typeof row> => row != null);
  const stubs = activities.filter(
    (activity) =>
      isStravaStub(activity) &&
      (!activity.type || isCyclingSportType(activity.type)) &&
      inWindow(activity.start_date ?? activity.start_date_local),
  ).length;
  const usable = rows.filter((row) => inWindow(row.start_date)).length;

  const strava = stravaRides.filter((ride) => inWindow(ride.start_date));
  const covered = strava.filter((ride) =>
    rows.some((row) => isDuplicateRecording(ride, row)),
  ).length;

  // Genoeg Strava-ritten om te vergelijken: minstens de helft moet bij
  // intervals.icu zelf binnenkomen. Anders (weinig of geen ritten in ZWB) geven
  // de stubs de doorslag: meer stubs dan echte ritten is dezelfde situatie.
  const ok =
    strava.length >= SWITCH_CHECK_MIN_RIDES
      ? covered / strava.length >= SWITCH_CHECK_MIN_SHARE
      : stubs < SWITCH_CHECK_MIN_RIDES || usable >= stubs;

  return { stravaRides: strava.length, covered, stubs, usable, ok };
}

/**
 * Haalt de Strava-ritten uit ZWB en de activiteiten uit intervals.icu op en
 * beslist. Geeft een korte foutmelding terug als het niet doorgaat; de uitleg
 * staat op /hulp.
 */
export async function checkIntervalsCoverage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  profileId: string,
  connection: { api_key: string | null; athlete_id: string | null },
  now: Date = new Date(),
): Promise<{ ok: true; coverage: IntervalsCoverage } | { ok: false; error: string; coverage?: IntervalsCoverage }> {
  if (!connection.api_key || !connection.athlete_id) {
    return { ok: false, error: "Koppel eerst intervals.icu." };
  }

  let activities: IntervalsRideInput[];
  try {
    activities = (await fetchIntervalsActivities(
      connection.api_key,
      connection.athlete_id,
      SWITCH_CHECK_DAYS,
    )) as IntervalsRideInput[];
  } catch {
    return { ok: false, error: SWITCH_UNREACHABLE_ERROR };
  }

  const since = new Date(now.getTime() - SWITCH_CHECK_DAYS * 86400_000).toISOString();
  const { data } = await admin
    .from("strava_activities")
    .select("id, start_date, distance_m, moving_time_seconds, sport_type")
    .eq("profile_id", profileId)
    .gt("id", 0)
    .gte("start_date", since);
  const stravaRides = ((data ?? []) as Array<RideSpan & { sport_type: string | null }>).filter(
    (ride) => !ride.sport_type || isCyclingSportType(ride.sport_type),
  );

  const coverage = intervalsCoverage(profileId, stravaRides, activities ?? [], now);
  return coverage.ok
    ? { ok: true, coverage }
    : { ok: false, error: SWITCH_BLOCKED_ERROR, coverage };
}
