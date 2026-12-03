// Zet het ZWBeter-blok in de Strava-beschrijving van net gereden ritten.
// Draait als laatste stap van de Strava-sync (src/lib/strava/client.ts), want
// daar zijn de activiteiten per definitie vers.
//
// De belasting per rit (Workout score) komt uit de Strava-activiteit zelf: TSS
// en IF worden berekend uit genormaliseerd vermogen en de FTP van het lid, zie
// lib/training/ride-metrics.ts. Eerder kwam die uit intervals.icu, maar dat
// geeft via de API niets terug voor activiteiten die daar via Strava
// binnenkwamen — precies de ritten waar dit blok over gaat. CTL, gereedscore en
// fitness-status komen wél uit intervals: die zitten in de wellness-reeks. De
// ZWBriljant-steen komt uit de eigen weeksnapshots (zwbriljant_snapshots).
//
// Twee harde grenzen, bewust niet optioneel:
//  - STRAVA_ZWB_SUMMARY_SINCE: ritten van vóór die datum raken we nooit aan.
//    Ontbreekt de variabele, dan doet deze module niets. Zonder die grens zou
//    een fullBackfill-run jaren historie willen herschrijven.
//  - een venster van 48 uur, zodat we alleen recent gereden ritten oppakken.
//
// Komen de ritten van een lid via intervals.icu terwijl Strava gekoppeld blijft
// (lib/intervals/ride-preference.ts), dan is de intervals-rit de kandidaat. Die
// draagt hetzelfde vermogen en dezelfde hartslag in `raw`; het Strava-id komt
// uit Strava's ritlijst (matchStravaRides). De boekhouding hangt aan het id van
// de intervals-rit, want strava_activity_summaries verwijst naar
// strava_activities.

import type { createAdminClient } from "@/lib/supabase/admin";
import {
  fetchRecentStravaActivities,
  fetchStravaActivityDetail,
  nearRateLimit,
  updateStravaActivityDescription,
  type StravaActivitySummary,
  type StravaRateLimitUsage,
} from "@/lib/strava/activity-api";
import { INTERVALS_RIDE_ID_CEILING } from "@/lib/intervals/ride-id";
import { ridesComeViaIntervals } from "@/lib/intervals/ride-preference";
import { isSameRide } from "@/lib/rides/same-ride";
import { isCyclingSportType } from "@/lib/strava/sports";
import { fetchIntervalsWellness } from "@/lib/intervals/client";
import { rideMetricsFromStrava } from "@/lib/training/ride-metrics";
import { loadFtpAt } from "@/lib/training/ftp-history";
import { loadHrBasis } from "@/lib/training/hr-load";
import { amsterdamDayKey } from "@/lib/training/zwbeterworden";
import {
  briljantSummaryFrom,
  buildZwbSummaryBlock,
  composeDescription,
  pickPlannedWorkout,
  stripZwbSummary,
  summaryHeader,
  summaryHash,
  type BriljantSummary,
} from "@/lib/training/strava-summary";
import { storedScore, type StoredSnapshot } from "@/lib/briljant/compare";
import { SCALE_VERSION } from "@/lib/briljant/norms";
import {
  ctlTrend,
  computeZwbStatus,
  eftpTrend,
  fitnessTrendFromDelta,
} from "@/lib/training/zwbeterworden";
import type { WellnessDevice } from "@/lib/training/wellness";
import {
  detectIntensityFromLoad,
  estimateTrainingLoad,
  normalizeWorkoutBlocks,
  type WorkoutIntensity,
} from "@/lib/training/workouts";
import { getClub } from "@/lib/club";

type Admin = ReturnType<typeof createAdminClient>;

/** Strava kapt of weigert een te lange beschrijving; dan schrijven we niets. */
const MAX_DESCRIPTION_LENGTH = 8000;

/** Ritten korter dan dit geleden slaan we over: Strava is nog aan het verwerken. */
const MIN_ACTIVITY_AGE_MS = 15 * 60 * 1000;

/** Na zoveel pogingen laten we een rit los, zodat een rij niet blijft hangen. */
const MAX_ATTEMPTS = 4;

export type SummaryWriteResult = {
  written: number;
  skipped: number;
  rateLimited: boolean;
  errors: string[];
};

const EMPTY_RESULT: SummaryWriteResult = {
  written: 0,
  skipped: 0,
  rateLimited: false,
  errors: [],
};

type CandidateRow = {
  id: number;
  name?: string | null;
  start_date: string;
  distance_m: number | string | null;
  moving_time_seconds: number | null;
  raw: unknown;
};

/**
 * Welke Strava-rit hoort bij welke intervals-rit: dezelfde start en afstand
 * (isSameRide). Elke Strava-rit hooguit één keer. Puur.
 */
export function matchStravaRides(
  candidates: Array<Pick<CandidateRow, "id" | "start_date" | "distance_m">>,
  activities: StravaActivitySummary[],
): Map<number, number> {
  const matches = new Map<number, number>();
  const taken = new Set<number>();
  for (const candidate of candidates) {
    const hit = activities.find(
      (activity) =>
        Number(activity.id) > 0 &&
        !taken.has(Number(activity.id)) &&
        Boolean(activity.start_date) &&
        isCyclingSportType(activity.sport_type ?? activity.type) &&
        isSameRide(candidate, {
          id: activity.id,
          start_date: String(activity.start_date),
          distance_m: activity.distance ?? null,
        }),
    );
    if (!hit) continue;
    taken.add(Number(hit.id));
    matches.set(candidate.id, Number(hit.id));
  }
  return matches;
}

type SummaryRow = {
  activity_id: number;
  summary_text: string | null;
  summary_hash: string | null;
  written_at: string | null;
  attempts: number;
};

type PlannedWorkoutRow = {
  id: string;
  scheduled_at: string;
  title: string | null;
  duration_minutes: number | null;
  intensity: string;
  structure_json: unknown;
};

/** Ondergrens uit de omgeving. Ongeldig of leeg betekent: feature uit. */
export function summarySinceDate(
  raw = process.env.STRAVA_ZWB_SUMMARY_SINCE,
): Date | null {
  const value = raw?.trim();
  if (!value) return null;
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function writeZwbSummariesForUser(
  admin: Admin,
  profileId: string,
  accessToken: string,
  options: { maxWrites?: number; maxAgeHours?: number } = {},
): Promise<SummaryWriteResult> {
  const clubTexts = (await getClub()).texts;
  const maxWrites = Math.max(0, options.maxWrites ?? 1);
  const since = summarySinceDate();
  if (maxWrites === 0 || !since) return EMPTY_RESULT;

  const now = Date.now();
  const maxAgeHours = Math.max(1, options.maxAgeHours ?? 48);
  const windowStart = new Date(
    Math.max(since.getTime(), now - maxAgeHours * 3600_000),
  );

  const viaIntervals = await ridesComeViaIntervals(admin, profileId);
  const candidateQuery = admin
    .from("strava_activities")
    .select("id, name, start_date, distance_m, moving_time_seconds, raw")
    .eq("profile_id", profileId);
  const { data: candidateRows } = await (viaIntervals
    ? candidateQuery.lte("id", INTERVALS_RIDE_ID_CEILING)
    : // Negatieve id's komen uit de CSV/GPX-import en bestaan niet bij Strava.
      candidateQuery.gt("id", 0)
  )
    .gte("start_date", windowStart.toISOString())
    .lte("start_date", new Date(now - MIN_ACTIVITY_AGE_MS).toISOString())
    .order("start_date", { ascending: false })
    .limit(10);

  const candidates = (candidateRows ?? []) as CandidateRow[];
  if (candidates.length === 0) return EMPTY_RESULT;

  const { data: summaryRows } = await admin
    .from("strava_activity_summaries")
    .select("activity_id, summary_text, summary_hash, written_at, attempts")
    .in(
      "activity_id",
      candidates.map((c) => c.id),
    );
  const summaries = new Map(
    ((summaryRows ?? []) as SummaryRow[]).map((row) => [row.activity_id, row]),
  );

  const open = candidates.filter((candidate) => {
    const row = summaries.get(candidate.id);
    return !row || (!row.written_at && row.attempts < MAX_ATTEMPTS);
  });
  // Niets te doen: terug vóór elke netwerkcall. Dit houdt de meeste cron-runs
  // gratis, en dat is nodig — Strava's rate limit geldt per applicatie.
  if (open.length === 0) return EMPTY_RESULT;

  const [{ data: intervalsConn }, { data: profile }] = await Promise.all([
    admin
      .from("intervals_connections")
      .select("api_key, athlete_id, wellness_opt_in")
      .eq("profile_id", profileId)
      .maybeSingle(),
    admin
      .from("profiles")
      .select("sex, wellness_device, ftp_watts")
      .eq("id", profileId)
      .maybeSingle(),
  ]);
  // CTL, gereedscore en fitness-status komen uit de wellness-reeks van
  // intervals.icu. Zonder die koppeling zou de halve blok "-" zijn, en zo'n blok
  // publiceren we niet onder de clubnaam. De belasting per rit komt wél uit
  // Strava: intervals geeft daar voor Strava-activiteiten niets voor terug.
  if (!intervalsConn?.api_key || !intervalsConn?.athlete_id) {
    return { ...EMPTY_RESULT, skipped: open.length };
  }

  const result: SummaryWriteResult = {
    written: 0,
    skipped: 0,
    rateLimited: false,
    errors: [],
  };
  const [ftpAt, hrBasis] = await Promise.all([
    loadFtpAt(admin, profileId, profile?.ftp_watts == null ? null : Number(profile.ftp_watts)),
    loadHrBasis(admin, profileId),
  ]);

  const wellness = await fetchIntervalsWellness(
    intervalsConn.api_key,
    intervalsConn.athlete_id,
    120,
  ).catch(() => []);
  const zwbStatus = computeZwbStatus(wellness, {
    wellnessOptIn: Boolean(intervalsConn.wellness_opt_in),
    sex: profile?.sex ?? null,
    wellnessDevice: (profile?.wellness_device ?? null) as WellnessDevice | null,
  });
  const fitnessTrend = fitnessTrendFromDelta(
    eftpTrend(wellness, 90).delta,
    ctlTrend(wellness, 42),
  );

  const briljant = await loadBriljantSummary(admin, profileId);

  const oldestCandidate = open[open.length - 1];
  const { data: workoutRows } = await admin
    .from("training_workouts")
    .select("id, scheduled_at, title, duration_minutes, intensity, structure_json")
    .is("superseded_at", null)
    .eq("profile_id", profileId)
    .gte(
      "scheduled_at",
      new Date(
        new Date(oldestCandidate.start_date).getTime() - 36 * 3600_000,
      ).toISOString(),
    );
  const plannedWorkouts = (workoutRows ?? []) as PlannedWorkoutRow[];

  let usage: StravaRateLimitUsage | null = null;
  // Zonder ritten van Strava zelf: het Strava-id per intervals-rit. Eén call,
  // en alleen als er een rit openstaat.
  let stravaIds: Map<number, number> | null = null;
  if (viaIntervals) {
    const oldestStart = Date.parse(oldestCandidate.start_date);
    const listed = await fetchRecentStravaActivities(
      accessToken,
      (oldestStart - 3600_000) / 1000,
    );
    if (!listed.ok) {
      result.errors.push(listed.error);
      result.rateLimited = listed.rateLimited;
      return result;
    }
    usage = listed.usage;
    stravaIds = matchStravaRides(open, listed.activities);
  }

  for (const candidate of open) {
    if (result.written >= maxWrites) break;
    if (nearRateLimit(usage)) {
      result.rateLimited = true;
      break;
    }

    const existing = summaries.get(candidate.id);
    const attempts = existing?.attempts ?? 0;
    const activityStart = new Date(candidate.start_date);
    // De FTP van de ritdag, voor de rit én de training ertegenover (0175).
    const ftpWatts = ftpAt(amsterdamDayKey(activityStart));
    // Belasting uit de rit zelf: TSS en IF uit genormaliseerd vermogen en de FTP
    // van het lid. Zonder vermogensmeter komt de TSS uit de hartslag; zonder
    // allebei blijft de belasting leeg en valt die regel uit het blok.
    const metrics = rideMetricsFromStrava(
      candidate.raw,
      candidate.moving_time_seconds,
      ftpWatts,
      hrBasis,
    );
    const activityMinutes = metrics.movingMinutes;
    const actualLoad = metrics.tss;
    const matchedWorkout = pickPlannedWorkout(
      plannedWorkouts,
      activityStart,
      activityMinutes,
      candidate.name ?? null,
    );

    const plannedLoad = matchedWorkout
      ? estimateTrainingLoad(
          normalizeWorkoutBlocks(
            matchedWorkout.structure_json,
            // training_workouts.intensity is via een CHECK beperkt tot deze set.
            matchedWorkout.intensity as WorkoutIntensity,
          ),
          ftpWatts,
        )
      : null;
    const block = buildZwbSummaryBlock({
      briljantName: clubTexts.modules.rennersniveau,
      betterWord: clubTexts.words.beter,
      activityId: candidate.id,
      plannedTitle: matchedWorkout?.title ?? null,
      plannedIntensity: matchedWorkout?.intensity ?? null,
      plannedMinutes: matchedWorkout?.duration_minutes ?? null,
      plannedLoad,
      actualLoad,
      detectedIntensity: detectIntensityFromLoad(actualLoad, activityMinutes),
      ctl: zwbStatus.ctl,
      briljant,
      readinessLevel: zwbStatus.advice.level,
      readinessTitle: zwbStatus.advice.title,
      readinessScore: zwbStatus.readiness.score,
      fitnessTrend,
    });

    // Claim de rij: written_at is het slot. Lukt dit niet, dan was een andere
    // run ons voor — de cron en een interactieve sync kunnen elkaar raken.
    const claimed = await claimSummary(admin, {
      activity_id: candidate.id,
      profile_id: profileId,
      workout_id: matchedWorkout?.id ?? null,
      attempts: attempts + 1,
    });
    if (!claimed) {
      result.skipped++;
      continue;
    }

    // Staat de rit (nog) niet op Strava, dan telt dat als poging; na
    // MAX_ATTEMPTS laten we hem los.
    const stravaId = stravaIds ? (stravaIds.get(candidate.id) ?? null) : candidate.id;
    if (stravaId == null) {
      await releaseSummary(admin, candidate.id, "Geen Strava-rit gevonden.");
      result.skipped++;
      continue;
    }

    const detail = await fetchStravaActivityDetail(accessToken, stravaId);
    usage = detail.usage ?? usage;
    if (!detail.ok) {
      await releaseSummary(admin, candidate.id, detail.error);
      result.errors.push(detail.error);
      if (detail.rateLimited) result.rateLimited = true;
      if (detail.rateLimited || detail.authFailed) break;
      continue;
    }

    const base = stripZwbSummary(
      detail.detail.description,
      existing?.summary_text,
      summaryHeader(clubTexts.words.beter),
    );
    const next = composeDescription(base, block);
    if (next === (detail.detail.description ?? "")) {
      // Staat er al goed. Claim bevestigen zonder Strava-call.
      await finishSummary(admin, candidate.id, block);
      result.skipped++;
      continue;
    }
    if (next.length > MAX_DESCRIPTION_LENGTH) {
      const message = "Beschrijving te lang voor Strava.";
      await releaseSummary(admin, candidate.id, message);
      result.errors.push(message);
      continue;
    }

    const put = await updateStravaActivityDescription(
      accessToken,
      stravaId,
      next,
    );
    usage = put.usage ?? usage;
    if (!put.ok) {
      await releaseSummary(admin, candidate.id, put.error);
      result.errors.push(put.error);
      if (put.rateLimited) result.rateLimited = true;
      if (put.rateLimited || put.authFailed) break;
      continue;
    }

    await finishSummary(admin, candidate.id, block);
    result.written++;
  }

  return result;
}

/**
 * De ZWBriljant-steen voor het blok, uit de bewaarde weeksnapshots. Alleen als
 * het lid zijn steen deelt (zwbriljant_preferences.visible, standaard aan): wie
 * hem voor clubgenoten verbergt, wil hem ook niet openbaar op Strava. Fouten zijn
 * stil; dan valt het blok terug op CTL.
 */
async function loadBriljantSummary(
  admin: Admin,
  profileId: string,
): Promise<BriljantSummary | null> {
  const [{ data: preference }, { data: profile }, { data: rows, error }] = await Promise.all([
    admin
      .from("zwbriljant_preferences")
      .select("visible")
      .eq("profile_id", profileId)
      .maybeSingle(),
    admin.from("profiles").select("sex").eq("id", profileId).maybeSingle(),
    admin
      .from("zwbriljant_snapshots")
      .select("week, facets, consistency, provenance")
      .eq("profile_id", profileId)
      .eq("provenance->>scale", SCALE_VERSION)
      .order("week", { ascending: false })
      .limit(8),
  ]);
  if ((preference as { visible: boolean } | null)?.visible === false) return null;
  if (error || !rows) return null;
  const snapshots = (
    rows as Array<{
      week: string;
      facets: unknown;
      consistency: number | string | null;
      provenance: { durability?: "test" | "ritten" } | null;
    }>
  ).map((row) => {
    const facets = (row.facets ?? {}) as StoredSnapshot["facets"];
    const consistency = row.consistency == null ? null : Number(row.consistency);
    return {
      week: row.week,
      facets,
      consistency,
      score: storedScore(facets, consistency),
      durability: row.provenance?.durability,
    };
  });
  const sex = (profile as { sex: string | null } | null)?.sex;
  return briljantSummaryFrom(snapshots, amsterdamDayKey(), sex === "man" || sex === "vrouw" ? sex : null);
}

/**
 * Zet written_at, maar alleen als die nog leeg is. Nul rijen terug betekent dat
 * een andere run de rit al onder handen heeft.
 */
async function claimSummary(
  admin: Admin,
  row: {
    activity_id: number;
    profile_id: string;
    workout_id: string | null;
    attempts: number;
  },
): Promise<boolean> {
  await admin.from("strava_activity_summaries").upsert(
    {
      activity_id: row.activity_id,
      profile_id: row.profile_id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "activity_id", ignoreDuplicates: true },
  );

  const { data } = await admin
    .from("strava_activity_summaries")
    .update({
      written_at: new Date().toISOString(),
      workout_id: row.workout_id,
      attempts: row.attempts,
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("activity_id", row.activity_id)
    .is("written_at", null)
    .select("activity_id");
  return (data ?? []).length > 0;
}

/** Geeft de claim terug zodat een volgende run het opnieuw kan proberen. */
async function releaseSummary(admin: Admin, activityId: number, error: string) {
  await admin
    .from("strava_activity_summaries")
    .update({
      written_at: null,
      last_error: error.slice(0, 500),
      updated_at: new Date().toISOString(),
    })
    .eq("activity_id", activityId);
}

async function finishSummary(admin: Admin, activityId: number, block: string) {
  await admin
    .from("strava_activity_summaries")
    .update({
      summary_text: block,
      summary_hash: summaryHash(block),
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("activity_id", activityId);
}
