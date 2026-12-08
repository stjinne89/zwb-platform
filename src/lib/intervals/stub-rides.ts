// Fietsritten die intervals.icu via Strava kreeg, rechtstreeks bij Strava ophalen.
//
// intervals.icu geeft een activiteit die het van Strava kreeg niet via de API
// vrij: ZWB ziet alleen een lege rij met het Strava-id. Bij een lid met "Ritten
// via intervals.icu" en een Strava-koppeling viel zo'n rit tussen wal en schip:
// intervals.icu gaf hem niet door, en de Strava-webhook slaat ritten van deze
// leden over. Aanleiding: twee Whoop-ritten van Stijn op 2026-12-08, via Strava
// in intervals.icu.
//
// stub-types.ts zoekt het soort van elke lege rij al op. Is dat een fietsrit die
// ZWB nog niet heeft, dan haalt deze stap hem met de gewone Strava-import op
// (ingestStravaActivity). Niet bij de webhook: op dat moment weet ZWB nog niet of
// intervals.icu dezelfde rit ook rechtstreeks van het toestel krijgt, en een
// Zwift-rit zou dan dubbel binnenkomen.
//
// Een rit die ZWB zo ophaalt, krijgt STRAVA_STUB_RIDE_MARKER in `raw`. Zet het
// lid de keuze uit, dan gaat hij weg met de intervals-ritten (dropIntervalsRides),
// zodat de eerste Strava-sync de hele periode opnieuw ophaalt.

import { isCyclingSportType } from "@/lib/strava/sports";
import type { StravaActivitySummary } from "@/lib/strava/activity-api";
import { hasActivityScope } from "@/lib/strava/scope";
import { isDuplicateRecording, type RideSpan } from "@/lib/rides/same-ride";
import {
  STRAVA_STUB_IMPORT_KEY,
  STRAVA_STUB_TYPE_KEY,
  UNREADABLE_LOOKBACK_DAYS,
} from "@/lib/training/unreadable-rides";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

/** Zoveel ritten per lid per run; de volgende run gaat verder. */
export const MAX_STUB_RIDES_PER_RUN = 5;

/** Sleutel in `raw` van een rit in strava_activities die via deze stap binnenkwam. */
export const STRAVA_STUB_RIDE_MARKER = "zwb_stub_import_at";

/** Waarom een lege rij niet wordt opgehaald; komt onder STRAVA_STUB_IMPORT_KEY. */
export type StubSkipReason = "duplicate" | "dismissed" | "gone" | "not_cycling" | "incomplete";

export type StubRow = {
  intervals_id: string;
  start_date_local: string;
  raw: Record<string, unknown>;
};

export type StubImportPlan = {
  /** Strava-id's om op te halen, de nieuwste eerst. */
  importIds: string[];
  /** Per intervals-id van de lege rij: waarom niet. */
  skip: Map<string, StubSkipReason>;
};

/** Het Strava-id van een lege rij: het id van de rij is dat van Strava. */
export function stubStravaId(stub: StubRow): string {
  return String(stub.raw.id ?? stub.intervals_id);
}

/** Puur: een lege rij die we zouden willen ophalen, op het soort na. */
export function isStubRideCandidate(stub: StubRow): boolean {
  const sport = stub.raw[STRAVA_STUB_TYPE_KEY];
  return (
    typeof sport === "string" &&
    isCyclingSportType(sport) &&
    stub.raw[STRAVA_STUB_IMPORT_KEY] == null
  );
}

/**
 * Puur: welke lege rijen ZWB bij Strava ophaalt.
 *
 * - Staat de rit al in strava_activities (zelfde id), dan niets: geen import en
 *   geen reden, want hij is er al.
 * - Door het lid weggehaald als dubbele opname: niet terugzetten.
 * - Niet in de lijst van Strava: weg of privé.
 * - Volgens de lijst geen fietsrit (meer).
 * - Overlapt met een rit die ZWB al heeft, uit welke bron ook (isDuplicateRecording):
 *   dubbel. Ook twee lege rijen van dezelfde rit halen we maar één keer op.
 * - Anders ophalen, tot `max`; de rest komt de volgende run.
 */
export function planStubImports(input: {
  stubs: readonly StubRow[];
  listed: readonly StravaActivitySummary[];
  existing: readonly RideSpan[];
  dismissed: ReadonlySet<string>;
  max?: number;
}): StubImportPlan {
  const max = input.max ?? MAX_STUB_RIDES_PER_RUN;
  const byId = new Map(input.listed.map((activity) => [String(activity.id), activity]));
  const existingIds = new Set(input.existing.map((ride) => String(ride.id)));
  const compare: RideSpan[] = [...input.existing];
  const plan: StubImportPlan = { importIds: [], skip: new Map() };

  const newestFirst = [...input.stubs].sort((a, b) =>
    String(b.start_date_local).localeCompare(String(a.start_date_local)),
  );
  for (const stub of newestFirst) {
    if (!isStubRideCandidate(stub)) continue;
    const stravaId = stubStravaId(stub);
    if (existingIds.has(stravaId)) continue;
    if (input.dismissed.has(stravaId)) {
      plan.skip.set(stub.intervals_id, "dismissed");
      continue;
    }
    const summary = byId.get(stravaId);
    if (!summary?.start_date) {
      plan.skip.set(stub.intervals_id, "gone");
      continue;
    }
    if (!isCyclingSportType(summary.sport_type || summary.type)) {
      plan.skip.set(stub.intervals_id, "not_cycling");
      continue;
    }
    const span: RideSpan = {
      id: stravaId,
      start_date: summary.start_date,
      distance_m: summary.distance ?? null,
      moving_time_seconds: summary.moving_time ?? null,
    };
    if (compare.some((ride) => isDuplicateRecording(span, ride))) {
      plan.skip.set(stub.intervals_id, "duplicate");
      continue;
    }
    if (plan.importIds.length >= max) continue;
    plan.importIds.push(stravaId);
    compare.push(span);
  }
  return plan;
}

async function markStub(admin: Admin, profileId: string, stub: StubRow, reason: StubSkipReason) {
  await admin
    .from("intervals_activities")
    .update({ raw: { ...stub.raw, [STRAVA_STUB_IMPORT_KEY]: reason } })
    .eq("profile_id", profileId)
    .eq("intervals_id", stub.intervals_id);
}

async function markImportedRide(admin: Admin, rideId: number, now: Date) {
  const { data } = await admin.from("strava_activities").select("raw").eq("id", rideId).maybeSingle();
  const raw = (data?.raw && typeof data.raw === "object" ? data.raw : {}) as Record<string, unknown>;
  await admin
    .from("strava_activities")
    .update({ raw: { ...raw, [STRAVA_STUB_RIDE_MARKER]: now.toISOString() } })
    .eq("id", rideId);
}

/**
 * Haalt de fietsritten op die intervals.icu de laatste twee weken via Strava
 * kreeg en die ZWB nog niet heeft. Geeft de id's van de opgeslagen ritten terug.
 * Niet kritiek: bij een fout blijft alles zoals het was en probeert de volgende
 * run het opnieuw. Ritten van leden die rechtstreeks via Strava binnenkomen gaan
 * voor: de stap stopt als het Strava-budget van de app krap wordt.
 */
export async function importStravaStubRides(
  admin: Admin,
  profileId: string,
  now = new Date(),
): Promise<number[]> {
  const since = new Date(now.getTime() - UNREADABLE_LOOKBACK_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const { data: stubRows, error } = await admin
    .from("intervals_activities")
    .select("intervals_id, start_date_local, raw")
    .eq("profile_id", profileId)
    .is("type", null)
    .eq("raw->>source", "STRAVA")
    .not(`raw->>${STRAVA_STUB_TYPE_KEY}`, "is", null)
    .is(`raw->>${STRAVA_STUB_IMPORT_KEY}`, null)
    .gte("start_date_local", since);
  if (error || !stubRows?.length) return [];
  const candidates = (stubRows as StubRow[]).filter(isStubRideCandidate);
  if (candidates.length === 0) return [];

  // Wat ZWB al heeft rond deze dagen, uit welke bron ook; een dag marge voor de
  // tijdzone.
  const oldest = candidates.map((stub) => String(stub.start_date_local).slice(0, 10)).sort()[0];
  const from = new Date(Date.parse(`${oldest}T00:00:00Z`) - 86_400_000).toISOString();
  const { data: existingRows, error: existingError } = await admin
    .from("strava_activities")
    .select("id, start_date, distance_m, moving_time_seconds")
    .eq("profile_id", profileId)
    .gte("start_date", from);
  if (existingError) return [];
  const existing = (existingRows ?? []) as RideSpan[];
  const existingIds = new Set(existing.map((ride) => String(ride.id)));
  const open = candidates.filter((stub) => !existingIds.has(stubStravaId(stub)));
  if (open.length === 0) return [];

  const { data: connection } = await admin
    .from("strava_connections")
    .select(
      "profile_id, strava_athlete_id, access_token, refresh_token, expires_at, scope, revoked_at",
    )
    .eq("profile_id", profileId)
    .maybeSingle();
  if (!connection || connection.revoked_at || !hasActivityScope(connection.scope)) return [];

  const [{ accessTokenFor }, { fetchRecentStravaActivities }, budget, { dismissedRideIds }, ingest] =
    await Promise.all([
      import("@/lib/strava/client"),
      import("@/lib/strava/activity-api"),
      import("@/lib/strava/rate-limit-budget"),
      import("@/lib/rides/dismissed"),
      import("@/lib/strava/ingest-activity"),
    ]);
  const budgetLeft = async () =>
    !budget.shouldPauseForRateLimit(await budget.loadRateLimitUsage(admin)).pause;
  if (!(await budgetLeft())) return [];

  const token = await accessTokenFor(admin, connection);
  const { stubListAfterUnix } = await import("@/lib/intervals/stub-types");
  const listed = await fetchRecentStravaActivities(token, stubListAfterUnix(open), {
    perPage: 200,
  });
  if (!listed.ok) return [];

  const dismissed = await dismissedRideIds(admin, profileId, open.map(stubStravaId));
  const plan = planStubImports({ stubs: open, listed: listed.activities, existing, dismissed });
  const stubByStravaId = new Map(open.map((stub) => [stubStravaId(stub), stub]));

  for (const [intervalsId, reason] of plan.skip) {
    const stub = open.find((row) => row.intervals_id === intervalsId);
    if (stub) await markStub(admin, profileId, stub, reason);
  }

  const stored: number[] = [];
  for (const stravaId of plan.importIds) {
    if (!(await budgetLeft())) break;
    const outcome = await ingest.ingestStravaActivity(
      admin,
      { profileId, stravaAthleteId: Number(connection.strava_athlete_id) },
      Number(stravaId),
      token,
    );
    const stub = stubByStravaId.get(stravaId);
    if (outcome.status === "stored") {
      await markImportedRide(admin, outcome.activityId, now);
      stored.push(outcome.activityId);
    } else if (outcome.status === "removed" && stub) {
      await markStub(admin, profileId, stub, outcome.reason === "gone" ? "gone" : "not_cycling");
    } else if (outcome.status === "skipped" && stub) {
      await markStub(admin, profileId, stub, outcome.reason.includes("weggehaald") ? "dismissed" : "incomplete");
    } else if (outcome.status === "rate_limited" || outcome.status === "auth_failed") {
      break;
    }
    // "failed": de volgende run probeert het opnieuw.
  }
  return stored;
}
