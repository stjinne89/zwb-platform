// Koppelt een gereden rit aan de geplande workout van die dag, zet de workout op
// 'completed' en legt een momentopname van de cijfers vast. Dat is de basis onder
// het bevestigscherm van het lid en de beoordelingsrij van de trainer.
//
// De cijfers komen uit strava_activities, niet uit intervals.icu: dat laatste
// geeft via de API niets terug voor activiteiten die daar via Strava zijn
// binnengekomen (zie ride-metrics.ts). CTL en de gereedscore komen wél uit
// intervals — die zitten in de wellness-reeks, en die is niet geblokkeerd.
//
// Bewust los van strava_activity_summaries: die tabel wordt alleen gevuld als
// STRAVA_ZWB_SUMMARY_SINCE is gezet én het lid Strava activity:write heeft gegeven.

import type { createAdminClient } from "@/lib/supabase/admin";
import { fetchIntervalsWellness, type IntervalsWellness } from "@/lib/intervals/client";
import { sendNotificationToMembers } from "@/lib/push/send";
import {
  COMPLIANCE_LABELS,
  complianceVerdict,
  loadPercentage,
  loadRidePairings,
  markExcludedRides,
  pairWorkoutsWithRides,
  type ComplianceVerdict,
} from "@/lib/training/compliance";
import {
  EMPTY_RIDE_METRICS,
  rideMetricsFromStrava,
  STRAVA_RIDE_COLUMNS,
  type RideMetrics,
  type StravaRideRow,
} from "@/lib/training/ride-metrics";
import { targetHint } from "@/lib/training/targets";
import type { WellnessDevice } from "@/lib/training/wellness";
import type { ZoneTimes } from "@/lib/training/zone-times";
import {
  detectIntensityFromLoad,
  estimateTrainingLoad,
  intensityLabel,
  normalizeWorkoutBlocks,
  type WorkoutIntensity,
} from "@/lib/training/workouts";
import { amsterdamDayKey, computeZwbStatus } from "@/lib/training/zwbeterworden";
import { loadFtpAt, type FtpAt } from "@/lib/training/ftp-history";
import { loadHrBasis, type HrBasis } from "@/lib/training/hr-load";
import { loadRideRpe, writeRideRpe } from "@/lib/training/ride-rpe";
import { canJoinRide, withRideParts } from "@/lib/training/ride-parts";
import { daysBetween, shiftDays } from "@/lib/training/season";

type Admin = ReturnType<typeof createAdminClient>;

/** Hoe ver terug we workouts nog aan een rit proberen te koppelen. */
export const COMPLETION_WINDOW_DAYS = 7;

/**
 * Hoe ver vooruit een lid een rit met de hand aan een training kan hangen: de
 * training van vrijdag al op donderdag gereden. De detectie koppelt nooit
 * vooruit; een extra rit mag een geplande training niet ongemerkt opeisen.
 */
export const LINK_AHEAD_DAYS = 7;

/**
 * Momentopname bij een afgeronde workout. CTL en de gereedscore worden nergens
 * bewaard en komen per request live uit intervals.icu; zonder snapshot zou het
 * bevestigscherm elke keer andere getallen tonen dan op de dag van de rit.
 */
export type WorkoutMetricsSnapshot = {
  tss: number | null;
  intensityFactor: number | null;
  normalizedWatts: number | null;
  averageWatts: number | null;
  averageHr: number | null;
  maxHr: number | null;
  averageCadence: number | null;
  movingMinutes: number | null;
  /** Zonder vermogensmeter blijft IF leeg en komt de TSS uit hartslag. */
  hasPowerMeter: boolean;
  plannedMinutes: number | null;
  plannedLoad: number | null;
  plannedTitle: string;
  plannedIntensity: string;
  /** Leesbare samenvatting van het doel: zone/% en, indien bekend, wattage. */
  targetSummary: string;
  targetType: string;
  ctlBefore: number | null;
  ctlAfter: number | null;
  readinessScore: number | null;
  readinessLevel: number | null;
  readinessTitle: string | null;
  loadPct: number | null;
  verdict: ComplianceVerdict;
  /**
   * Gewicht van het lid op het moment van de momentopname, voor W/kg. Sinds
   * september 2026; oudere momentopnames rekenen met het huidige gewicht.
   */
  weightKg?: number | null;
  /** Gemeten tijd per Zwift-zone, later aangevuld uit intervals.icu; zie zone-times.ts. */
  zoneTimes?: ZoneTimes;
};

export type PlannedWorkoutRow = {
  id: string;
  profile_id: string;
  trainer_id: string | null;
  scheduled_at: string;
  title: string;
  duration_minutes: number | null;
  intensity: string;
  target_type: string;
  structure_json: unknown;
  intervals_event_id: string | null;
};

/**
 * Beschrijft het doel van de workout in één regel: het type doel plus de band
 * van het zwaarste blok, en het wattage daarbij als de FTP bekend is.
 */
export function targetSummaryFor(
  workout: Pick<PlannedWorkoutRow, "intensity" | "structure_json" | "target_type">,
  ftpWatts: number | null,
): string {
  const blocks = normalizeWorkoutBlocks(
    workout.structure_json,
    workout.intensity as WorkoutIntensity,
  );
  const key = blocks
    .filter((block) => block.intensity !== "rest" && block.intensity !== "recovery")
    .sort((a, b) => b.durationMinutes - a.durationMinutes)[0];
  if (!key) return intensityLabel(workout.intensity);

  const hint = targetHint({
    ftpWatts,
    intensity: key.intensity,
    target: key.target,
    notes: key.notes,
  });
  return [intensityLabel(key.intensity), key.target || null, hint]
    .filter(Boolean)
    .join(" · ");
}

/** CTL van de dag ervoor en van de dag zelf, uit de wellness-reeks. */
export function ctlAround(
  wellness: IntervalsWellness[],
  dayKey: string,
): { before: number | null; after: number | null } {
  const sorted = [...wellness].sort((a, b) => a.id.localeCompare(b.id));
  const onOrBefore = (key: string) =>
    [...sorted].reverse().find((row) => row.id <= key && row.ctl != null)?.ctl ?? null;
  const previousDay = new Date(`${dayKey}T12:00:00Z`);
  previousDay.setUTCDate(previousDay.getUTCDate() - 1);
  return {
    before: onOrBefore(previousDay.toISOString().slice(0, 10)),
    after: onOrBefore(dayKey),
  };
}

export function buildMetricsSnapshot({
  workout,
  ride,
  ftpWatts,
  hr = null,
  weightKg = null,
  ctl,
  readiness,
}: {
  workout: PlannedWorkoutRow;
  ride: StravaRideRow | null;
  ftpWatts: number | null;
  /** Voor de TSS uit hartslag van een rit zonder vermogensmeter. */
  hr?: HrBasis | null;
  weightKg?: number | null;
  ctl: { before: number | null; after: number | null };
  readiness: { score: number | null; level: number | null; title: string | null };
}): WorkoutMetricsSnapshot {
  const blocks = normalizeWorkoutBlocks(
    workout.structure_json,
    workout.intensity as WorkoutIntensity,
  );
  const plannedLoad = blocks.length > 0 ? estimateTrainingLoad(blocks, ftpWatts) : null;
  const metrics: RideMetrics = ride
    ? rideMetricsFromStrava(ride.raw, ride.moving_time_seconds, ftpWatts, hr)
    : EMPTY_RIDE_METRICS;
  const loadPct = loadPercentage(metrics.tss, plannedLoad);

  return {
    tss: metrics.tss,
    intensityFactor: metrics.intensityFactor,
    normalizedWatts: metrics.normalizedWatts,
    averageWatts: metrics.averageWatts,
    averageHr: metrics.averageHr,
    maxHr: metrics.maxHr,
    averageCadence: metrics.averageCadence,
    movingMinutes: metrics.movingMinutes,
    hasPowerMeter: metrics.hasPowerMeter,
    plannedMinutes: workout.duration_minutes ?? null,
    plannedLoad,
    plannedTitle: workout.title,
    plannedIntensity: workout.intensity,
    targetSummary: targetSummaryFor(workout, ftpWatts),
    targetType: workout.target_type,
    ctlBefore: ctl.before,
    ctlAfter: ctl.after,
    readinessScore: readiness.score,
    readinessLevel: readiness.level,
    readinessTitle: readiness.title,
    loadPct,
    verdict: complianceVerdict(loadPct, Boolean(ride)),
    weightKg,
  };
}

/**
 * Samenvatting voor het pushbericht aan de trainer: naleving, de gereden zone,
 * de belasting en wat het lid zelf invulde. metrics_json staat in de database op
 * `{}` tot een rit is gekoppeld, dus alles is optioneel — een bericht zonder
 * cijfers is nog altijd beter dan geen bericht.
 */
export function reviewNotificationBody(
  metricsJson: unknown,
  rpe: number | null,
  feel: string | null,
): string {
  const metrics = (metricsJson ?? null) as Partial<WorkoutMetricsSnapshot> | null;
  const parts: string[] = [];

  if (metrics?.verdict) {
    parts.push(
      metrics.loadPct == null
        ? COMPLIANCE_LABELS[metrics.verdict]
        : `${COMPLIANCE_LABELS[metrics.verdict]} · ${metrics.loadPct}%`,
    );
  }
  const zone = detectIntensityFromLoad(
    metrics?.tss ?? null,
    metrics?.movingMinutes ?? null,
  );
  if (zone) parts.push(intensityLabel(zone));
  if (metrics?.tss != null) parts.push(`${Math.round(metrics.tss)} TSS`);
  if (rpe) parts.push(`RPE ${Math.max(1, Math.min(10, Math.round(rpe)))}`);
  if (feel) parts.push(`voelde ${feel}`);

  return parts.length > 0 ? parts.join(" · ") : "Training bevestigd.";
}

export type CompletionResult = {
  completed: number;
  refreshed: number;
  notified: number;
  /** Ten onrechte afgeronde workouts die weer op 'gepland' staan. */
  reverted: number;
};

/**
 * Zet een workout terug op 'gepland' en gooit de lege rapportage weg. Alleen als
 * het lid er zelf nog niets in heeft gezet: RPE, gevoel of een opmerking maken
 * de rapportage van het lid, en die blijft.
 */
async function revertEmptyCompletion(
  admin: Admin,
  workoutId: string,
  profileId: string,
): Promise<boolean> {
  const { data: deleted } = await admin
    .from("training_workout_reports")
    .delete()
    .eq("workout_id", workoutId)
    .eq("profile_id", profileId)
    .is("athlete_confirmed_at", null)
    .is("athlete_rpe", null)
    .is("athlete_feel", null)
    .is("athlete_report", null)
    .is("trainer_feedback", null)
    .select("id");
  if ((deleted ?? []).length === 0) return false;

  await admin
    .from("training_workouts")
    .update({ status: "planned" })
    .eq("id", workoutId)
    .eq("status", "completed");
  return true;
}

type ExistingReport = {
  workout_id: string;
  athlete_confirmed_at: string | null;
  paired_activity_id: string | null;
  metrics_json: Partial<WorkoutMetricsSnapshot> | null;
  athlete_rpe?: number | null;
};

export { pairWorkoutsWithRides, type WorkoutForPairing } from "@/lib/training/compliance";

/**
 * Laat trainingen los waarvan de rit niet meer bestaat: in Strava verwijderd, of
 * weggevallen bij de sync. Zonder dit bleef de training op gereden staan met een
 * rit die nergens meer te zien was, en kon het lid er geen andere rit aan hangen
 * (melding eigenaar, 15 september 2026).
 *
 * Wat het lid invulde en feedback van de trainer blijven staan: vaak is de
 * verwijderde rit een dubbele upload en hoort die beleving bij de rit die blijft.
 * Rit, cijfers en het bevestigmoment gaan weg; koppelt de detectie of het lid er
 * een andere rit aan, dan vraagt het bevestigscherm het opnieuw, met de oude
 * antwoorden al ingevuld. Een rapportage zonder enige invoer verdwijnt.
 *
 * Alleen ritten die echt weg zijn: een id dat nog in strava_activities staat,
 * blijft ongemoeid. Geeft het aantal losgelaten trainingen terug.
 */
export async function releaseDeletedRides(
  admin: Admin,
  profileId: string,
  activityIds: Array<string | number>,
): Promise<number> {
  const ids = [...new Set(activityIds.map(String))];
  if (ids.length === 0) return 0;

  const { data: existing, error } = await admin
    .from("strava_activities")
    .select("id")
    .eq("profile_id", profileId)
    .in("id", ids);
  if (error) return 0;
  const present = new Set(((existing ?? []) as Array<{ id: number }>).map((row) => String(row.id)));
  const gone = ids.filter((id) => !present.has(id));
  if (gone.length === 0) return 0;

  const { data: removed } = await admin
    .from("training_workout_reports")
    .delete()
    .eq("profile_id", profileId)
    .in("paired_activity_id", gone)
    .is("athlete_rpe", null)
    .is("athlete_feel", null)
    .is("athlete_report", null)
    .is("trainer_feedback", null)
    .select("workout_id");
  const { data: stripped } = await admin
    .from("training_workout_reports")
    .update({
      paired_activity_id: null,
      metrics_json: {},
      athlete_confirmed_at: null,
      updated_by: profileId,
    })
    .eq("profile_id", profileId)
    .in("paired_activity_id", gone)
    .select("workout_id");

  const workoutIds = [
    ...new Set(
      [...(removed ?? []), ...(stripped ?? [])].map(
        (row) => (row as { workout_id: string }).workout_id,
      ),
    ),
  ];
  if (workoutIds.length === 0) return 0;
  await admin
    .from("training_workouts")
    .update({ status: "planned" })
    .eq("profile_id", profileId)
    .in("id", workoutIds)
    .eq("status", "completed");
  return workoutIds.length;
}

type SnapshotContext = {
  /** FTP op de dag van de training (0175): gepland en gereden met dezelfde FTP. */
  ftpAt: FtpAt;
  hr: HrBasis | null;
  weightKg: number | null;
  wellness: IntervalsWellness[];
  readiness: { score: number | null; level: number | null; title: string | null };
};

/** FTP, gewicht, wellness en gereedscore: wat een nieuwe momentopname nodig heeft. */
async function loadSnapshotContext(admin: Admin, profileId: string): Promise<SnapshotContext> {
  const [{ data: profile }, { data: conn }] = await Promise.all([
    admin
      .from("profiles")
      .select("ftp_watts, weight_kg, sex, wellness_device")
      .eq("id", profileId)
      .maybeSingle(),
    admin
      .from("intervals_connections")
      .select("api_key, athlete_id, wellness_opt_in")
      .eq("profile_id", profileId)
      .maybeSingle(),
  ]);

  const wellness =
    conn?.api_key && conn.athlete_id
      ? await fetchIntervalsWellness(conn.api_key, conn.athlete_id, 120).catch(() => [])
      : [];
  const status = computeZwbStatus(wellness, {
    wellnessOptIn: Boolean(conn?.wellness_opt_in),
    sex: profile?.sex ?? null,
    wellnessDevice: (profile?.wellness_device ?? null) as WellnessDevice | null,
  });
  const currentFtp = profile?.ftp_watts == null ? null : Number(profile.ftp_watts);
  const [ftpAt, hr] = await Promise.all([
    loadFtpAt(admin, profileId, currentFtp),
    loadHrBasis(admin, profileId),
  ]);
  return {
    ftpAt,
    hr,
    weightKg: profile?.weight_kg == null ? null : Number(profile.weight_kg),
    wellness,
    readiness: {
      score: status.readiness.score ?? null,
      level: status.advice.level || null,
      title: status.advice.title || null,
    },
  };
}

/**
 * Zoekt workouts uit de afgelopen week waar een rit bij hoort, markeert die als
 * gereden en zet de cijfers klaar voor het bevestigscherm.
 *
 * Neemt ook al afgeronde workouts mee waarvan de momentopname leeg is en het lid
 * nog niet heeft bevestigd. Zo repareren die zichzelf; nodig omdat de cijfers
 * eerst uit intervals.icu kwamen, en dat blijkt voor Strava-ritten niets terug te
 * geven. Zodra het lid bevestigt raken we de momentopname niet meer aan.
 */
export async function detectCompletedWorkouts(
  admin: Admin,
  profileId: string,
  /** Intern: na het loslaten van verwijderde ritten één keer opnieuw. */
  healed = false,
): Promise<CompletionResult> {
  const empty: CompletionResult = { completed: 0, refreshed: 0, notified: 0, reverted: 0 };
  const now = Date.now();
  const fromIso = new Date(now - COMPLETION_WINDOW_DAYS * 86400_000).toISOString();

  const { data: workoutRows } = await admin
    .from("training_workouts")
    .select(
      "id, profile_id, trainer_id, scheduled_at, title, duration_minutes, intensity, target_type, structure_json, intervals_event_id, status",
    )
    .eq("profile_id", profileId)
    .in("status", ["planned", "completed"])
    .is("superseded_at", null)
    .neq("intensity", "rest")
    .gte("scheduled_at", fromIso)
    .lte("scheduled_at", new Date(now).toISOString())
    .order("scheduled_at", { ascending: true });

  const workouts = (workoutRows ?? []) as Array<PlannedWorkoutRow & { status: string }>;
  if (workouts.length === 0) return empty;

  const { data: reportRows } = await admin
    .from("training_workout_reports")
    .select("workout_id, athlete_confirmed_at, paired_activity_id, metrics_json, athlete_rpe")
    .in(
      "workout_id",
      workouts.map((workout) => workout.id),
    );
  const reports = new Map(
    ((reportRows ?? []) as ExistingReport[]).map((row) => [row.workout_id, row]),
  );

  const { data: rideRows } = await admin
    .from("strava_activities")
    .select(STRAVA_RIDE_COLUMNS)
    .eq("profile_id", profileId)
    // Een dag extra marge: een rit die 's avonds laat begon valt in Amsterdam-tijd
    // nog op de vorige dag.
    .gte("start_date", new Date(now - (COMPLETION_WINDOW_DAYS + 1) * 86400_000).toISOString());
  // Stukken in hun hoofdrit (0306): de training claimt het geheel.
  const rides = await withRideParts(
    admin,
    profileId,
    await markExcludedRides(admin, profileId, (rideRows ?? []) as StravaRideRow[]),
  );

  // Een training die aan een rit hangt die er niet meer is: in Strava verwijderd
  // voordat het loslaten bij het verwijderen bestond, of toen dat mislukte. Een
  // koppeling in dit venster wijst altijd naar een rit uit dit venster (een doel
  // ligt nooit na de ritdag), dus wat hier ontbreekt is kandidaat;
  // releaseDeletedRides controleert zelf of de rit echt weg is. Daarna opnieuw,
  // zodat een tweede rit van die dag meteen aan de training kan.
  if (!healed) {
    const rideIds = new Set(rides.map((ride) => String(ride.id)));
    const orphaned = [...reports.values()]
      .map((report) => report.paired_activity_id)
      .filter((id): id is string => Boolean(id) && !rideIds.has(String(id)));
    if (orphaned.length > 0 && (await releaseDeletedRides(admin, profileId, orphaned)) > 0) {
      return detectCompletedWorkouts(admin, profileId, true);
    }
  }
  if (rides.length === 0) return empty;

  const { ftpAt, hr, weightKg, wellness, readiness } = await loadSnapshotContext(admin, profileId);

  // Ook koppelingen van workouts buiten het venster: een rit die het lid aan de
  // training van een eerdere dag heeft gehangen, mag de training van de ritdag
  // niet alsnog opeisen.
  const pairings = new Map<string, string | null>(
    await loadRidePairings(admin, profileId, rides).catch(() => new Map<string, string>()),
  );
  for (const [workoutId, row] of reports) pairings.set(workoutId, row.paired_activity_id);
  const pairs = pairWorkoutsWithRides(workouts, rides, pairings);
  const result: CompletionResult = { completed: 0, refreshed: 0, notified: 0, reverted: 0 };

  for (const workout of workouts) {
    const match = pairs.get(workout.id) ?? null;
    const report = reports.get(workout.id);
    const isNew = workout.status === "planned";
    // Al afgerond, maar de momentopname is leeg gebleven en het lid heeft nog
    // niet bevestigd: opnieuw berekenen met de huidige bron.
    const isEmptySnapshot =
      !isNew &&
      Boolean(report) &&
      !report?.athlete_confirmed_at &&
      (report?.metrics_json?.tss ?? null) === null;

    if (!match) {
      // Afgerond op een koppeling die niet blijkt te bestaan — bijvoorbeeld aan
      // een activiteit die geen fietsrit was. Terugdraaien, anders blijft het
      // lid een leeg bevestigscherm zien voor een training die niet is gereden.
      if (isEmptySnapshot && (await revertEmptyCompletion(admin, workout.id, profileId))) {
        result.reverted++;
      }
      continue;
    }

    if (!isNew && !isEmptySnapshot) continue;

    const dayKey = amsterdamDayKey(new Date(workout.scheduled_at));
    const metrics = buildMetricsSnapshot({
      workout,
      ride: match,
      ftpWatts: ftpAt(dayKey),
      hr,
      weightKg,
      ctl: ctlAround(wellness, dayKey),
      readiness,
    });

    if (!isNew) {
      // Alleen de cijfers bijwerken; RPE, gevoel en opmerking blijven staan.
      const { error } = await admin
        .from("training_workout_reports")
        .update({
          paired_activity_id: String(match.id),
          metrics_json: metrics,
          updated_by: profileId,
        })
        .eq("workout_id", workout.id)
        .eq("profile_id", profileId)
        .is("athlete_confirmed_at", null);
      if (!error) result.refreshed++;
      continue;
    }

    // Alleen afronden zolang de workout nog op 'planned' staat: zo kan een
    // tweede sync (of de fallback bij het renderen) niets overschrijven wat het
    // lid intussen zelf heeft ingevuld.
    const { data: claimed } = await admin
      .from("training_workouts")
      .update({ status: "completed" })
      .eq("id", workout.id)
      .eq("status", "planned")
      .select("id");
    if ((claimed ?? []).length === 0) continue;

    // Vulde het lid al een RPE in toen de rit nog als ongepland stond (0303),
    // dan gaat die mee naar de rapportage, tenzij daar al een staat.
    const rideRpe = (await loadRideRpe(admin, profileId, [match.id])).get(String(match.id)) ?? null;
    const carryRideRpe = rideRpe != null && report?.athlete_rpe == null;

    const { error } = await admin.from("training_workout_reports").upsert(
      {
        workout_id: workout.id,
        profile_id: profileId,
        trainer_id: workout.trainer_id,
        paired_activity_id: String(match.id),
        intervals_event_id: workout.intervals_event_id,
        metrics_json: metrics,
        ...(carryRideRpe ? { athlete_rpe: rideRpe } : {}),
        created_by: profileId,
        updated_by: profileId,
      },
      { onConflict: "workout_id,profile_id" },
    );
    if (error) continue;
    result.completed++;
    if (rideRpe != null) await writeRideRpe(admin, profileId, String(match.id), null);

    const push = await sendNotificationToMembers(
      "on_workout_review",
      {
        title: "Bevestig je training",
        body: `${workout.title} staat klaar met je cijfers. Vul RPE en gevoel in.`,
        url: `/zwbeter-worden?review=${workout.id}`,
        tag: `workout-review-${workout.id}`,
      },
      { profileIds: [profileId] },
    ).catch(() => null);
    if (push?.sent) result.notified++;
  }

  return result;
}

export type PendingReviewReport = {
  workout_id: string;
  paired_activity_id: string | null;
  metrics_json: Partial<WorkoutMetricsSnapshot> | null;
  athlete_rpe: number | null;
  athlete_feel: string | null;
  athlete_report: string | null;
  athlete_confirmed_at: string | null;
};

export type PendingReviewWorkout = {
  scheduled_at: string;
  status: string;
  superseded_at: string | null;
};

/**
 * Welke training het bevestigscherm vraagt. Stabiel en uit te leggen: de
 * nieuwste nog niet bevestigde training met een gekoppelde rit, uit de
 * afgelopen week.
 *
 * Tot 13 september 2026 was dat "de rapportage die het laatst is bijgewerkt".
 * Die volgorde verschoof bij elke herberekening van een momentopname en bij elke
 * opgeslagen opmerking, en een rapportage zonder momentopname bovenaan liet het
 * scherm helemaal wegvallen. Op een telefoon leek de vraag daardoor willekeurig
 * te komen en te gaan. Een vervangen of weer op gepland gezette training, en een
 * rit van weken terug, vragen niets meer.
 */
export function pickPendingReview<R extends PendingReviewReport>(
  reports: R[],
  workouts: ReadonlyMap<string, PendingReviewWorkout>,
  todayKey: string,
): R | null {
  const earliest = new Date(`${todayKey}T12:00:00Z`);
  earliest.setUTCDate(earliest.getUTCDate() - COMPLETION_WINDOW_DAYS);
  const earliestKey = earliest.toISOString().slice(0, 10);

  const eligible = reports.flatMap((report) => {
    const workout = workouts.get(report.workout_id);
    if (
      !workout ||
      report.athlete_confirmed_at ||
      !report.paired_activity_id ||
      !report.metrics_json?.plannedTitle ||
      workout.status !== "completed" ||
      workout.superseded_at
    ) {
      return [];
    }
    if (amsterdamDayKey(new Date(workout.scheduled_at)) < earliestKey) return [];
    return [{ report, scheduledAt: workout.scheduled_at }];
  });

  eligible.sort(
    (a, b) =>
      new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime() ||
      a.report.workout_id.localeCompare(b.report.workout_id),
  );
  return eligible[0]?.report ?? null;
}

/** Een training waar een gereden rit ook bij kan horen. */
export type ReassignCandidate = {
  id: string;
  title: string;
  dayKey: string;
  intensity: string;
};

type CandidateWorkout = {
  id: string;
  scheduled_at: string;
  title: string;
  intensity: string;
  status: string;
  origin?: string | null;
};

/**
 * Tot welke dag een lid bij deze training zelf een rit kan invoeren (Rit
 * invoeren, voor een rit zonder bestand), of null als dat niet kan: de training
 * is al gereden, ligt nog in de toekomst, of is rust of een clubevent. De
 * ritdag loopt van de trainingsdag tot en met vandaag, binnen dezelfde week die
 * reassignCandidates toestaat.
 */
export function manualRideWindow(
  workout: Pick<CandidateWorkout, "scheduled_at" | "status" | "intensity" | "origin">,
  paired: boolean,
  todayKey: string,
): { maxDateKey: string } | null {
  const dayKey = String(workout.scheduled_at).slice(0, 10);
  if (
    paired ||
    workout.status !== "planned" ||
    workout.intensity === "rest" ||
    workout.origin === "event" ||
    dayKey > todayKey
  ) {
    return null;
  }
  const last = new Date(`${dayKey}T12:00:00Z`);
  last.setUTCDate(last.getUTCDate() + COMPLETION_WINDOW_DAYS - 1);
  const lastKey = last.toISOString().slice(0, 10);
  return { maxDateKey: lastKey < todayKey ? lastKey : todayKey };
}

/**
 * Welke andere trainingen deze rit kan zijn geweest: nog niet gereden, niet
 * als rustdag afgeschreven, geen rust, geen clubevent van een andere dag, en gepland in de week
 * vóór de ritdag tot een week erna. Vooruit (sinds 2026-11-05): een lid dat
 * vroeg klaar was en de training van vrijdag al op donderdag reed. Tot dan viel
 * een latere training af, omdat afvinken hem stilletjes uit het schema zou halen;
 * maar dat is precies wat het lid hier kiest, en anders telde vrijdag als gemist.
 *
 * Dichtstbij eerst, bij gelijke afstand de eerdere: de training van gisteren is
 * waarschijnlijker dan die van vorige week, en een gemiste training waarschijnlijker
 * dan een die nog komt.
 *
 * Een clubevent alleen op zijn eigen dag (sinds 2026-11-30): een race schuift
 * niet naar een andere dag, maar een rit van die dag kan wel de race zijn. Tot
 * dan viel een event altijd af. Karen reed op 29 november eerst een warming-up
 * en daarna de SRC-finale. Om de race-rit aan de race te hangen bood "Hoort bij"
 * alleen "Samenvoegen met" de warming-up; die koos ze, en de warming-up kreeg
 * de hele race.
 */
export function reassignCandidates(
  workouts: CandidateWorkout[],
  rideDayKey: string,
  currentWorkoutId: string,
  pairedWorkoutIds: ReadonlySet<string>,
): ReassignCandidate[] {
  const earliestKey = shiftDays(rideDayKey, -(COMPLETION_WINDOW_DAYS - 1));
  const latestKey = shiftDays(rideDayKey, LINK_AHEAD_DAYS);
  const distance = (dayKey: string) => Math.abs(daysBetween(rideDayKey, dayKey));

  return workouts
    .map((workout) => ({ workout, dayKey: amsterdamDayKey(new Date(workout.scheduled_at)) }))
    .filter(
      ({ workout, dayKey }) =>
        workout.id !== currentWorkoutId &&
        workout.status === "planned" &&
        workout.intensity !== "rest" &&
        (workout.origin !== "event" || dayKey === rideDayKey) &&
        !pairedWorkoutIds.has(workout.id) &&
        dayKey >= earliestKey &&
        dayKey <= latestKey,
    )
    .sort(
      (a, b) =>
        distance(a.dayKey) - distance(b.dayKey) ||
        a.workout.scheduled_at.localeCompare(b.workout.scheduled_at),
    )
    .map(({ workout, dayKey }) => ({
      id: workout.id,
      title: workout.title,
      dayKey,
      intensity: workout.intensity,
    }));
}

/** Wat het lid bij de rit invulde; gaat mee naar de training waar de rit heen verhuist. */
export type AthleteReview = {
  rpe: number | null;
  feel: string | null;
  report: string | null;
  confirmedAt: string | null;
};

export type RelinkResult =
  | {
      ok: true;
      /** De training waar de rit nu aan hangt; null na loskoppelen. */
      workoutId: string | null;
      trainerId: string | null;
      title: string | null;
      metricsJson: WorkoutMetricsSnapshot | null;
      /** De rit hangt nu aan een training die het lid nog niet bevestigde. */
      needsReview?: boolean;
    }
  | { ok: false; error: string };

type LinkedReport = {
  workout_id: string;
  metrics_json: Partial<WorkoutMetricsSnapshot> | null;
  athlete_rpe: number | null;
  athlete_feel: string | null;
  athlete_report: string | null;
  athlete_confirmed_at: string | null;
  trainer_feedback: string | null;
};

/**
 * Laat een training los van zijn rit: de rapportage weg en de training terug op
 * gepland. Feedback van een trainer gooien we niet weg; dan blijft de rij staan,
 * zonder rit, cijfers en beleving.
 */
async function releaseReport(admin: Admin, profileId: string, report: LinkedReport) {
  if (report.trainer_feedback) {
    await admin
      .from("training_workout_reports")
      .update({
        paired_activity_id: null,
        metrics_json: {},
        athlete_rpe: null,
        athlete_feel: null,
        athlete_report: null,
        athlete_confirmed_at: null,
        updated_by: profileId,
      })
      .eq("workout_id", report.workout_id)
      .eq("profile_id", profileId);
  } else {
    await admin
      .from("training_workout_reports")
      .delete()
      .eq("workout_id", report.workout_id)
      .eq("profile_id", profileId);
  }
  await admin
    .from("training_workouts")
    .update({ status: "planned" })
    .eq("id", report.workout_id)
    .eq("profile_id", profileId)
    .eq("status", "completed");
}

/**
 * Een nieuwe momentopname voor een training met deze rit. CTL, gereedscore en
 * gewicht komen uit de bestaande momentopname: die horen bij de dag van de rit,
 * en die verandert niet. Alleen zonder momentopname komen er nieuwe waarden.
 */
async function rebuildSnapshot(
  admin: Admin,
  profileId: string,
  workout: PlannedWorkoutRow,
  ride: StravaRideRow,
  previous: Partial<WorkoutMetricsSnapshot>,
): Promise<WorkoutMetricsSnapshot> {
  const rideDayKey = amsterdamDayKey(new Date(ride.start_date));
  let context: SnapshotContext;
  if (previous.plannedTitle) {
    const { data: profile } = await admin
      .from("profiles")
      .select("ftp_watts, weight_kg")
      .eq("id", profileId)
      .maybeSingle();
    context = {
      ftpAt: await loadFtpAt(
        admin,
        profileId,
        profile?.ftp_watts == null ? null : Number(profile.ftp_watts),
      ),
      hr: await loadHrBasis(admin, profileId),
      // Het gewicht van de oorspronkelijke momentopname gaat voor: het is dezelfde rit.
      weightKg:
        previous.weightKg ?? (profile?.weight_kg == null ? null : Number(profile.weight_kg)),
      wellness: [],
      readiness: {
        score: previous.readinessScore ?? null,
        level: previous.readinessLevel ?? null,
        title: previous.readinessTitle ?? null,
      },
    };
  } else {
    context = await loadSnapshotContext(admin, profileId);
  }

  return {
    ...buildMetricsSnapshot({
      workout,
      ride,
      ftpWatts: context.ftpAt(rideDayKey),
      hr: context.hr,
      weightKg: context.weightKg,
      ctl: previous.plannedTitle
        ? { before: previous.ctlBefore ?? null, after: previous.ctlAfter ?? null }
        : ctlAround(context.wellness, rideDayKey),
      readiness: context.readiness,
    }),
    // Zonetijden horen bij de rit, niet bij de training.
    ...(previous.zoneTimes ? { zoneTimes: previous.zoneTimes } : {}),
  };
}

/**
 * Dezelfde rit kreeg een ander id: een eigen upload zonder vermogen is vervangen
 * door de intervals-rit met vermogen (zie importRidesToReplace). De koppeling
 * verhuist mee, met wat het lid invulde, de bevestiging en het oordeel van de
 * trainer; alleen de cijfers worden opnieuw uitgerekend.
 *
 * Tot 2026-10-20 liet de sync de training los, net als bij een verwijderde rit,
 * en hing de detectie hem aan de vervanger. Die kijkt maar een week terug: bij
 * Jeroen Janssen bleven zo zeven bevestigde trainingen van 1 tot 8 oktober als
 * gemist staan, met de rit er los naast in de kalender.
 *
 * `moves` gaat van oud naar nieuw id. Geeft het aantal verhuisde koppelingen.
 */
export async function moveReplacedRidePairings(
  admin: Admin,
  profileId: string,
  moves: ReadonlyMap<string, string>,
): Promise<number> {
  if (moves.size === 0) return 0;
  const { data: reportRows, error } = await admin
    .from("training_workout_reports")
    .select("workout_id, paired_activity_id, metrics_json")
    .eq("profile_id", profileId)
    .in("paired_activity_id", [...moves.keys()]);
  if (error) return 0;
  const reports = (reportRows ?? []) as Array<{
    workout_id: string;
    paired_activity_id: string;
    metrics_json: Partial<WorkoutMetricsSnapshot> | null;
  }>;
  if (reports.length === 0) return 0;

  const [{ data: workoutRows }, { data: rideRows }] = await Promise.all([
    admin
      .from("training_workouts")
      .select(
        "id, profile_id, trainer_id, scheduled_at, title, duration_minutes, intensity, target_type, structure_json, intervals_event_id",
      )
      .eq("profile_id", profileId)
      .in(
        "id",
        reports.map((report) => report.workout_id),
      ),
    admin
      .from("strava_activities")
      .select(STRAVA_RIDE_COLUMNS)
      .eq("profile_id", profileId)
      .in("id", [...new Set(moves.values())].map(Number)),
  ]);
  const workouts = new Map(
    ((workoutRows ?? []) as PlannedWorkoutRow[]).map((row) => [row.id, row]),
  );
  const rides = new Map(
    ((rideRows ?? []) as unknown as StravaRideRow[]).map((row) => [String(row.id), row]),
  );

  let moved = 0;
  for (const report of reports) {
    const toId = moves.get(String(report.paired_activity_id))!;
    const workout = workouts.get(report.workout_id);
    const single = rides.get(toId);
    // Zonder de nieuwe rit niet verhuizen: dan laat het nawerk de training los.
    if (!single) continue;
    // De stukken zijn al naar het nieuwe id verhuisd (moveRidePartLinks).
    const [ride] = await withRideParts(admin, profileId, [single]);
    const metrics = workout
      ? await rebuildSnapshot(admin, profileId, workout, ride, report.metrics_json ?? {})
      : report.metrics_json;
    const { error: writeError } = await admin
      .from("training_workout_reports")
      .update({ paired_activity_id: toId, metrics_json: metrics ?? {}, updated_by: profileId })
      .eq("profile_id", profileId)
      .eq("workout_id", report.workout_id)
      .eq("paired_activity_id", report.paired_activity_id);
    if (!writeError) moved++;
  }
  return moved;
}

/**
 * Het lid herstelt de koppeling tussen een rit en een training. Drie gevallen,
 * één pad:
 *
 * - de rit hing aan de verkeerde training: typisch de training van donderdag, op
 *   vrijdag gereden;
 * - de rit stond als ongepland, maar was een training die nu als gemist staat;
 * - de rit was geen training (`toWorkoutId` null).
 *
 * Bij verhuizen gaan de rit, de cijfers en wat het lid invulde mee, ook als de
 * training al bevestigd was. De oude training gaat terug naar gepland en telt
 * daarmee als niet gereden, tenzij er die dag nog een rit is die er wél bij past.
 * Bij loskoppelen krijgt de rit `training_excluded_at`, zodat de detectie hem niet
 * terughangt; koppelt het lid hem later toch, dan gaat die markering weer weg.
 *
 * De volgorde is bewust: eerst de nieuwe training claimen (alleen zolang die nog
 * op 'planned' staat), dan de rapportage schrijven, en pas daarna de oude
 * loslaten. Faalt een stap halverwege, dan hangt de rit hooguit even aan twee
 * trainingen en nooit aan geen enkele; een gelijktijdige detectierun deelt hem
 * dan niet opnieuw uit, want vastgelegde koppelingen gaan daar voor. Bij
 * loskoppelen komt de markering om dezelfde reden vóór het loslaten.
 *
 * CTL en gereedscore komen uit de bestaande momentopname: die horen bij de dag
 * van de rit, en die verandert niet. Alleen een rit zonder momentopname krijgt
 * nieuwe waarden.
 */
export async function relinkRide(
  admin: Admin,
  input: {
    profileId: string;
    activityId: string;
    toWorkoutId: string | null;
    /** Uit het bevestigscherm; zonder gaat de beleving van de oude rapportage mee. */
    review?: AthleteReview;
  },
): Promise<RelinkResult> {
  const { profileId, activityId, toWorkoutId } = input;

  const { data: ride } = await admin
    .from("strava_activities")
    .select(STRAVA_RIDE_COLUMNS)
    .eq("profile_id", profileId)
    .eq("id", activityId)
    .maybeSingle();
  if (!ride) {
    // In Strava verwijderd: loskoppelen kan dan nog wel, koppelen niet.
    if (toWorkoutId) return { ok: false, error: "De rit is niet meer gevonden." };
    await releaseDeletedRides(admin, profileId, [activityId]);
    return { ok: true, workoutId: null, trainerId: null, title: null, metricsJson: null };
  }
  const rideRow = ride as unknown as StravaRideRow;
  const rideDayKey = amsterdamDayKey(new Date(rideRow.start_date));

  const { data: linkedRows } = await admin
    .from("training_workout_reports")
    .select(
      "workout_id, metrics_json, athlete_rpe, athlete_feel, athlete_report, athlete_confirmed_at, trainer_feedback",
    )
    .eq("profile_id", profileId)
    .eq("paired_activity_id", activityId);
  const linked = (linkedRows ?? []) as LinkedReport[];

  if (!toWorkoutId) {
    const { error } = await admin
      .from("strava_activities")
      .update({ training_excluded_at: new Date().toISOString() })
      .eq("profile_id", profileId)
      .eq("id", activityId);
    if (error) return { ok: false, error: error.message };
    // De RPE blijft bij de rit, die nu ongepland staat (0303). Zonder die
    // migratie faalt alleen dit.
    const rpe = linked.find((report) => report.athlete_rpe != null)?.athlete_rpe ?? null;
    if (rpe != null) await writeRideRpe(admin, profileId, activityId, rpe);
    for (const report of linked) await releaseReport(admin, profileId, report);
    return { ok: true, workoutId: null, trainerId: null, title: null, metricsJson: null };
  }

  if (linked.some((report) => report.workout_id === toWorkoutId)) {
    return { ok: true, workoutId: toWorkoutId, trainerId: null, title: null, metricsJson: null };
  }

  const { data: target } = await admin
    .from("training_workouts")
    .select(
      "id, profile_id, trainer_id, scheduled_at, title, duration_minutes, intensity, target_type, structure_json, intervals_event_id, status, origin",
    )
    .eq("id", toWorkoutId)
    .eq("profile_id", profileId)
    .is("superseded_at", null)
    .maybeSingle();
  if (!target) return { ok: false, error: "Die training is niet gevonden." };

  const { data: targetReport } = await admin
    .from("training_workout_reports")
    .select("paired_activity_id, athlete_rpe")
    .eq("workout_id", toWorkoutId)
    .eq("profile_id", profileId)
    .maybeSingle();
  let targetPaired = Boolean(targetReport?.paired_activity_id);
  // Hangt de training aan een rit die in Strava is verwijderd, dan is hij vrij.
  if (
    targetPaired &&
    (await releaseDeletedRides(admin, profileId, [String(targetReport!.paired_activity_id)])) > 0
  ) {
    targetPaired = false;
    (target as CandidateWorkout).status = "planned";
  }
  const allowed = reassignCandidates(
    [target as CandidateWorkout],
    rideDayKey,
    "",
    new Set(targetPaired ? [toWorkoutId] : []),
  );
  if (allowed.length === 0) {
    return { ok: false, error: "Deze rit kan niet bij die training horen." };
  }

  const { data: claimed } = await admin
    .from("training_workouts")
    .update({ status: "completed" })
    .eq("id", toWorkoutId)
    .eq("status", "planned")
    .select("id");
  if ((claimed ?? []).length === 0) {
    return { ok: false, error: "Die training is intussen al afgerond." };
  }

  // De rapportage met cijfers is de bron; bij een dubbele koppeling uit het
  // verleden kan er ook een lege naast staan.
  const source = linked.find((report) => report.metrics_json?.plannedTitle) ?? linked[0];
  const previous = (source?.metrics_json ?? {}) as Partial<WorkoutMetricsSnapshot>;
  const targetRow = target as PlannedWorkoutRow;
  // Met de stukken die bij deze rit horen (0306): die verhuizen mee.
  const [wholeRide] = await withRideParts(admin, profileId, [rideRow]);
  const metrics = await rebuildSnapshot(admin, profileId, targetRow, wholeRide, previous);

  // Zonder bevestigscherm en zonder oude rapportage (een ongeplande rit) laten we
  // de beleving van de doeltraining staan: die kan nog van een verwijderde rit
  // zijn, en dan hoort hij vaak juist bij deze. Alleen een lege RPE vult de RPE
  // die het lid bij de losse rit invulde (0303).
  const rideRpe = (await loadRideRpe(admin, profileId, [activityId])).get(activityId) ?? null;
  const carryRideRpe =
    !input.review && !source && rideRpe != null && targetReport?.athlete_rpe == null;
  const review: AthleteReview | null =
    input.review ??
    (source
      ? {
          rpe: source.athlete_rpe,
          feel: source.athlete_feel,
          report: source.athlete_report,
          confirmedAt: source.athlete_confirmed_at,
        }
      : null);

  const { error: writeError } = await admin.from("training_workout_reports").upsert(
    {
      workout_id: toWorkoutId,
      profile_id: profileId,
      trainer_id: targetRow.trainer_id,
      paired_activity_id: activityId,
      intervals_event_id: targetRow.intervals_event_id,
      metrics_json: metrics,
      ...(review
        ? {
            athlete_rpe: review.rpe,
            athlete_feel: review.feel,
            athlete_report: review.report,
            athlete_confirmed_at: review.confirmedAt,
          }
        : {}),
      ...(carryRideRpe ? { athlete_rpe: rideRpe } : {}),
      created_by: profileId,
      updated_by: profileId,
    },
    { onConflict: "workout_id,profile_id" },
  );
  if (writeError) {
    await admin
      .from("training_workouts")
      .update({ status: "planned" })
      .eq("id", toWorkoutId)
      .eq("status", "completed");
    return { ok: false, error: writeError.message };
  }

  // Een eerder losgekoppelde rit is nu weer een training. Zonder migratie 0163
  // bestaat de kolom niet, en dan valt er ook niets op te heffen.
  await admin
    .from("strava_activities")
    .update({ training_excluded_at: null })
    .eq("profile_id", profileId)
    .eq("id", activityId);
  // Vanaf nu is de rapportage de bron van de RPE: een rit aan een training heeft
  // er zelf geen, anders telt hij in het herstelsignaal dubbel.
  if (rideRpe != null) await writeRideRpe(admin, profileId, activityId, null);

  for (const report of linked) await releaseReport(admin, profileId, report);

  return {
    ok: true,
    workoutId: toWorkoutId,
    trainerId: targetRow.trainer_id,
    title: targetRow.title,
    metricsJson: metrics,
    needsReview: !review?.confirmedAt,
  };
}

/**
 * Nieuwe cijfers voor de trainingen aan deze hoofdrit, nu er een stuk bij is
 * gekomen of af is gegaan. Ook na het bevestigen: het lid veranderde zelf wat er
 * gereden is. Wat het lid invulde staat in eigen kolommen en blijft.
 */
async function refreshJoinedSnapshots(admin: Admin, profileId: string, parentId: string) {
  const { data: reportRows } = await admin
    .from("training_workout_reports")
    .select("workout_id, metrics_json")
    .eq("profile_id", profileId)
    .eq("paired_activity_id", parentId);
  const reports = (reportRows ?? []) as Array<{
    workout_id: string;
    metrics_json: Partial<WorkoutMetricsSnapshot> | null;
  }>;
  if (reports.length === 0) return;

  const [{ data: rideRow }, { data: workoutRows }] = await Promise.all([
    admin
      .from("strava_activities")
      .select(STRAVA_RIDE_COLUMNS)
      .eq("profile_id", profileId)
      .eq("id", parentId)
      .maybeSingle(),
    admin
      .from("training_workouts")
      .select(
        "id, profile_id, trainer_id, scheduled_at, title, duration_minutes, intensity, target_type, structure_json, intervals_event_id",
      )
      .eq("profile_id", profileId)
      .in(
        "id",
        reports.map((report) => report.workout_id),
      ),
  ]);
  if (!rideRow) return;
  const [ride] = await withRideParts(admin, profileId, [rideRow as unknown as StravaRideRow]);
  const workouts = new Map(
    ((workoutRows ?? []) as PlannedWorkoutRow[]).map((row) => [row.id, row]),
  );

  for (const report of reports) {
    const workout = workouts.get(report.workout_id);
    if (!workout) continue;
    const metrics = await rebuildSnapshot(admin, profileId, workout, ride, report.metrics_json ?? {});
    await admin
      .from("training_workout_reports")
      .update({ metrics_json: metrics, updated_by: profileId })
      .eq("profile_id", profileId)
      .eq("workout_id", report.workout_id)
      .eq("paired_activity_id", parentId);
  }
}

export type JoinResult = { ok: true } | { ok: false; error: string };

/**
 * Het lid zet een rit bij een andere rit van dezelfde dag (0306): samen zijn ze
 * één training, met de andere rit als hoofdrit. Altijd aan de hoofdrit, nooit
 * aan een ander stuk; stukken van deze rit gaan mee.
 *
 * Een rit die zelf aan een training hangt, moet eerst los: anders verdween wat
 * het lid daar invulde stilletjes, samen met de rapportage.
 */
export async function joinRide(
  admin: Admin,
  input: { profileId: string; activityId: string; parentId: string },
): Promise<JoinResult> {
  const { profileId, activityId } = input;
  type Row = { id: number; start_date: string; part_of_activity_id: number | null };
  const load = async (ids: string[]) => {
    const { data } = await admin
      .from("strava_activities")
      .select("id, start_date, part_of_activity_id")
      .eq("profile_id", profileId)
      .in("id", ids);
    return (data ?? []) as Row[];
  };

  const rows = await load([activityId, input.parentId]);
  const part = rows.find((row) => String(row.id) === activityId);
  let parent = rows.find((row) => String(row.id) === input.parentId);
  if (parent?.part_of_activity_id != null) {
    [parent] = await load([String(parent.part_of_activity_id)]);
  }
  if (!part || !parent) return { ok: false, error: "De rit is niet meer gevonden." };
  if (!canJoinRide(part, parent)) {
    return { ok: false, error: "Alleen ritten van dezelfde dag horen samen." };
  }

  const { data: linked } = await admin
    .from("training_workout_reports")
    .select("workout_id")
    .eq("profile_id", profileId)
    .eq("paired_activity_id", activityId);
  if ((linked ?? []).length > 0) {
    return { ok: false, error: "Koppel deze rit eerst los van zijn training." };
  }

  const previousParent = part.part_of_activity_id == null ? null : String(part.part_of_activity_id);
  await admin
    .from("strava_activities")
    .update({ part_of_activity_id: parent.id })
    .eq("profile_id", profileId)
    .eq("part_of_activity_id", activityId);
  const { error } = await admin
    .from("strava_activities")
    .update({ part_of_activity_id: parent.id, training_excluded_at: null })
    .eq("profile_id", profileId)
    .eq("id", activityId);
  if (error) return { ok: false, error: error.message };

  await refreshJoinedSnapshots(admin, profileId, String(parent.id));
  if (previousParent && previousParent !== String(parent.id)) {
    await refreshJoinedSnapshots(admin, profileId, previousParent);
  }
  return { ok: true };
}

/** Haalt een rit weer los van zijn hoofdrit; hij staat daarna als losse rit. */
export async function splitRide(
  admin: Admin,
  input: { profileId: string; activityId: string },
): Promise<JoinResult> {
  const { profileId, activityId } = input;
  const { data: row } = await admin
    .from("strava_activities")
    .select("id, part_of_activity_id")
    .eq("profile_id", profileId)
    .eq("id", activityId)
    .maybeSingle();
  if (!row) return { ok: false, error: "De rit is niet meer gevonden." };
  const parentId = (row as { part_of_activity_id: number | null }).part_of_activity_id;
  if (parentId == null) return { ok: true };

  const { error } = await admin
    .from("strava_activities")
    .update({ part_of_activity_id: null })
    .eq("profile_id", profileId)
    .eq("id", activityId);
  if (error) return { ok: false, error: error.message };
  await refreshJoinedSnapshots(admin, profileId, String(parentId));
  return { ok: true };
}
