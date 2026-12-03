// Wat is een lege Strava-rij in intervals.icu eigenlijk?
//
// intervals.icu geeft van een activiteit die het via Strava kreeg alleen het
// Strava-id en de starttijd door. Een wandeling of krachttraining die alleen in
// Strava staat, lijkt zo op een gemiste rit, en het trainerssignaal "Ritten
// onleesbaar" ging daarop af terwijl alle ritten binnenkwamen (Stijn,
// 2026-12-03). Heeft het lid nog een Strava-koppeling, dan vraagt ZWB het soort
// bij Strava op: één lijst-call per lid, en alleen als er een lege rij zonder
// soort ligt. Het soort komt in `raw` (STRAVA_STUB_TYPE_KEY); activities.ts
// neemt het bij elke volgende run mee.
//
// Zonder Strava-koppeling (Henk, Karen) kan dit niet: dan blijft het soort leeg
// en telt de rij als rit.

import { hasActivityScope } from "@/lib/strava/scope";
import type { StravaActivitySummary } from "@/lib/strava/activity-api";
import {
  STRAVA_STUB_TYPE_KEY,
  STRAVA_STUB_TYPE_UNKNOWN,
  UNREADABLE_LOOKBACK_DAYS,
} from "@/lib/training/unreadable-rides";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

export type UnlabelledStub = {
  intervals_id: string;
  start_date_local: string;
  raw: Record<string, unknown>;
};

/**
 * Puur: het soort per lege rij. Het id van de lege rij is het Strava-id. Staat
 * de activiteit niet in de lijst, dan is ze weg of privé: "unknown", zodat ZWB
 * het niet elk uur opnieuw vraagt.
 */
export function stubSportTypes(
  stubs: readonly UnlabelledStub[],
  listed: readonly StravaActivitySummary[],
): Map<string, string> {
  const byId = new Map(listed.map((activity) => [String(activity.id), activity]));
  const out = new Map<string, string>();
  for (const stub of stubs) {
    const stravaId = String(stub.raw.id ?? stub.intervals_id);
    const activity = byId.get(stravaId);
    out.set(stub.intervals_id, activity?.sport_type || activity?.type || STRAVA_STUB_TYPE_UNKNOWN);
  }
  return out;
}

/** Puur: vanaf wanneer de lijst bij Strava moet beginnen (een dag marge). */
export function stubListAfterUnix(stubs: readonly UnlabelledStub[]): number {
  const oldest = stubs
    .map((stub) => String(stub.start_date_local).slice(0, 10))
    .sort()[0];
  return Date.parse(`${oldest}T00:00:00Z`) / 1000 - 86_400;
}

/**
 * Zoekt het soort op van de lege rijen van de laatste twee weken. Niet
 * kritiek: elke fout laat de rijen zonder soort, en dan telt het signaal ze als
 * rit, zoals voorheen.
 */
export async function labelStravaStubs(
  admin: Admin,
  profileId: string,
  now = new Date(),
): Promise<number> {
  const since = new Date(now.getTime() - UNREADABLE_LOOKBACK_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const { data: stubRows, error } = await admin
    .from("intervals_activities")
    .select("intervals_id, start_date_local, raw")
    .eq("profile_id", profileId)
    .is("type", null)
    .eq("raw->>source", "STRAVA")
    .is(`raw->>${STRAVA_STUB_TYPE_KEY}`, null)
    .gte("start_date_local", since);
  if (error || !stubRows?.length) return 0;
  const stubs = stubRows as UnlabelledStub[];

  const { data: connection } = await admin
    .from("strava_connections")
    .select(
      "profile_id, strava_athlete_id, access_token, refresh_token, expires_at, scope, revoked_at",
    )
    .eq("profile_id", profileId)
    .maybeSingle();
  if (!connection || connection.revoked_at || !hasActivityScope(connection.scope)) return 0;

  const [{ accessTokenFor }, { fetchRecentStravaActivities }, budget] = await Promise.all([
    import("@/lib/strava/client"),
    import("@/lib/strava/activity-api"),
    import("@/lib/strava/rate-limit-budget"),
  ]);
  // Strava's limiet geldt voor de hele app: ritten van leden gaan voor.
  if (budget.shouldPauseForRateLimit(await budget.loadRateLimitUsage(admin)).pause) return 0;

  const token = await accessTokenFor(admin, connection);
  const listed = await fetchRecentStravaActivities(token, stubListAfterUnix(stubs), {
    perPage: 200,
  });
  if (!listed.ok) return 0;

  const types = stubSportTypes(stubs, listed.activities);
  let labelled = 0;
  for (const stub of stubs) {
    const sport = types.get(stub.intervals_id);
    if (!sport) continue;
    const { error: updateError } = await admin
      .from("intervals_activities")
      .update({ raw: { ...stub.raw, [STRAVA_STUB_TYPE_KEY]: sport } })
      .eq("profile_id", profileId)
      .eq("intervals_id", stub.intervals_id);
    if (!updateError) labelled += 1;
  }
  return labelled;
}
