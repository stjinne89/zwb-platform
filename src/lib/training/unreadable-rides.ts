// Ritten die ZWB via intervals.icu niet kan lezen.
//
// Uploadt een lid zijn ritten naar Strava en haalt intervals.icu ze daar weer
// op, dan geeft intervals.icu ze niet via de API vrij: de activiteit komt binnen
// als lege rij met alleen een datum en `source: "STRAVA"` (zie de `_note` in
// `raw`). Komen de ritten van zo'n lid via intervals.icu bij ZWB binnen (geen
// Strava-koppeling, of Strava met "Ritten via intervals.icu"), dan ziet ZWB ze
// nooit: geen naleving, geen beoordeling, geen bijsturing. Doorlichting
// 2026-12: 42% van de intervals-activiteiten in 8 weken, één lid met een schema
// en 0 van 30 trainingen herkend.
//
// Het lid zelf kreeg op 2026-11-19 eenmalig een pop-up (0343,
// `STRAVA_STUB_NOTICE`); dit is het signaal voor de trainer, dat ook nieuwe
// gevallen vangt.
//
// Wie zijn toestel zowel rechtstreeks als via Strava aan intervals.icu koppelt,
// heeft van elke rit een leesbare kopie naast de lege. Daarom telt alleen een
// dag met een lege rij en géén leesbare activiteit.

import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

/** Hoe ver terug we kijken. Twee weken: lang genoeg voor een paar ritten. */
export const UNREADABLE_LOOKBACK_DAYS = 14;
/** Vanaf zoveel dagen met alleen onleesbare activiteiten geldt het als patroon. */
export const UNREADABLE_MIN_COUNT = 2;

export type IntervalsActivityStub = {
  profile_id: string;
  start_date_local: string;
  type: string | null;
  source: string | null;
  note?: string | null;
};

export type StravaLink = {
  profile_id: string;
  rides_via_intervals: boolean | null;
};

/** Een activiteit die intervals.icu van Strava kreeg en niet vrijgeeft. */
export function isUnreadableStravaStub(
  row: Pick<IntervalsActivityStub, "type" | "source" | "note">,
) {
  // Zelfde herkenning als isStravaStub in lib/intervals/rides.ts.
  return !row.type && (String(row.source ?? "").toUpperCase() === "STRAVA" || Boolean(row.note));
}

/**
 * Pure kern: per lid het aantal dagen met alleen onleesbare activiteiten, voor
 * leden van wie ZWB de ritten via intervals.icu leest en die het minimum halen.
 */
export function pickUnreadableRideProfiles(
  activities: IntervalsActivityStub[],
  stravaLinks: StravaLink[],
  minCount = UNREADABLE_MIN_COUNT,
): Map<string, number> {
  // Met een gewone Strava-koppeling komen de ritten van Strava zelf; de lege
  // rijen in intervals.icu doen er dan niet toe.
  const readsStrava = new Set(
    stravaLinks.filter((link) => !link.rides_via_intervals).map((link) => link.profile_id),
  );
  const stubDays = new Set<string>();
  const readableDays = new Set<string>();
  for (const row of activities) {
    if (readsStrava.has(row.profile_id)) continue;
    const key = `${row.profile_id}|${String(row.start_date_local ?? "").slice(0, 10)}`;
    (isUnreadableStravaStub(row) ? stubDays : readableDays).add(key);
  }
  const counts = new Map<string, number>();
  for (const key of stubDays) {
    if (readableDays.has(key)) continue;
    const profileId = key.slice(0, key.indexOf("|"));
    counts.set(profileId, (counts.get(profileId) ?? 0) + 1);
  }
  for (const [profileId, count] of counts) {
    if (count < minCount) counts.delete(profileId);
  }
  return counts;
}

export async function unreadableRideProfiles(
  admin: Admin,
  profileIds: string[],
  now = new Date(),
): Promise<Map<string, number>> {
  if (profileIds.length === 0) return new Map();
  const since = new Date(now.getTime() - UNREADABLE_LOOKBACK_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const [activities, strava, intervals] = await Promise.all([
    admin
      .from("intervals_activities")
      .select("profile_id, start_date_local, type, source:raw->>source, note:raw->>_note")
      .in("profile_id", profileIds)
      .gte("start_date_local", since),
    admin
      .from("strava_connections")
      .select("profile_id, revoked_at")
      .in("profile_id", profileIds),
    // "Ritten via intervals.icu" (0299) staat op de intervals-koppeling.
    admin
      .from("intervals_connections")
      .select("profile_id, rides_via_intervals")
      .in("profile_id", profileIds),
  ]);
  // Een gemiste koppeling zou elk lid als "zonder Strava" tellen; liever geen
  // signaal dan een vals signaal.
  const error = activities.error ?? strava.error ?? intervals.error;
  if (error) throw error;

  const viaIntervals = new Set(
    ((intervals.data ?? []) as StravaLink[])
      .filter((row) => row.rides_via_intervals)
      .map((row) => row.profile_id),
  );
  const links: StravaLink[] = ((strava.data ?? []) as { profile_id: string; revoked_at: string | null }[])
    .filter((row) => !row.revoked_at)
    .map((row) => ({ profile_id: row.profile_id, rides_via_intervals: viaIntervals.has(row.profile_id) }));

  return pickUnreadableRideProfiles((activities.data ?? []) as IntervalsActivityStub[], links);
}
