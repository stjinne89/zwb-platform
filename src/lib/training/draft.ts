import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAccess } from "@/lib/auth/permissions";
import { fetchIntervalsWellness } from "@/lib/intervals/client";
import { intervalsWeekUrl } from "@/lib/intervals/links";
import { sendNotificationToMembers } from "@/lib/push/send";
import {
  defaultTrainingPrompt,
  generateTrainingPlanDraft,
  getTrainingModel,
  retrieveTrainingPlanDraftBackground,
  startTrainingPlanDraftBackground,
  type GeneratedTrainingPlan,
  type GeneratedWorkout,
  type TrainingAiInput,
} from "@/lib/training/ai";
import {
  adaptiveDailyPrompt,
  alignWorkoutIntensities,
  conciseWorkoutTitle,
  dropShortEasyRides,
  normalizeWorkoutBlocks,
  planUpdatePrompt,
  resizeBlocks,
  retitleForDuration,
  WORKOUT_INTENSITIES,
  type WorkoutIntensity,
} from "@/lib/training/workouts";
import { buildTodayRides, buildYesterdayContext } from "@/lib/training/adapt-context";
import { brokenPlanUpdateReason } from "@/lib/training/plan-update-guard";
import { buildComplianceContext } from "@/lib/training/compliance";
import { loadSymptomLoadForAi } from "@/lib/training/symptoms";
import {
  availabilityForAi,
  dropWorkoutsOnBlockedDays,
  loadAvailabilityRange,
  loadDurationWishes,
  loadFixedWorkouts,
  minutesForDate,
  strengthDatesInRange,
} from "@/lib/training/availability";
import {
  asFtpTestType,
  ftpTestBlocks,
  ftpTestDurationMinutes,
  ftpTestTitle,
  loadFtpTests,
  profileForAi,
  type FtpTestType,
} from "@/lib/training/ftp-test";
import { committedEventsForAi } from "@/lib/training/events";
import {
  blockEndBeforeBuild,
  blockEndDate,
  daysBetween,
  NEXT_BLOCK_LEAD_DAYS,
  PLAN_BLOCK_DAYS,
  shiftDays,
} from "@/lib/training/season";
import { loadSeasonTargets, seasonPlanForAi } from "@/lib/training/season-data";
import { rootIdOf } from "@/lib/training/plan-tree";
import { archiveOtherBasePlans, extendRootPlanEnd } from "@/lib/training/active-plan";
import { preferencesForAi } from "@/lib/training/preferences";
import { loadProtocolsForAi } from "@/lib/protocols/ai-data";
import { rideMetricsFromStrava, summarizeRecentRides } from "@/lib/training/ride-metrics";
import { loadFtpAt } from "@/lib/training/ftp-history";
import { loadHrBasis } from "@/lib/training/hr-load";
import { currentWeeklyLoad } from "@/lib/training/load-basis";
import { trainingKind } from "@/lib/ai/settings";
import { uniqueRides } from "@/lib/rides/unique-rides";
import { CYCLING_SPORTS } from "@/lib/strava/sports";
import { CAUTION_PREFIX } from "@/lib/training/plan-summary";
import { methodLabelOf } from "@/lib/training/method-label";
import {
  goalTypeFromPromptSummary,
  zrlPlanSpecificityCautions,
} from "@/lib/training/specificity";
import { pushPlanWorkoutsToIntervals } from "@/lib/training/publish";
import { shortenTodayWorkout } from "@/lib/training/shorten-today";
import type { AiTrigger } from "@/lib/ai/usage";
import { TARGET_TIME_GOAL_TYPES } from "@/lib/training/goal-target-types";
import { amsterdamDayKey, endOfWeekKey } from "@/lib/training/zwbeterworden";
import { changeReachSince, replanWindowEnd, type ChangeReach } from "@/lib/training/replan-window";
import { getClub } from "@/lib/club";
import {
  easeKeySessionsOnStrengthDays,
  loadRecentStrength,
} from "@/lib/training/strength-plan";

type TrainingDraftStatus = "queued" | "in_progress" | "completed" | "failed" | "cancelled";

/** Onder deze grens is een aanpassing zinloos; dan is het een rustdag. */
export const MIN_ADJUST_MINUTES = 10;
/**
 * Bovengrens voor een dagaanpassing. Was de DB-cap op
 * training_workouts.duration_minutes; sinds migratie `0125` staat die op 720 om
 * een lang clubevent te kunnen opslaan. Een tráining van meer dan acht uur
 * bestaat niet, dus die grens blijft hier staan.
 */
export const MAX_ADJUST_MINUTES = 480;

/**
 * Hoe lang een generatie mag lopen voordat we hem als vastgelopen beschouwen.
 * Een achtergrondgeneratie is normaal binnen een paar minuten klaar; wat na een
 * kwartier nog loopt, wacht op iemand die hem ophaalt.
 *
 * Twee plekken leunen hierop en moeten dezelfde grens hanteren: de dagelijkse
 * cron neemt zo'n generatie over, en preparePlanUpdate weigert een tweede
 * herziening zolang er één loopt. Zouden die getallen uiteenlopen, dan kon een
 * blijven hangen generatie het bijwerken langer blokkeren dan de cron er over
 * doet om hem af te maken.
 */
export const STALE_GENERATION_MINUTES = 15;

const NO_CHANGE_MESSAGE = "Geen aanpassing nodig.";

type TrainingDraftResult =
  | {
      ok: true;
      generationId: string;
      status: TrainingDraftStatus;
      planId?: string;
      message?: string;
      error?: string;
      /** Staat het schema al in intervals.icu? Alleen bij dag-aanpassingen. */
      published?: boolean;
      /** Deeplink naar de week in intervals.icu, zodra gepubliceerd. */
      intervalsUrl?: string | null;
    }
  | { ok: false; error: string };

/** "Pas vandaag aan" zonder AI afgehandeld: alleen minder tijd. */
type TodayAdjustmentDirect = { ok: true; direct: true; message: string };

type AiGenerationRow = {
  id: string;
  profile_id: string;
  trainer_id: string | null;
  goal_id: string | null;
  model: string;
  status: TrainingDraftStatus;
  prompt_summary: string;
  response_json: unknown | null;
  error: string | null;
  openai_response_id: string | null;
  parent_plan_id: string | null;
  adaptation_reason: string | null;
  // 'daily' = het automatische voorstel uit de cron. Stond hier niet, terwijl de
  // database het sinds migratie 0113 wel toestaat.
  adaptation_kind: "day" | "plan_update" | "daily" | null;
  adapt_from_date: string | null;
  /** Gevraagde FTP-test bij een nieuw schema; wordt bij het plan een workout. */
  ftp_test_type: string | null;
  ftp_test_date: string | null;
  /**
   * Wanneer de generatie is gestart, en daarmee wanneer de invoer is opgebouwd.
   * Alles wat het lid daarna wijzigde zit er niet in — daar rekent het opruimen
   * van een openstaand herzieningsverzoek mee.
   */
  created_at: string;
};

/** Kolommen die pollAiDraft nodig heeft om het plan te kunnen bouwen. */
const AI_GENERATION_COLUMNS =
  "id, profile_id, trainer_id, goal_id, model, status, prompt_summary, response_json, error, openai_response_id, parent_plan_id, adaptation_reason, adaptation_kind, adapt_from_date, ftp_test_type, ftp_test_date, created_at";

function optionalNumber(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function optionalString(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  return text || null;
}

function mustString(value: FormDataEntryValue | null, label: string) {
  const text = optionalString(value);
  if (!text) throw new Error(`${label} ontbreekt.`);
  return text;
}

// Databasefouten mogen nooit rauw in de UI belanden.
function friendlyDbError(message: string) {
  if (message.includes("training_workouts_duration_minutes_check")) {
    return "De AI stelde een ongeldige trainingsduur voor. Probeer het opnieuw.";
  }
  return "Schema opslaan is mislukt. Probeer het opnieuw.";
}

function assertWorkoutIntensity(value: string): asserts value is WorkoutIntensity {
  if (!(WORKOUT_INTENSITIES as readonly string[]).includes(value)) {
    throw new Error("Ongeldige intensiteit.");
  }
}

async function currentUser() {
  const supabase = await createClient();
  const access = await getCurrentUserAccess(supabase);
  if (!access.user) throw new Error("Niet ingelogd.");
  return { access, user: access.user };
}

async function canCoach(admin: ReturnType<typeof createAdminClient>, trainerId: string, athleteId: string) {
  if (trainerId === athleteId) return true;
  const { data } = await admin
    .from("training_coach_assignments")
    .select("id")
    .eq("trainer_id", trainerId)
    .eq("athlete_id", athleteId)
    .eq("status", "active")
    .maybeSingle();
  return Boolean(data);
}

async function canAccessGeneration(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  access: Awaited<ReturnType<typeof getCurrentUserAccess>>,
  generation: AiGenerationRow,
) {
  if (access.has("training.manage_assignments")) return true;
  if (generation.profile_id === userId || generation.trainer_id === userId) return true;
  return canCoach(admin, userId, generation.profile_id);
}

/**
 * Trainingsbelasting van de afgelopen 28 dagen uit Strava. Gedeeld door de
 * trainer-flow en de dag-aanpassing: zonder dit ziet de AI een renner die niets
 * doet en plant hij structureel te voorzichtig.
 */
export async function buildRecentLoad(
  admin: ReturnType<typeof createAdminClient>,
  athleteId: string,
  days = 28,
): Promise<TrainingAiInput["recentLoad"]> {
  // Alleen fietsen. Zonder deze filter telde een hardloopblok of een wandeling
  // mee als fietsvolume, en dat is precies het getal waar de planner zijn
  // ondergrens op baseert.
  // Uit `raw` alleen de velden voor de TSS: de hele payload van 28 dagen ritten
  // per generatie kost egress, en die zit al boven de limiet (PLAN.md).
  const [{ data: activities }, { data: profile }, hrBasis] = await Promise.all([
    admin
      .from("strava_activities")
      .select(
        "id, start_date, distance_m, total_elevation_gain_m, moving_time_seconds, sport_type, trainer, " +
          "device_watts:raw->device_watts, average_watts:raw->average_watts, " +
          "weighted_average_watts:raw->weighted_average_watts, average_heartrate:raw->average_heartrate, " +
          "hr_load:raw->hr_load",
      )
      .eq("profile_id", athleteId)
      .in("sport_type", CYCLING_SPORTS)
      .gte("start_date", new Date(Date.now() - days * 86400_000).toISOString()),
    admin.from("profiles").select("ftp_watts").eq("id", athleteId).maybeSingle(),
    loadHrBasis(admin, athleteId),
  ]);
  const ftpAt = await loadFtpAt(admin, athleteId, profile?.ftp_watts == null ? null : Number(profile.ftp_watts));

  // Voorgerekend, want dit is precies de deling die het model eerder zelf maakte
  // en toen tegen het urenplafond legde alsof het een overschrijding was. Nu is
  // het waar het voor bedoeld is: het volume dat dit lid al aankan — met erbij
  // hóé het dat rijdt, zodat er geen drie blokken van 3,5 uur uit komen voor
  // iemand die elke dag een uurtje fietst — en de belasting per uur, binnen en
  // buiten. Een dubbel opgenomen rit telt één keer.
  type RecentRideRow = {
    id: number;
    start_date: string;
    distance_m: number | null;
    total_elevation_gain_m: number | null;
    moving_time_seconds: number | null;
    sport_type: string | null;
    trainer: boolean | null;
    device_watts: unknown;
    average_watts: unknown;
    weighted_average_watts: unknown;
    average_heartrate: unknown;
    hr_load: unknown;
  };
  const rows = ((activities ?? []) as unknown as RecentRideRow[]).map((ride) => ({
    ...ride,
    raw: {
      start_date: ride.start_date,
      device_watts: ride.device_watts,
      average_watts: ride.average_watts,
      weighted_average_watts: ride.weighted_average_watts,
      average_heartrate: ride.average_heartrate,
      hr_load: ride.hr_load,
    },
  }));
  const rides = uniqueRides(rows).map((ride) => ({
    ...ride,
    tss: rideMetricsFromStrava(ride.raw, ride.moving_time_seconds, ftpAt, hrBasis).tss,
    indoor: ride.sport_type === "VirtualRide" || Boolean(ride.trainer),
  }));
  const shape = summarizeRecentRides(rides, days);
  return { days, ...shape };
}

/**
 * Actuele belasting/vorm uit intervals.icu (CTL/ATL/TSB/eFTP/ramp rate).
 * Best-effort: zonder koppeling of bij een API-fout gaat de AI door zonder.
 */
export async function buildIntervalsLoad(
  admin: ReturnType<typeof createAdminClient>,
  athleteId: string,
): Promise<TrainingAiInput["intervalsLoad"]> {
  try {
    const { data: conn } = await admin
      .from("intervals_connections")
      .select("api_key, athlete_id")
      .eq("profile_id", athleteId)
      .maybeSingle();
    if (!conn?.api_key || !conn?.athlete_id) return null;

    const rows = await fetchIntervalsWellness(conn.api_key, conn.athlete_id, 30);
    const sorted = [...rows].sort((a, b) => a.id.localeCompare(b.id));
    const latest = sorted[sorted.length - 1];
    if (!latest) return null;

    const ctl = latest.ctl ?? null;
    const atl = latest.atl ?? null;
    return {
      ctl,
      atl,
      tsb: ctl != null && atl != null ? Math.round((ctl - atl) * 10) / 10 : null,
      eftp: [...sorted].reverse().find((r) => r.eftp)?.eftp ?? null,
      rampRate: latest.ramp_rate ?? null,
    };
  } catch {
    // Niet kritiek: AI kan zonder intervals-belasting door.
    return null;
  }
}

/**
 * Het einde van een blok, ingekort waar de opbouw naar een A-doel van een ander
 * schema begint; zie blockEndBeforeBuild(). Lukt het ophalen van de jaarplanning
 * niet, dan blijft het einde staan: liever een blok dat iets te ver loopt dan
 * geen schema.
 */
async function blockEndForGoal(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
  goalId: string,
  from: string,
  end: string,
): Promise<string> {
  const targets = await loadSeasonTargets(
    admin,
    profileId,
    from,
    shiftDays(end, PLAN_BLOCK_DAYS),
  ).catch(() => []);
  return blockEndBeforeBuild({ from, end, planGoalId: goalId, targets });
}

async function buildTrainingInput(
  admin: ReturnType<typeof createAdminClient>,
  athleteId: string,
  goalId: string,
  /**
   * Een FTP-test die nog niet bestaat maar wel gepland gaat worden. Bij een
   * nieuw schema kan de workout er nog niet zijn — er is nog geen plan om hem
   * aan te hangen — maar de planner moet er wel omheen werken. Hij gaat daarom
   * als vast blok mee en wordt pas bij het aanmaken van het plan een echte rij.
   */
  plannedFtpTest?: { date: string; type: FtpTestType } | null,
  /**
   * Het einde van de planperiode, als de aanroeper dat al weet: een herziening
   * loopt tot het einde van het bestaande schema, een volgend blok tot voorbij
   * dat einde. Zonder dit is het een nieuw blok vanaf vandaag.
   */
  horizonOverride?: string,
): Promise<TrainingAiInput> {
  const clubTexts = (await getClub()).texts;
  const [{ data: profile }, { data: goal }, recent] = await Promise.all([
    admin
      .from("profiles")
      .select("display_name, ftp_watts, weight_kg, zrl_category, sex")
      .eq("id", athleteId)
      .single(),
    admin
      .from("training_goals")
      .select("*")
      .eq("id", goalId)
      .eq("profile_id", athleteId)
      .single(),
    buildRecentLoad(admin, athleteId),
  ]);
  if (!profile || !goal) throw new Error("Profiel of doel niet gevonden.");

  // De doeltijd met de laatste prognose; een verse als die verouderd is. Dynamisch
  // geladen: goal-forecast leunt via het pacingmodel weer op dit bestand.
  const { goalTargetForAi } = await import("@/lib/training/goal-forecast");
  const targetTime = TARGET_TIME_GOAL_TYPES.includes(goal.goal_type)
    ? await goalTargetForAi(admin, goal).catch(() => null)
    : null;

  const { wellnessForAi, wellnessInputForAi } = await import("@/lib/training/wellness");
  const wellness = await wellnessForAi(admin, athleteId).catch(() => null);
  const intervalsLoad = await buildIntervalsLoad(admin, athleteId);

  // Een schema is een blok van hooguit twaalf weken, ook als de doeldatum verder
  // weg ligt. Tot oktober 2026 liep de planperiode altijd tot de doeldatum: een
  // doel over negen maanden gaf negen maanden uitgewerkte trainingen, waarvan
  // de laatste zeven nergens meer op sloegen tegen de tijd dat het lid er was.
  const today = amsterdamDayKey();
  const horizonKey =
    horizonOverride ??
    (await blockEndForGoal(admin, athleteId, goalId, today, blockEndDate(today, goal.target_date)));

  // Naleving van het lopende schema: hiermee kan de AI het volgende blok
  // afstemmen op wat het lid werkelijk rijdt in plaats van op wat er stond.
  const compliance = await buildComplianceContext(admin, athleteId).catch(() => null);

  // Wat het lid per week aan tijd heeft, welke ritten het al zelf heeft
  // vastgezet, en welke clubevents het heeft toegezegd. Zonder dat eerste plant
  // de AI dwars door een clubrit heen; zonder dat laatste zette hij sessies
  // klaar voor events waar het lid niet eens heen ging. De beschikbaarheid gaat
  // over het hele venster: één week meegeven liet de planner elke latere week op
  // de minuten van vandaag plannen.
  const [availability, loadedFixedWorkouts, durationWishes, upcomingEvents, ftpTests, seasonPlan, recentStrength] =
    await Promise.all([
      availabilityForAi(admin, athleteId, today, horizonKey),
      loadFixedWorkouts(admin, athleteId, today, horizonKey).catch(() => []),
      loadDurationWishes(admin, athleteId, today, horizonKey).catch(() => []),
      committedEventsForAi(admin, athleteId, today, horizonKey),
      loadFtpTests(admin, athleteId, 1).catch(() => []),
      // De jaarplanning: mikpunten en rustperiodes. Zonder dit plant de AI een
      // opbouwblok dwars door een vakantie heen en tapert hij naar de doeldatum
      // in plaats van naar de piek die het lid zelf heeft aangewezen.
      seasonPlanForAi(admin, athleteId, today, horizonKey).catch(() => null),
      loadRecentStrength(admin, athleteId, today).catch(() => []),
    ]);

  const fixedWorkouts: NonNullable<TrainingAiInput["fixedWorkouts"]> = [...loadedFixedWorkouts];
  if (plannedFtpTest) {
    fixedWorkouts.push({
      date: plannedFtpTest.date,
      title: ftpTestTitle(plannedFtpTest.type),
      durationMinutes: ftpTestDurationMinutes(plannedFtpTest.type),
      intensity: "threshold",
      kind: "ftp_test" as const,
    });
    fixedWorkouts.sort((a, b) => a.date.localeCompare(b.date));
  }

  return {
    athleteName: profile.display_name ?? `${clubTexts.shortName}-lid`,
    goal: {
      title: goal.title,
      type: goal.goal_type,
      targetDate: goal.target_date,
      availableDays: goal.available_days ?? [],
      maxHoursPerWeek: goal.max_hours_per_week ? Number(goal.max_hours_per_week) : null,
      preferredMode: goal.preferred_mode,
      experienceLevel: goal.experience_level,
      desiredIntensity: goal.desired_intensity,
      riskNotes: goal.risk_notes,
      targetTime,
    },
    profile: profileForAi(profile, ftpTests[0]?.testedOn ?? null),
    symptoms: await loadSymptomLoadForAi(admin, athleteId),
    recentLoad: recent,
    currentLoad: currentWeeklyLoad({ recentLoad: recent, intervalsLoad }),
    wellness: wellnessInputForAi(wellness),
    intervalsLoad,
    upcomingEvents,
    compliance,
    availability,
    ...(recentStrength.length > 0 ? { recentStrength } : {}),
    seasonPlan,
    fixedWorkouts,
    ...(durationWishes.length > 0 ? { durationWishes } : {}),
    preferences: await preferencesForAi(admin, athleteId),
    protocols: await loadProtocolsForAi(admin, athleteId, today, horizonKey),
    planWindow: {
      from: today,
      to: horizonKey,
      goalBeyond: Boolean(goal.target_date) && String(goal.target_date).slice(0, 10) > horizonKey,
    },
  };
}

/**
 * Het schema waar een afgeleid plan bij hoort. Voor een basisplan is dat het
 * plan zelf; de kolom bestaat sinds 0113 maar kan bij oudere rijen leeg zijn,
 * vandaar de terugval op de parent-keten.
 */
export async function resolveRootPlanId(
  admin: ReturnType<typeof createAdminClient>,
  parentPlanId: string | null,
): Promise<string | null> {
  if (!parentPlanId) return null;
  const { data: parent } = await admin
    .from("training_plans")
    .select("id, profile_id, root_plan_id, parent_plan_id")
    .eq("id", parentPlanId)
    .maybeSingle();
  if (!parent) return null;
  if (parent.root_plan_id) return parent.root_plan_id as string;

  const { data: siblings } = await admin
    .from("training_plans")
    .select("id, parent_plan_id, root_plan_id, created_at")
    .eq("profile_id", parent.profile_id)
    .limit(500);
  return rootIdOf((siblings ?? []) as Parameters<typeof rootIdOf>[0], parentPlanId);
}

/**
 * Zet de workouts van een AI-concept in een schema. Gedeeld met de dagelijkse
 * cron: die had een eigen kopie zonder de 0-minutenfilter en zonder de cap op
 * 480, waardoor de duration-check een hele run kon laten klappen.
 */
export async function insertPlanWorkouts(
  admin: ReturnType<typeof createAdminClient>,
  plan: { id: string; profile_id: string; trainer_id: string | null },
  workouts: GeneratedWorkout[],
  /**
   * Beschikbaarheid als harde grens toepassen. Uit bij een dag-aanpassing: daar
   * geeft het lid zelf op hoeveel tijd het vandaag heeft, en dat mag meer zijn.
   */
  options: {
    fitToAvailability?: boolean;
    /**
     * Korte ritten zonder intensiteit als rustdag behandelen; zie
     * dropShortEasyRides(). "easy" (standaard) bij een nieuw schema of een
     * bijwerking: die vervangen een heel bereik, dus een weggevallen rit is echt
     * een rustdag. "recovery" bij het dagvoorstel: dat vervangt alleen de dagen
     * die het teruggeeft, en een weggevallen rustige duurrit liet de sleutelsessie
     * staan die hij moest vervangen. "keep" bij een dag-aanpassing: vraagt het
     * lid zelf om een rustig uurtje, dan hoort het dat ook te krijgen.
     */
    shortRidesAsRest?: "easy" | "recovery" | "keep";
    /**
     * De duur die het lid zelf koos ("Duur aanpassen") overnemen op de nieuwe
     * training van die dag. Aan bij een nieuw schema of een herziening; uit bij
     * een dag-aanpassing en een dagvoorstel, want die zijn zelf een nieuwere
     * keuze over die dag.
     */
    keepDurationWishes?: boolean;
  } = {},
) {
  const clubTexts = (await getClub()).texts;
  // Testdagen, dagen die het lid heeft vrijgemaakt, dagen waarop al een
  // training is gereden en dagen met een eigen rit of clubevent; zie
  // dropWorkoutsOnBlockedDays(). Gereden omdat een gereden training nooit wordt
  // vervangen: een nieuwe training kwam er dan náást te staan, als "niet
  // gereden" (12 september 2026). Eigen rit en clubevent omdat die ook nooit
  // worden vervangen: gaf de AI de ZRL-race van vandaag terug, dan stond hij er
  // twee keer (22 september 2026). De prompt verbood dat al; nu de code ook.
  const dates = workouts.map((workout) => workout.date).sort();
  let blockedDays = new Set<string>();
  if (dates.length > 0) {
    const { data: blocking } = await admin
      .from("training_workouts")
      .select("scheduled_at")
      .eq("profile_id", plan.profile_id)
      .or(
        "test_type.not.is.null,status.eq.skipped,status.eq.completed,origin.eq.member,origin.eq.event",
      )
      .is("superseded_at", null)
      .gte("scheduled_at", `${dates[0]}T00:00:00`)
      .lte("scheduled_at", `${dates[dates.length - 1]}T23:59:59`);
    blockedDays = new Set((blocking ?? []).map((row) => String(row.scheduled_at).slice(0, 10)));
  }

  // Beschikbaarheid is een plafond, en de AI houdt zich er niet altijd aan: geen
  // training op een dag zonder tijd, en niet langer dan de tijd die er is. Zie
  // ook fitScheduleToAvailability().
  const availability =
    options.fitToAvailability === false || dates.length === 0
      ? null
      : await loadAvailabilityRange(
          admin,
          plan.profile_id,
          dates[0],
          dates[dates.length - 1],
        ).catch(() => null);

  // De duur die het lid per dag zelf koos. Die gaat voor op de AI en op de
  // beschikbaarheid: het lid heeft hem voor díé dag gekozen. Alleen een dag
  // zonder tijd blijft leeg.
  const durationWishes = new Map<string, number>();
  if (options.keepDurationWishes && dates.length > 0) {
    const { data: wishes } = await admin
      .from("training_workouts")
      .select("scheduled_at, member_duration_minutes")
      .eq("profile_id", plan.profile_id)
      .eq("status", "planned")
      .is("superseded_at", null)
      .not("member_duration_minutes", "is", null)
      .gte("scheduled_at", `${dates[0]}T00:00:00`)
      .lte("scheduled_at", `${dates[dates.length - 1]}T23:59:59`)
      .order("updated_at", { ascending: true });
    for (const row of wishes ?? []) {
      durationWishes.set(String(row.scheduled_at).slice(0, 10), Number(row.member_duration_minutes));
    }
  }

  // Met de FTP van het lid worden ook doelen in watt leesbaar voor
  // alignWorkoutIntensities(); zonder FTP tellen alleen de %-doelen.
  const { data: profile } = await admin
    .from("profiles")
    .select("ftp_watts")
    .eq("id", plan.profile_id)
    .maybeSingle();
  const ftpWatts = Number(profile?.ftp_watts) > 0 ? Number(profile?.ftp_watts) : null;

  // Nooit een sleutelsessie op een krachtdag (strength-plan.ts). De prompt zegt
  // het al; dit is het vangnet, ook bij een dag-aanpassing.
  const strengthPlan =
    dates.length === 0
      ? null
      : (availability ??
        (await loadAvailabilityRange(admin, plan.profile_id, dates[0], dates[dates.length - 1]).catch(
          () => null,
        )));
  const strengthDates = new Set(
    strengthPlan ? strengthDatesInRange(strengthPlan, dates[0], dates[dates.length - 1]) : [],
  );
  const eased = easeKeySessionsOnStrengthDays(workouts, strengthDates, ftpWatts).workouts;

  const shortRides = options.shortRidesAsRest ?? "easy";
  const planned = shortRides === "keep" ? eased : dropShortEasyRides(eased, ftpWatts, shortRides);
  const rows = dropWorkoutsOnBlockedDays(planned, blockedDays)
    // Een rustdag komt soms als 0-minuten-workout terug; die hoort niet in het schema.
    .filter((workout) => Math.round(workout.durationMinutes) >= 1)
    .flatMap((workout) => {
      const limit = availability ? minutesForDate(availability, workout.date) : null;
      if (limit === 0) return [];
      assertWorkoutIntensity(workout.intensity);
      // De AI noemde blokken op 70-80% "tempo" en koos de intensiteit van de
      // workout los van zijn blokken; zie alignWorkoutIntensities().
      const aligned = alignWorkoutIntensities(
        workout.intensity,
        normalizeWorkoutBlocks(workout.structure, workout.intensity),
        ftpWatts,
      );
      const intensity = aligned.intensity;
      let title = conciseWorkoutTitle(workout.title, clubTexts.modules.training);
      let blocks = aligned.blocks;
      let durationMinutes = Math.min(480, Math.round(workout.durationMinutes));
      // Eén training per dag krijgt de wens; zette de AI er twee neer, dan
      // houdt de tweede zijn eigen duur.
      const wish = durationWishes.get(workout.date) ?? null;
      durationWishes.delete(workout.date);
      const target = wish ?? (limit != null && durationMinutes > limit ? limit : null);
      if (target != null && target !== durationMinutes) {
        blocks = resizeBlocks(blocks, target);
        durationMinutes = target;
        title = retitleForDuration(title, target);
      }
      return [{
        plan_id: plan.id,
        profile_id: plan.profile_id,
        trainer_id: plan.trainer_id,
        scheduled_at: `${workout.date}T09:00:00+01:00`,
        title,
        description: workout.description,
        duration_minutes: durationMinutes,
        intensity,
        target_type: workout.targetType,
        structure_json: blocks,
        method_label: methodLabelOf(workout.methodLabel),
        origin: "ai",
        member_duration_minutes: wish,
        intervals_external_id: `zwb-${plan.id}-${workout.date}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 48)}`,
      }];
    });
  if (rows.length === 0) return 0;

  const { error } = await admin.from("training_workouts").insert(rows);
  if (error) throw new Error(friendlyDbError(error.message));
  return rows.length;
}

/**
 * Zet een FTP-test als vaste afspraak in een schema. origin 'member' is geen
 * detail: alleen daarmee overleeft de test elke herziening — retireSupersededWorkouts
 * laat wat het lid zelf heeft vastgezet met rust.
 */
export async function insertFtpTestWorkout(
  admin: ReturnType<typeof createAdminClient>,
  input: {
    planId: string;
    profileId: string;
    trainerId: string | null;
    date: string;
    type: FtpTestType;
  },
): Promise<string> {
  const blocks = ftpTestBlocks(input.type);
  const title = ftpTestTitle(input.type);
  const { data, error } = await admin
    .from("training_workouts")
    .insert({
      plan_id: input.planId,
      profile_id: input.profileId,
      trainer_id: input.trainerId,
      scheduled_at: `${input.date}T09:00:00+01:00`,
      title,
      description:
        input.type === "ramp"
          ? "Trap tot je stukgaat; de laatste volledige minuut telt."
          : "Twintig minuten zo hard als je kunt volhouden; het gemiddelde telt.",
      duration_minutes: ftpTestDurationMinutes(input.type),
      intensity: "threshold",
      target_type: "power",
      structure_json: blocks,
      origin: "member",
      test_type: input.type,
      publish_status: "pending",
      intervals_external_id: `zwb-${input.planId}-${input.date}-ftp-test-${input.type}`,
    })
    .select("id")
    .single();
  if (error) throw new Error(friendlyDbError(error.message));
  return data.id as string;
}

/**
 * Maakt het schema bij een afgeronde generatie. Geeft null terug als er niets
 * neer te zetten viel; dat kan alleen bij een dagvoorstel.
 */
async function createPlanFromAiGeneration(
  admin: ReturnType<typeof createAdminClient>,
  generation: Pick<
    AiGenerationRow,
    | "id"
    | "profile_id"
    | "trainer_id"
    | "goal_id"
    | "parent_plan_id"
    | "adaptation_reason"
    | "adaptation_kind"
    | "adapt_from_date"
    | "ftp_test_type"
    | "ftp_test_date"
    | "created_at"
    | "prompt_summary"
  >,
  planDraft: GeneratedTrainingPlan,
): Promise<string | null> {
  const clubTexts = (await getClub()).texts;
  const { data: existingPlan, error: existingError } = await admin
    .from("training_plans")
    .select("id")
    .eq("ai_generation_id", generation.id)
    .maybeSingle();
  if (existingError) throw new Error(existingError.message);
  if (existingPlan) return existingPlan.id as string;

  // Afgeleid plan: dag-aanpassing (renner) of een bijwerking van het hele
  // resterende schema. De suffix maakt in de schemalijst zichtbaar welke van de
  // twee het is.
  const isAdaptation = Boolean(generation.parent_plan_id);
  const isPlanUpdate = generation.adaptation_kind === "plan_update";
  // Het dagelijkse voorstel uit de cron krijgt bewust géén suffix: de kaart in de
  // app toont zelf al dat het een voorstel is, en "(aanpassing vandaag)" hoort bij
  // de knop van de renner.
  const isDailyProposal = generation.adaptation_kind === "daily";
  // Een volgend blok is een herziening die voorbij het oude einde loopt. Het is
  // geen bijstelling van wat er stond, dus het krijgt geen "(bijgewerkt)".
  const isNextBlock = isPlanUpdate && isNextBlockGeneration(generation.prompt_summary);
  const title = isNextBlock
    ? planDraft.title
    : isPlanUpdate
    ? `${planDraft.title} (bijgewerkt)`
    : isDailyProposal
      ? planDraft.title
      : isAdaptation
        ? `${planDraft.title} (aanpassing vandaag)`
        : planDraft.title;

  // root_plan_id wijst naar het schema waar deze rij bij hoort. Zonder dat zou
  // de aanpassing weer als los programma in de schemalijst belanden.
  const rootPlanId = await resolveRootPlanId(admin, generation.parent_plan_id ?? null);
  const planCautions = [
    ...planDraft.cautions,
    ...zrlPlanSpecificityCautions(
      goalTypeFromPromptSummary(generation.prompt_summary),
      planDraft.workouts,
    ),
  ].filter((caution, index, all) => all.indexOf(caution) === index);

  // Een nieuw schema eindigt op het einde van zijn blok, wat het model ook
  // teruggeeft: de prompt vraagt het, dit dwingt het af.
  // Een herziening over een deel van het schema eindigt op dat venster; wat de
  // AI daarna nog teruggeeft valt weg.
  const blockEnd = isAdaptation
    ? isPlanUpdate
      ? rollingWindowEndDate(generation.prompt_summary)
      : null
    : planWindowEndDate(planDraft.endDate, generation.prompt_summary);
  const draftWorkouts = blockEnd
    ? planDraft.workouts.filter((workout) => String(workout.date).slice(0, 10) <= blockEnd)
    : planDraft.workouts;

  const { data: plan, error: planError } = await admin
    .from("training_plans")
    .insert({
      profile_id: generation.profile_id,
      trainer_id: generation.trainer_id,
      goal_id: generation.goal_id,
      ai_generation_id: generation.id,
      parent_plan_id: generation.parent_plan_id ?? null,
      root_plan_id: rootPlanId,
      adaptation_reason: generation.adaptation_reason ?? null,
      adaptation_kind: generation.adaptation_kind ?? (isAdaptation ? "day" : null),
      adapt_from_date: generation.adapt_from_date ?? null,
      title,
      summary: [
        planDraft.summary,
        ...planCautions.map((caution) => `${CAUTION_PREFIX}${caution}`),
      ].join("\n\n"),
      start_date: planDraft.startDate,
      end_date: isPlanUpdate
        ? planUpdateEndDate(planDraft.endDate, generation.prompt_summary)
        : blockEnd ?? planDraft.endDate,
      status: "draft",
      source: "ai",
    })
    .select("id")
    .single();
  if (planError) {
    const { data: duplicatePlan } = await admin
      .from("training_plans")
      .select("id")
      .eq("ai_generation_id", generation.id)
      .maybeSingle();
    if (duplicatePlan) return duplicatePlan.id as string;
    throw new Error(friendlyDbError(planError.message));
  }

  // Een basisplan is zijn eigen schema. Dat kan pas na de insert: we hebben het
  // id nodig dat de database net heeft toegekend.
  if (!rootPlanId) {
    await admin.from("training_plans").update({ root_plan_id: plan.id }).eq("id", plan.id);
  }

  // De gevraagde FTP-test. Die kon bij de generatie nog geen workout worden —
  // dit plan bestond toen niet — maar de AI heeft er wel omheen gepland, want
  // hij zat als vast blok in de input. Vóór de workouts van het plan, zodat
  // insertPlanWorkouts() de testdag vrij houdt.
  const ftpTestType = asFtpTestType(generation.ftp_test_type);
  if (ftpTestType && generation.ftp_test_date) {
    await insertFtpTestWorkout(admin, {
      planId: plan.id,
      profileId: generation.profile_id,
      trainerId: generation.trainer_id,
      date: String(generation.ftp_test_date).slice(0, 10),
      type: ftpTestType,
    }).catch(() => null);
  }

  // Bij een dag-aanpassing gaf het lid zelf de tijd van vandaag op; die gaat
  // dan voor op de opgeslagen beschikbaarheid.
  const memberSetTime =
    generation.adaptation_kind === "day" || (isAdaptation && !generation.adaptation_kind);
  const inserted = await insertPlanWorkouts(
    admin,
    { id: plan.id, profile_id: generation.profile_id, trainer_id: generation.trainer_id },
    draftWorkouts,
    {
      fitToAvailability: !memberSetTime,
      shortRidesAsRest: memberSetTime ? "keep" : isAdaptation && !isPlanUpdate ? "recovery" : "easy",
      keepDurationWishes: !isAdaptation || isPlanUpdate,
    },
  );

  // Een dagvoorstel zonder één training om neer te zetten verandert niets: de AI
  // vond dat er niets hoefde te veranderen, koos een rustdag, of alles viel weg
  // op een testdag, een vaste afspraak of een dag zonder tijd. Zo'n leeg plan
  // werd toch gepubliceerd, met een melding erbij, en is weggegooid werk. Nog
  // niets van dit plan staat in intervals.icu, dus het kan zonder sporen weg.
  if (isDailyProposal && inserted === 0) {
    await admin.from("training_plans").delete().eq("id", plan.id);
    return null;
  }

  // Het openstaande herzieningsverzoek is hiermee ingelost. Alleen wat ouder is
  // dan deze generatie: wijzigde het lid iets terwijl de AI werkte, dan zat dat
  // niet in de invoer en moet het verzoek blijven staan voor de volgende ronde.
  // Dynamische import, anders verwijzen draft.ts en replan.ts naar elkaar.
  if (generation.adaptation_kind === "plan_update") {
    const { clearReplanPending } = await import("@/lib/training/replan");
    await clearReplanPending(admin, generation.profile_id, generation.created_at).catch(
      () => null,
    );
  }

  // Schema's die het lid zelf maakt (dag-aanpassing of zelf coachend) hoeven
  // niet langs een trainer: die gaan direct door naar intervals.icu.
  const selfManaged = isAdaptation || generation.trainer_id === generation.profile_id;
  let autoPublished = false;
  if (selfManaged) {
    const push = await pushPlanWorkoutsToIntervals(admin, plan.id, generation.profile_id).catch(
      () => null,
    );
    if (push?.connected && push.failed === 0) {
      await admin
        .from("training_plans")
        .update({
          status: "published",
          published_by: generation.profile_id,
          published_at: new Date().toISOString(),
        })
        .eq("id", plan.id);
      autoPublished = true;
      await extendRootPlanEnd(admin, plan.id).catch(() => null);
      // Een nieuw basisplan dat het lid zelf maakte: dit is nu het schema.
      if (!isAdaptation) {
        await archiveOtherBasePlans(admin, plan.id, generation.profile_id).catch(() => 0);
      }
    }
  }

  await sendNotificationToMembers(
    "on_training_plan",
    {
      title: isAdaptation ? "Aangepast schema klaar" : "Nieuw trainingsconcept",
      body: autoPublished
        ? `Je schema staat klaar in ${clubTexts.shortName} en intervals.icu.`
        : isAdaptation
          ? "Je aangepaste schema van vandaag staat klaar als concept."
          : "Je trainer heeft een nieuw conceptschema klaargezet.",
      url: "/zwbeter-worden",
      tag: `training-plan-${plan.id}`,
    },
    { profileIds: [generation.profile_id] },
  ).catch(() => null);

  // Dag-aanpassing gaat direct door naar intervals.icu; de trainer beoordeelt
  // achteraf. Zonder dit bericht zou die niet weten dat de week is afgeweken en
  // dus ook niet dat de rest van de week bijgesteld moet worden.
  if (isAdaptation && generation.trainer_id && generation.trainer_id !== generation.profile_id) {
    const { data: athlete } = await admin
      .from("profiles")
      .select("display_name")
      .eq("id", generation.profile_id)
      .maybeSingle();
    const name = athlete?.display_name ?? "Een lid";
    await sendNotificationToMembers(
      "on_training_plan",
      {
        title: isNextBlock
          ? "Volgend blok klaargezet"
          : isPlanUpdate
            ? "Schema bijgewerkt"
            : "Aanpassing om te beoordelen",
        body: isNextBlock
          ? autoPublished
            ? `${name} zette het volgende blok van het schema klaar. Het staat al in intervals.icu — bekijk of de opzet klopt.`
            : `${name} zette het volgende blok van het schema klaar. Bekijk het concept.`
          : isPlanUpdate
            ? autoPublished
              ? `Het schema van ${name} is bijgewerkt en staat al in intervals.icu — bekijk of het nog klopt.`
              : `Het schema van ${name} is bijgewerkt. Bekijk het concept.`
            : autoPublished
              ? `${name} paste de training van vandaag aan. Die staat al in intervals.icu — bekijk of de rest van de week nog past.`
              : `${name} maakte een aanpassing voor vandaag. Bekijk het concept.`,
        url: "/zwbeter-worden",
        tag: `training-adaptation-${plan.id}`,
      },
      { profileIds: [generation.trainer_id] },
    ).catch(() => null);
  }

  revalidatePath("/zwbeter-worden", "layout");
  return plan.id as string;
}

export async function generateAiDraftFromForm(formData: FormData): Promise<TrainingDraftResult> {
  try {
    const { user, access } = await currentUser();
    if (!access.has("training.ai_generate") || !access.has("training.create_plans")) {
      throw new Error("Geen rechten om AI-trainingsschema's te maken.");
    }

    const athleteId = mustString(formData.get("athlete_id"), "Lid");
    const goalId = mustString(formData.get("goal_id"), "Doel");
    const promptText = optionalString(formData.get("prompt_text")) ?? defaultTrainingPrompt();
    const admin = createAdminClient();
    if (!access.has("training.manage_assignments") && !(await canCoach(admin, user.id, athleteId))) {
      throw new Error("Dit lid heeft jou geen actieve trainer-toegang gegeven.");
    }

    // Begint dit schema met een FTP-test, dan gaat die als vast blok mee in de
    // input zodat de AI er omheen plant. De workout zelf kan hier nog niet
    // bestaan — er is nog geen plan om hem aan te hangen — dus hij wordt bij het
    // aanmaken van het plan neergezet, uit deze twee velden.
    const ftpTestType = asFtpTestType(formData.get("ftp_test"));
    const ftpTestDate = ftpTestType
      ? optionalString(formData.get("ftp_test_date")) ?? amsterdamDayKey()
      : null;
    if (ftpTestDate && !/^\d{4}-\d{2}-\d{2}$/.test(ftpTestDate)) {
      throw new Error("Ongeldige datum voor de FTP-test.");
    }

    const input = await buildTrainingInput(
      admin,
      athleteId,
      goalId,
      ftpTestType && ftpTestDate ? { date: ftpTestDate, type: ftpTestType } : null,
    );
    const background = await startTrainingPlanDraftBackground(input, promptText, {
      model: process.env.OPENAI_TRAINING_MODEL?.trim() || "gpt-5.5",
      reasoningEffort: "medium",
      timeoutMs: 15_000,
      kind: "nieuw_schema",
      meter: { profileId: athleteId, trigger: "member" },
    });
    const initialStatus: TrainingDraftStatus = background.status === "queued" ? "queued" : "in_progress";

    const { data: aiRow, error: aiError } = await admin
      .from("training_ai_generations")
      .insert({
        profile_id: athleteId,
        trainer_id: user.id,
        goal_id: goalId,
        model: background.model,
        status: initialStatus,
        prompt_text: promptText,
        prompt_summary: background.promptSummary,
        openai_response_id: background.responseId,
        ftp_test_type: ftpTestType,
        ftp_test_date: ftpTestDate,
      })
      .select("id")
      .single();
    if (aiError) throw new Error(aiError.message);

    revalidatePath("/zwbeter-worden", "layout");
    return {
      ok: true,
      generationId: aiRow.id as string,
      status: initialStatus,
      message: "AI-concept wordt gemaakt.",
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "AI-concept maken faalde." };
  }
}

// Renner-actie "pas vandaag aan" — zelfde achtergrond-flow als de trainer-knop,
// maar met de adaptieve dag-prompt en de tijd/gevoel-signalen. Voorkomt de
// serverless-timeout die de oude synchrone versie liet crashen.
export async function startTodayAdjustmentDraft(
  formData: FormData,
): Promise<TrainingDraftResult | TodayAdjustmentDirect> {
  const clubTexts = (await getClub()).texts;
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();

    const availableMinutes = optionalNumber(formData.get("available_minutes"));
    if (availableMinutes != null && availableMinutes < MIN_ADJUST_MINUTES) {
      return { ok: false, error: `Vul minstens ${MIN_ADJUST_MINUTES} minuten in, of kies Rustdag.` };
    }
    if (availableMinutes != null && availableMinutes > MAX_ADJUST_MINUTES) {
      return { ok: false, error: `Vul hoogstens ${MAX_ADJUST_MINUTES} minuten in.` };
    }
    const feelingRaw = optionalString(formData.get("feeling"));
    const feeling =
      feelingRaw === "tired" || feelingRaw === "fresh" || feelingRaw === "normal"
        ? feelingRaw
        : null;
    const note = optionalString(formData.get("note"));
    const today = amsterdamDayKey();

    // Alleen minder tijd: inkorten zoals "Duur aanpassen", de intervallen
    // blijven staan (shorten-today.ts). Moe, fris of een notitie gaan naar de AI.
    if (availableMinutes != null && (feeling == null || feeling === "normal") && !note) {
      const shortened = await shortenTodayWorkout(admin, user.id, today, availableMinutes);
      if (shortened.kind === "shortened") {
        revalidatePath("/zwbeter-worden", "layout");
        return { ok: true, direct: true, message: `Ingekort tot ${shortened.minutes} minuten.` };
      }
      if (shortened.kind === "fits") {
        return { ok: true, direct: true, message: "Je training past al in die tijd." };
      }
    }

    // Actief schema van de renner zelf (gepubliceerd > goedgekeurd), nog lopend.
    // Alleen basisplannen: een eerdere aanpassing is geen schema om op voort te
    // bouwen, en zou de parent-keten nodeloos verlengen.
    const { data: plans } = await admin
      .from("training_plans")
      .select("id, goal_id, trainer_id, status, end_date, title")
      .eq("profile_id", user.id)
      .is("parent_plan_id", null)
      .in("status", ["published", "approved"])
      .gte("end_date", today)
      .order("status", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(5);
    const active =
      (plans ?? []).find((p) => p.status === "published") ?? (plans ?? [])[0];
    if (!active) {
      return { ok: false, error: "Geen actief schema gevonden om aan te passen." };
    }

    // Het deel van het lopende schema dat de aanpassing raakt: vandaag t/m het
    // einde van deze week. Zonder deze context kan de AI niet aanpassen wat er
    // staat en verzint hij de week opnieuw.
    const weekEnd = endOfWeekKey(today);
    const planTo = active.end_date && String(active.end_date).slice(0, 10) < weekEnd
      ? String(active.end_date).slice(0, 10)
      : weekEnd;

    const [{ data: goal }, { data: profile }, { data: planned }] = await Promise.all([
      active.goal_id
        ? admin.from("training_goals").select("*").eq("id", active.goal_id).maybeSingle()
        : Promise.resolve({ data: null }),
      admin
        .from("profiles")
        .select("display_name, ftp_watts, weight_kg, zrl_category, sex")
        .eq("id", user.id)
        .single(),
      // Op profiel en datum, niet op plan_id: eerdere aanpassingen wonen in
      // afgeleide plannen, en die horen net zo goed bij het lopende schema.
      admin
        .from("training_workouts")
        .select("scheduled_at, title, duration_minutes, intensity")
        .eq("profile_id", user.id)
        .is("superseded_at", null)
        .eq("status", "planned")
        // Vaste afspraken staan al in fixedWorkouts; zie de cron.
        .not("origin", "in", "(member,event)")
        .is("test_type", null)
        .gte("scheduled_at", `${today}T00:00:00`)
        .lte("scheduled_at", `${planTo}T23:59:59`)
        .order("scheduled_at", { ascending: true }),
    ]);
    if (!profile) return { ok: false, error: "Profiel niet gevonden." };

    const { wellnessForAi, wellnessInputForAi } = await import("@/lib/training/wellness");
    const [wellness, yesterday, todayRides, recentLoad, intervalsLoad, availability, fixedWorkouts, ftpTests, recentStrength] =
      await Promise.all([
        wellnessForAi(admin, user.id, { fresh: true }).catch(() => null),
        buildYesterdayContext(admin, user.id).catch(() => null),
        buildTodayRides(admin, user.id).catch(() => []),
        buildRecentLoad(admin, user.id),
        buildIntervalsLoad(admin, user.id),
        availabilityForAi(admin, user.id, today, planTo),
        loadFixedWorkouts(admin, user.id, today, planTo).catch(() => []),
        loadFtpTests(admin, user.id, 1).catch(() => []),
        // Vers: wie net uit de sportschool komt en zijn dag aanpast, moet die
        // sessie meetellen.
        loadRecentStrength(admin, user.id, today, { refresh: true }).catch(() => []),
      ]);

    const input: TrainingAiInput = {
      athleteName: profile.display_name ?? `${clubTexts.shortName}-lid`,
      goal: {
        title: goal?.title ?? "Lopend schema",
        type: goal?.goal_type ?? "base_fitness",
        targetDate: goal?.target_date ?? null,
        availableDays: goal?.available_days ?? [],
        maxHoursPerWeek: goal?.max_hours_per_week ? Number(goal.max_hours_per_week) : null,
        preferredMode: goal?.preferred_mode ?? "mixed",
        experienceLevel: goal?.experience_level ?? "intermediate",
        desiredIntensity: goal?.desired_intensity ?? "balanced",
        riskNotes: goal?.risk_notes ?? null,
      },
      profile: profileForAi(profile, ftpTests[0]?.testedOn ?? null),
      recentLoad,
      currentLoad: currentWeeklyLoad({ recentLoad, intervalsLoad }),
      wellness: wellnessInputForAi(wellness),
      intervalsLoad,
      availability,
      ...(recentStrength.length > 0 ? { recentStrength } : {}),
      fixedWorkouts,
      preferences: await preferencesForAi(admin, user.id),
      protocols: await loadProtocolsForAi(admin, user.id, today, planTo),
      today: { availableMinutes, feeling, note },
      todayRides,
      yesterday,
      currentPlan: {
        title: (active.title as string | null) ?? "Lopend schema",
        fromDate: today,
        toDate: planTo,
        workouts: (planned ?? []).map((workout) => ({
          date: String(workout.scheduled_at).slice(0, 10),
          title: workout.title as string,
          durationMinutes: Number(workout.duration_minutes ?? 0),
          intensity: workout.intensity as string,
        })),
      },
    };

    const adaptationReason = `Renner-aanpassing: tijd=${availableMinutes ?? "-"}min, gevoel=${feeling ?? "-"}.`;
    const prompt = adaptiveDailyPrompt();
    const background = await startTrainingPlanDraftBackground(input, prompt, {
      model: process.env.OPENAI_TRAINING_MODEL?.trim() || "gpt-5.5",
      reasoningEffort: "low",
      timeoutMs: 15_000,
      kind: "day",
      // Een dag-aanpassing mag één workout zijn; het oude minimum van 3 dwong de
      // AI om de rest van de week te verzinnen.
      minWorkouts: 1,
      meter: { profileId: user.id, trigger: "member" },
    });
    const initialStatus: TrainingDraftStatus =
      background.status === "queued" ? "queued" : "in_progress";

    const { data: aiRow, error: aiError } = await admin
      .from("training_ai_generations")
      .insert({
        profile_id: user.id,
        trainer_id: active.trainer_id,
        goal_id: active.goal_id,
        parent_plan_id: active.id,
        adaptation_reason: adaptationReason,
        adaptation_kind: "day",
        model: background.model,
        status: initialStatus,
        prompt_text: prompt,
        prompt_summary: background.promptSummary,
        openai_response_id: background.responseId,
      })
      .select("id")
      .single();
    if (aiError) throw new Error(aiError.message);

    revalidatePath("/zwbeter-worden", "layout");
    return {
      ok: true,
      generationId: aiRow.id as string,
      status: initialStatus,
      message: "Aanpassing wordt gemaakt.",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Aanpassing maken faalde.",
    };
  }
}

/**
 * Einddatum van een bijgewerkt schema: minstens het einde van de periode waarom
 * gevraagd is. Bij publiceren vervangt dit schema alles van adapt_from_date tot en
 * met end_date, behalve wat vóór het publiceren al had moeten beginnen. Liet de AI het schema eerder eindigen, bijvoorbeeld op een naar
 * voren gehaalde doeldatum, dan bleven de oude workouts daarna gewoon staan naast
 * wat hen had moeten vervangen.
 */
export function planUpdateEndDate(aiEndDate: string, promptSummary: string | null): string {
  const rolling = rollingWindowEndDate(promptSummary);
  if (rolling) return rolling;
  let requested: unknown;
  try {
    requested = (JSON.parse(promptSummary ?? "") as { planUpdate?: { toDate?: unknown } })
      .planUpdate?.toDate;
  } catch {
    return aiEndDate;
  }
  if (typeof requested !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(requested)) return aiEndDate;
  return requested > String(aiEndDate).slice(0, 10) ? requested : aiEndDate;
}

/**
 * Einde van het venster van een herziening die maar een deel van het schema
 * herschrijft (replan-window.ts), of null. Daar is het einde hard: het bereik
 * van de herziening wordt bij publiceren als vervangen gemarkeerd
 * (publishRange), en een latere einddatum van de AI zou de weken erna wissen.
 */
export function rollingWindowEndDate(promptSummary: string | null): string | null {
  let update: { rollingWindow?: unknown; toDate?: unknown } | undefined;
  try {
    update = (JSON.parse(promptSummary ?? "") as { planUpdate?: typeof update }).planUpdate;
  } catch {
    return null;
  }
  if (update?.rollingWindow !== true) return null;
  const to = update.toDate;
  return typeof to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : null;
}

/** Is deze herziening een volgend blok? Leest planUpdate.nextBlock uit de AI-invoer. */
export function isNextBlockGeneration(promptSummary: string | null): boolean {
  try {
    return (
      (JSON.parse(promptSummary ?? "") as { planUpdate?: { nextBlock?: unknown } }).planUpdate
        ?.nextBlock === true
    );
  } catch {
    return false;
  }
}

/**
 * Einddatum van een nieuw schema: nooit voorbij het blok waarvoor het is
 * gevraagd (planWindow.to in de AI-invoer). Geeft null als die invoer er niet
 * is, zodat een generatie van vóór de blokken zijn eigen einddatum houdt.
 */
export function planWindowEndDate(aiEndDate: string, promptSummary: string | null): string | null {
  let requested: unknown;
  try {
    requested = (JSON.parse(promptSummary ?? "") as { planWindow?: { to?: unknown } }).planWindow
      ?.to;
  } catch {
    return null;
  }
  if (typeof requested !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(requested)) return null;
  const ai = String(aiEndDate).slice(0, 10);
  return ai && ai < requested ? ai : requested;
}

/**
 * De doelrij na "schema bijwerken". Niet meegegeven velden (undefined) houden hun
 * huidige waarde, zodat een aanroeper alleen hoeft mee te geven wat er verandert.
 * De doeldatum mag expliciet leeg (null): met `??` bleef een gewiste datum
 * stilletjes staan.
 */
export function applyGoalUpdates(
  goal: {
    max_hours_per_week: number | string | null;
    desired_intensity: string;
    goal_type: string;
    target_date: string | null;
    available_days: string[] | null;
  },
  goalUpdates: GoalUpdates | undefined,
) {
  return {
    max_hours_per_week: goalUpdates?.max_hours_per_week ?? goal.max_hours_per_week,
    desired_intensity: goalUpdates?.desired_intensity ?? goal.desired_intensity,
    goal_type: goalUpdates?.goal_type ?? goal.goal_type,
    target_date:
      goalUpdates?.target_date === undefined ? goal.target_date : goalUpdates.target_date,
    available_days: goalUpdates?.available_days ?? goal.available_days ?? [],
  };
}

/** Wat het bijwerkformulier aan het doel wil veranderen. */
export function goalUpdatesFromForm(formData: FormData): GoalUpdates {
  const days = formData.getAll("available_days").map(String).filter(Boolean);
  const text = (name: string) => String(formData.get(name) ?? "").trim() || null;
  const hours = Number(String(formData.get("max_hours_per_week") ?? "").replace(",", "."));
  return {
    max_hours_per_week:
      text("max_hours_per_week") && Number.isFinite(hours) ? hours : undefined,
    desired_intensity: text("desired_intensity") ?? undefined,
    goal_type: text("goal_type") ?? undefined,
    // Een leeg datumveld is een gewiste doeldatum; alleen een ontbrekend veld
    // laat de huidige staan.
    target_date: formData.has("target_date") ? text("target_date") : undefined,
    available_days: days.length > 0 ? days : undefined,
  };
}

/** Zelfde lijst als het doelformulier; de database kent een check op dezelfde waarden. */
const GOAL_TYPE_VALUES = [
  "zrl",
  "ladder",
  "outdoor_event",
  "gran_fondo",
  "ftp",
  "base_fitness",
  "rebuild",
];

/**
 * Doeltype en doeldatum waarmee het lopende schema is gegenereerd, tegen de
 * nieuwe waarden. Leest de AI-invoer van die generatie (prompt_summary); zonder
 * leesbare invoer is er niets te vergelijken en komt er niets uit.
 */
export function changedSinceSchedule(
  promptSummary: string | null,
  after: { goal_type: string; target_date: string | null },
): NonNullable<TrainingAiInput["planUpdate"]>["changed"] {
  if (!promptSummary) return {};
  let goal: { type?: unknown; targetDate?: unknown } | undefined;
  try {
    goal = (JSON.parse(promptSummary) as { goal?: typeof goal }).goal;
  } catch {
    return {};
  }
  if (!goal) return {};
  const changed: NonNullable<TrainingAiInput["planUpdate"]>["changed"] = {};
  if (typeof goal.type === "string" && goal.type !== after.goal_type) {
    changed.goalType = [goal.type, after.goal_type];
  }
  const dateBefore =
    typeof goal.targetDate === "string" && goal.targetDate ? goal.targetDate.slice(0, 10) : null;
  const dateAfter = after.target_date ? String(after.target_date).slice(0, 10) : null;
  if ("targetDate" in goal && dateBefore !== dateAfter) {
    changed.targetDate = [dateBefore, dateAfter];
  }
  return changed;
}

/** Alleen de velden die daadwerkelijk veranderen, als [oud, nieuw]. */
function changedGoalFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): NonNullable<TrainingAiInput["planUpdate"]>["changed"] {
  const changed: NonNullable<TrainingAiInput["planUpdate"]>["changed"] = {};
  const hoursBefore = before.max_hours_per_week == null ? null : Number(before.max_hours_per_week);
  const hoursAfter = after.max_hours_per_week == null ? null : Number(after.max_hours_per_week);
  if (hoursBefore !== hoursAfter) changed.hoursPerWeek = [hoursBefore, hoursAfter];
  if (before.desired_intensity !== after.desired_intensity) {
    changed.intensity = [String(before.desired_intensity), String(after.desired_intensity)];
  }
  if (before.goal_type !== after.goal_type) {
    changed.goalType = [String(before.goal_type), String(after.goal_type)];
  }
  if ((before.target_date ?? null) !== (after.target_date ?? null)) {
    changed.targetDate = [
      (before.target_date as string | null) ?? null,
      (after.target_date as string | null) ?? null,
    ];
  }
  const daysBefore = (before.available_days as string[] | null) ?? [];
  const daysAfter = (after.available_days as string[] | null) ?? [];
  if (daysBefore.join(",") !== daysAfter.join(",")) {
    changed.availableDays = [daysBefore, daysAfter];
  }
  return changed;
}

/** Nieuwe uitgangspunten voor het doel; alleen de velden die je wilt wijzigen. */
export type GoalUpdates = Partial<{
  max_hours_per_week: number | null;
  desired_intensity: string;
  goal_type: string;
  target_date: string | null;
  available_days: string[];
}>;

type PlanUpdateArgs = {
  admin: ReturnType<typeof createAdminClient>;
  planId: string;
  actorId: string;
  reason: string;
  /**
   * Wie de herziening veroorzaakte, voor ai_usage (0316): "member" als het lid
   * op een knop tikte, "follow_up" als het schema meeging met een wijziging.
   */
  trigger: AiTrigger;
  goalUpdates?: GoalUpdates;
  authorized?: boolean;
  /**
   * Het volgende blok: de herziening loopt door tot twaalf weken vanaf vandaag
   * in plaats van tot het einde van het lopende schema.
   */
  nextBlock?: boolean;
  /**
   * Alleen de komende twee weken herschrijven, plus de weken die een wijziging
   * sinds de vorige herziening raakt (replan-window.ts). Voor de automatische
   * herzieningen; het formulier herschrijft het hele schema.
   */
  rollingWindow?: boolean;
};

type PreparedPlanUpdate = {
  plan: { id: string; profile_id: string; trainer_id: string | null; goal_id: string };
  fromDate: string;
  input: TrainingAiInput;
  prompt: string;
};

/**
 * Loopt er al een herziening voor dit lid?
 *
 * Twee herzieningen tegelijk leveren twee schema's op, en die vechten om
 * dezelfde dagen: wie het laatst publiceert vervangt de workouts van de ander,
 * terwijl die ander nog naar intervals.icu staat te pushen. Op 24 augustus 2026
 * gebeurde dat bij drie leden — een schuifbalk in de beschikbaarheid vuurde een
 * herziening af, zes seconden later drukte dezelfde persoon op "Schema
 * bijwerken", en er bleven 85 losse events in intervals.icu achter.
 *
 * requestReplan() had daar al een demping voor, maar de knop gaat rechtstreeks
 * naar startPlanUpdate en liep er dus omheen. Vandaar deze grendel op de
 * gedeelde voorbereiding, waar beide routes én de cron langskomen.
 *
 * Alleen wat écht nog loopt telt mee. Een generatie die is blijven hangen mag
 * het bijwerken niet voorgoed blokkeren; na STALE_GENERATION_MINUTES neemt de
 * dagelijkse cron hem over en tellen we hem hier niet meer.
 */
export async function planUpdateRunning(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
): Promise<boolean> {
  const since = new Date(Date.now() - STALE_GENERATION_MINUTES * 60_000).toISOString();
  const { data } = await admin
    .from("training_ai_generations")
    .select("id")
    .eq("profile_id", profileId)
    .eq("adaptation_kind", "plan_update")
    .in("status", ["queued", "in_progress"])
    .gte("created_at", since)
    .limit(1);
  return (data ?? []).length > 0;
}

/**
 * Wanneer het schema voor het laatst als geheel is bijgewerkt: de laatste
 * geslaagde herziening, anders het aanmaken van het basisplan. Een dagaanpassing
 * telt niet; die laat de weken erna met rust.
 */
async function lastRevisionAt(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
  planCreatedAt: string,
): Promise<string> {
  const { data } = await admin
    .from("training_ai_generations")
    .select("created_at")
    .eq("profile_id", profileId)
    .eq("adaptation_kind", "plan_update")
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const last = data?.created_at ? String(data.created_at) : null;
  return last && Date.parse(last) > Date.parse(planCreatedAt) ? last : planCreatedAt;
}

/**
 * Alles wat een herziening nodig heeft, klaargezet: rechten gecontroleerd, het
 * doel bijgewerkt, de resterende workouts erbij en de AI-input compleet.
 *
 * Gedeeld door de twee routes hieronder: de directe (achtergrondgeneratie, het
 * lid kijkt mee en haalt hem op) en de automatische (synchroon, want er kijkt
 * niemand mee).
 *
 * `authorized` is voor de trainer-route: die heeft zijn toegang al gecontroleerd
 * met de rechten van de aanroeper. Zonder die vlag mag alleen het lid zelf.
 */
async function preparePlanUpdate({
  admin,
  planId,
  actorId,
  reason,
  goalUpdates,
  authorized = false,
  nextBlock = false,
  rollingWindow = false,
}: PlanUpdateArgs): Promise<
  { ok: false; error: string } | { ok: true; prepared: PreparedPlanUpdate }
> {
  const { data: plan } = await admin
    .from("training_plans")
    .select(
      "id, profile_id, trainer_id, goal_id, title, summary, end_date, status, root_plan_id, created_at",
    )
    .eq("id", planId)
    .maybeSingle();
  if (!plan) return { ok: false, error: "Schema niet gevonden." };
  if (!authorized && plan.profile_id !== actorId) {
    return { ok: false, error: "Geen trainer-toegang voor dit lid." };
  }
  if (!plan.goal_id) {
    return { ok: false, error: "Dit schema hangt niet aan een doel; maak een nieuw schema." };
  }

  if (await planUpdateRunning(admin, plan.profile_id)) {
    return {
      ok: false,
      error: "Er wordt al een bijgewerkt schema gemaakt. Wacht tot dat klaar is.",
    };
  }

  const { data: goal } = await admin
    .from("training_goals")
    .select("*")
    .eq("id", plan.goal_id)
    .maybeSingle();
  if (!goal) return { ok: false, error: "Doel niet gevonden." };

  const fromDate = amsterdamDayKey();
  const planEnd = String(plan.end_date).slice(0, 10);
  if (planEnd < fromDate) {
    return { ok: false, error: "Dit schema is al afgelopen; maak een nieuw schema." };
  }
  if (nextBlock && daysBetween(fromDate, planEnd) > NEXT_BLOCK_LEAD_DAYS) {
    return {
      ok: false,
      error: "Het volgende blok kan vanaf twee weken voor het einde van je schema.",
    };
  }

  if (goalUpdates?.goal_type !== undefined && !GOAL_TYPE_VALUES.includes(goalUpdates.goal_type)) {
    return { ok: false, error: "Ongeldig doeltype." };
  }

  const updates = applyGoalUpdates(goal, goalUpdates);
  const changedInGoal = changedGoalFields(goal, updates);

  // Een volgend blok loopt twaalf weken vanaf vandaag, of tot de doeldatum als
  // die eerder komt. Een doeldatum die al binnen het lopende blok lag telt niet
  // meer: daarna gaat het schema gewoon een blok verder.
  const goalDate = updates.target_date ? String(updates.target_date).slice(0, 10) : null;
  const toDate = nextBlock
    ? await blockEndForGoal(
        admin,
        plan.profile_id,
        plan.goal_id,
        fromDate,
        blockEndDate(fromDate, goalDate && goalDate > planEnd ? goalDate : null),
      )
    : rollingWindow
      ? replanWindowEnd(
          fromDate,
          planEnd,
          await changeReachSince(
            admin,
            plan.profile_id,
            await lastRevisionAt(admin, plan.profile_id, String(plan.created_at)),
            fromDate,
          ).catch((): ChangeReach => "all"),
        )
      : planEnd;

  // Doel bijwerken vóór de generatie, zodat buildTrainingInput en elke volgende
  // generatie met de nieuwe uitgangspunten werken.
  if (Object.keys(changedInGoal).length > 0) {
    const { error: goalError } = await admin
      .from("training_goals")
      .update(updates)
      .eq("id", plan.goal_id);
    if (goalError) throw new Error(goalError.message);
  }

  // Op profiel en datum, niet op plan_id: eerdere aanpassingen wonen in
  // afgeleide plannen en horen net zo goed bij het lopende schema.
  const { data: remaining } = await admin
    .from("training_workouts")
    .select("scheduled_at, title, duration_minutes, intensity")
    .eq("profile_id", plan.profile_id)
    .is("superseded_at", null)
    .eq("status", "planned")
    // Vaste afspraken staan al in fixedWorkouts; dubbel meegegeven kopieerde de
    // AI ze als eigen training.
    .not("origin", "in", "(member,event)")
    .is("test_type", null)
    .gte("scheduled_at", `${fromDate}T00:00:00`)
    .lte("scheduled_at", `${toDate}T23:59:59`)
    .order("scheduled_at", { ascending: true });

  // Herschrijft deze herziening maar een deel, dan krijgt de AI de week erna
  // als context mee, zodat het venster daar netjes op aansluit.
  const partial = rollingWindow && toDate < planEnd;
  const { data: following } = partial
    ? await admin
        .from("training_workouts")
        .select("scheduled_at, title, duration_minutes, intensity")
        .eq("profile_id", plan.profile_id)
        .is("superseded_at", null)
        .eq("status", "planned")
        .gt("scheduled_at", `${toDate}T23:59:59`)
        .lte("scheduled_at", `${shiftDays(toDate, 7)}T23:59:59`)
        .order("scheduled_at", { ascending: true })
    : { data: null };

  // De omschrijving van het schéma zoals het nu loopt, niet die van het
  // basisplan. Een herziening hangt aan het basisplan, en dat draagt nog de
  // samenvatting van de allereerste generatie — inclusief de uitgangspunten die
  // sindsdien zijn veranderd. Zo bleef een schema verwijzen naar de zes uur per
  // week waarmee het ooit begon terwijl het doel allang op tien stond.
  const { data: newest } = await admin
    .from("training_plans")
    .select("title, summary, ai_generation_id")
    .eq("profile_id", plan.profile_id)
    .eq("root_plan_id", plan.root_plan_id ?? plan.id)
    .in("status", ["published", "approved"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Wat er verandert ten opzichte van het doel waarmee het lopende schema is
  // gemaakt, niet alleen ten opzichte van de doelrij van vlak voor deze klik.
  // Dat verschil is er niet meer zodra het doel al is opgeslagen: bij een tweede
  // poging na een mislukte generatie, of wanneer de knop net geblokkeerd was door
  // een lopende herziening. De AI kreeg dan een lege `changed`, een oude
  // samenvatting die "basisconditie" zei, en hield die opzet aan.
  const { data: builtWith } = newest?.ai_generation_id
    ? await admin
        .from("training_ai_generations")
        .select("prompt_summary")
        .eq("id", newest.ai_generation_id)
        .maybeSingle()
    : { data: null };
  const changed = {
    ...changedSinceSchedule(builtWith?.prompt_summary ?? null, updates),
    ...changedInGoal,
  };

  const input = await buildTrainingInput(admin, plan.profile_id, plan.goal_id, null, toDate);
  input.planUpdate = {
    reason,
    fromDate,
    toDate,
    ...(nextBlock ? { nextBlock: true } : {}),
    ...(partial ? { rollingWindow: true } : {}),
    previousTitle: newest?.title ?? plan.title,
    previousSummary: newest?.summary ?? plan.summary,
    changed,
    remainingWorkouts: (remaining ?? []).map((workout) => ({
      date: String(workout.scheduled_at).slice(0, 10),
      title: workout.title as string,
      durationMinutes: Number(workout.duration_minutes ?? 0),
      intensity: workout.intensity as string,
    })),
    ...(partial
      ? {
          followingWorkouts: (following ?? []).map((workout) => ({
            date: String(workout.scheduled_at).slice(0, 10),
            title: workout.title as string,
            durationMinutes: Number(workout.duration_minutes ?? 0),
            intensity: workout.intensity as string,
          })),
        }
      : {}),
  };

  return {
    ok: true,
    prepared: {
      plan: {
        id: plan.id as string,
        profile_id: plan.profile_id as string,
        trainer_id: (plan.trainer_id as string | null) ?? null,
        goal_id: plan.goal_id as string,
      },
      fromDate,
      input,
      prompt: planUpdatePrompt(),
    },
  };
}

/**
 * De kern van "schema bijwerken": het resterende deel van een lopend schema
 * wordt herzien, met de plan-update-prompt en het bereik vandaag t/m de
 * einddatum van het plan.
 *
 * Wordt aangeroepen door het bijwerkformulier (met nieuwe uitgangspunten) en
 * door requestReplan() in replan.ts, dat na een wijziging in de beschikbaarheid
 * of een zelf ingeplande rit hetzelfde doet zonder het doel aan te raken.
 *
 * De generatie loopt in de achtergrond; het lid haalt hem op via
 * /api/training/ai-draft/[id]. Kijkt er niemand mee, gebruik dan
 * runPlanUpdateNow().
 */
export async function startPlanUpdate(args: PlanUpdateArgs): Promise<TrainingDraftResult> {
  const prepared = await preparePlanUpdate(args);
  if (!prepared.ok) return { ok: false, error: prepared.error };
  const { plan, fromDate, input, prompt } = prepared.prepared;

  const options = {
    reasoningEffort: "medium" as const,
    timeoutMs: 15_000,
    kind: "plan_update" as const,
    meter: { profileId: plan.profile_id as string, trigger: args.trigger },
  };

  // Eerst de rij, dan pas OpenAI. Andersom was de grendel in preparePlanUpdate
  // lek: het aanmelden van een achtergrondgeneratie duurt tot vijftien seconden
  // en pas dáárna verscheen de generatie in de tabel. Een tweede verzoek in dat
  // gaatje zag niets lopen en startte er nog een — zo ontstonden de twee
  // schema's van 24 augustus 2026, zes seconden na elkaar.
  const { data: aiRow, error: aiError } = await args.admin
    .from("training_ai_generations")
    .insert({
      profile_id: plan.profile_id,
      trainer_id: plan.trainer_id ?? args.actorId,
      goal_id: plan.goal_id,
      parent_plan_id: plan.id,
      adaptation_reason: args.reason,
      adaptation_kind: "plan_update",
      adapt_from_date: fromDate,
      model: getTrainingModel(options),
      status: "queued",
      prompt_text: prompt,
      prompt_summary: JSON.stringify(input, null, 2),
    })
    .select("id")
    .single();
  if (aiError) throw new Error(aiError.message);
  const generationId = aiRow.id as string;

  let background: Awaited<ReturnType<typeof startTrainingPlanDraftBackground>>;
  try {
    background = await startTrainingPlanDraftBackground(input, prompt, options);
  } catch (err) {
    // Zonder response-id valt er niets op te halen. De rij meteen sluiten, want
    // een generatie die op 'queued' blijft staan houdt de grendel een kwartier
    // dicht en komt daarna elke nacht bij de cron langs.
    const error = err instanceof Error ? err.message : "Generatie starten faalde.";
    await args.admin
      .from("training_ai_generations")
      .update({ status: "failed", error })
      .eq("id", generationId);
    return { ok: false, error };
  }

  const initialStatus: TrainingDraftStatus =
    background.status === "queued" ? "queued" : "in_progress";
  await args.admin
    .from("training_ai_generations")
    .update({
      status: initialStatus,
      model: background.model,
      prompt_summary: background.promptSummary,
      openai_response_id: background.responseId,
    })
    .eq("id", generationId);

  revalidatePath("/zwbeter-worden", "layout");
  return {
    ok: true,
    generationId,
    status: initialStatus,
    message: args.nextBlock ? "Je volgende blok wordt gemaakt." : "Bijgewerkt schema wordt gemaakt.",
  };
}

/**
 * Zet een aanpassing als achtergrondgeneratie klaar, zonder op OpenAI te wachten.
 *
 * Bestaat voor de dagelijkse cron. Die deed zijn AI-calls synchroon, en dat kan
 * niet: een Netlify-functie wordt na een seconde of tien afgekapt, terwijl een
 * generatie een minuut duurt. Het gevolg was dat de route elke run in een timeout
 * liep en er nooit een voorstel uit kwam.
 *
 * De aanroeper bouwt de invoer; deze functie doet alleen het uitzetten. Ophalen
 * gebeurt later door finishStaleGenerations in dezelfde cron — daarom draait die
 * cron nu elk uur in plaats van één keer per nacht.
 *
 * Eerst de rij, dan pas OpenAI — om dezelfde reden als in startPlanUpdate: het
 * aanmelden duurt tot vijftien seconden, en in dat gaatje zou een tweede run niets
 * zien lopen en er nog een starten.
 */
export async function startBackgroundAdaptation(args: {
  admin: ReturnType<typeof createAdminClient>;
  input: TrainingAiInput;
  prompt: string;
  profileId: string;
  trainerId: string | null;
  goalId: string | null;
  parentPlanId: string;
  adaptationKind: string;
  adaptationReason: string;
  adaptFromDate: string;
  /**
   * De late herkansing op de readiness van vandaag (late-readiness.ts). Hij mag
   * naast het ochtendvoorstel bestaan; de unieke index uit migratie 0324 houdt
   * er per schema per dag één van elk.
   */
  lateReadiness?: boolean;
  options?: {
    reasoningEffort?: "low" | "medium" | "high";
    minWorkouts?: number;
    timeoutMs?: number;
  };
}): Promise<
  | { ok: true; generationId: string; status: TrainingDraftStatus }
  | { ok: false; error: string; duplicate?: boolean }
> {
  const options = {
    reasoningEffort: args.options?.reasoningEffort ?? ("low" as const),
    minWorkouts: args.options?.minWorkouts ?? 1,
    timeoutMs: args.options?.timeoutMs ?? 15_000,
    kind: trainingKind(args.adaptationKind),
    // Alleen de cron zet dit uit: het lid vroeg er niet om.
    meter: { profileId: args.profileId, trigger: "automatic" as const },
  };

  const { data: aiRow, error: aiError } = await args.admin
    .from("training_ai_generations")
    .insert({
      profile_id: args.profileId,
      trainer_id: args.trainerId,
      goal_id: args.goalId,
      parent_plan_id: args.parentPlanId,
      adaptation_reason: args.adaptationReason,
      adaptation_kind: args.adaptationKind,
      adapt_from_date: args.adaptFromDate,
      // Alleen meesturen als hij aan staat: zonder migratie 0324 kent de tabel
      // de kolom niet, en dan moet het gewone voorstel gewoon blijven werken.
      ...(args.lateReadiness ? { late_readiness: true } : {}),
      model: getTrainingModel(options),
      status: "queued",
      prompt_text: args.prompt,
      prompt_summary: JSON.stringify(args.input, null, 2),
    })
    .select("id")
    .single();
  // 23505: een gelijktijdige run heeft dit voorstel net uitgezet (migratie 0153).
  // Dat is geen fout, en er gaat dus ook geen tweede OpenAI-call uit.
  if (aiError) {
    return { ok: false, error: aiError.message, duplicate: aiError.code === "23505" };
  }
  const generationId = aiRow.id as string;

  let background: Awaited<ReturnType<typeof startTrainingPlanDraftBackground>>;
  try {
    background = await startTrainingPlanDraftBackground(args.input, args.prompt, options);
  } catch (err) {
    // Zonder response-id valt er niets op te halen. Meteen sluiten, anders blijft
    // de rij op 'queued' staan en komt hij elke run bij de cron terug.
    const error = err instanceof Error ? err.message : "Generatie starten faalde.";
    await args.admin
      .from("training_ai_generations")
      .update({ status: "failed", error })
      .eq("id", generationId);
    return { ok: false, error };
  }

  const status: TrainingDraftStatus =
    background.status === "queued" ? "queued" : "in_progress";
  await args.admin
    .from("training_ai_generations")
    .update({
      status,
      model: background.model,
      prompt_summary: background.promptSummary,
      openai_response_id: background.responseId,
    })
    .eq("id", generationId);

  return { ok: true, generationId, status };
}

/**
 * Dezelfde herziening, maar synchroon en meteen doorgevoerd. Voor de dagelijkse cron.
 *
 * NIET MEER VOOR DE CRON. De redenering hieronder klopte toen er 's nachts
 * niemand meekeek om een achtergrondgeneratie op te halen, maar de cron doet dat
 * inmiddels zelf (finishStaleGenerations) en draait elk uur. En synchroon kón
 * hier sowieso niet: een generatie duurt een minuut, een Netlify-functie stopt na
 * een seconde of tien. De cron gebruikt nu startPlanUpdate.
 *
 * Blijft staan voor aanroepers die wél op het resultaat kunnen wachten.
 *
 * Oorspronkelijke motivatie: een achtergrondgeneratie moet door iemand worden
 * opgehaald voordat er een schema uit komt; dat deed de browser van het lid.
 */
export async function runPlanUpdateNow(
  args: PlanUpdateArgs,
): Promise<{ ok: true; planId: string } | { ok: false; error: string }> {
  // Vóór het opbouwen van de invoer, niet na de AI-call: dit tijdstip bepaalt
  // welke verzoeken als ingelost gelden, en de call zelf duurt een minuut.
  const startedAt = new Date().toISOString();

  const prepared = await preparePlanUpdate(args);
  if (!prepared.ok) return { ok: false, error: prepared.error };
  const { plan, fromDate, input, prompt } = prepared.prepared;

  const ai = await generateTrainingPlanDraft(input, prompt, {
    model: process.env.OPENAI_TRAINING_MODEL?.trim() || "gpt-5.5",
    reasoningEffort: "medium",
    timeoutMs: 120_000,
    kind: "plan_update",
    meter: { profileId: plan.profile_id as string, trigger: args.trigger },
  });
  const broken = brokenPlanUpdateReason(ai.plan.workouts ?? [], ai.promptSummary);

  const { data: aiRow, error: aiError } = await args.admin
    .from("training_ai_generations")
    .insert({
      profile_id: plan.profile_id,
      trainer_id: plan.trainer_id ?? args.actorId,
      goal_id: plan.goal_id,
      parent_plan_id: plan.id,
      adaptation_reason: args.reason,
      adaptation_kind: "plan_update",
      adapt_from_date: fromDate,
      model: ai.model,
      status: broken ? "failed" : "completed",
      ...(broken ? { error: broken } : {}),
      prompt_text: prompt,
      prompt_summary: ai.promptSummary,
      response_json: ai.plan,
      created_at: startedAt,
      completed_at: new Date().toISOString(),
    })
    .select(AI_GENERATION_COLUMNS)
    .single();
  if (aiError) throw new Error(aiError.message);
  if (broken) return { ok: false, error: broken };

  const newPlanId = await createPlanFromAiGeneration(
    args.admin,
    aiRow as unknown as AiGenerationRow,
    ai.plan,
  );
  // Kan niet bij een herziening, alleen bij een dagvoorstel; toch netjes melden.
  if (!newPlanId) return { ok: false, error: NO_CHANGE_MESSAGE };
  revalidatePath("/zwbeter-worden", "layout");
  return { ok: true, planId: newPlanId };
}

/** Formulier-route van "Schema bijwerken": rechten checken en dan bijwerken. */
export async function startPlanUpdateDraft(formData: FormData): Promise<TrainingDraftResult> {
  try {
    const { user, access } = await currentUser();
    const admin = createAdminClient();
    const planId = mustString(formData.get("plan_id"), "Schema");

    const { data: plan } = await admin
      .from("training_plans")
      .select("profile_id")
      .eq("id", planId)
      .maybeSingle();
    if (!plan) return { ok: false, error: "Schema niet gevonden." };

    const authorized =
      plan.profile_id === user.id ||
      access.has("training.manage_assignments") ||
      (await canCoach(admin, user.id, plan.profile_id));
    if (!authorized) return { ok: false, error: "Geen trainer-toegang voor dit lid." };

    return await startPlanUpdate({
      admin,
      planId,
      actorId: user.id,
      reason: optionalString(formData.get("reason")) ?? "Schema bijgewerkt.",
      trigger: "member",
      authorized: true,
      goalUpdates: goalUpdatesFromForm(formData),
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Schema bijwerken faalde.",
    };
  }
}

/**
 * Is het aangepaste schema al doorgezet naar intervals.icu, en waar staat het?
 * Gebruikt door de dag-aanpassing, zodat het lid meteen kan doorklikken in
 * plaats van eerst het schema te moeten opzoeken.
 */
async function planPublishState(
  admin: ReturnType<typeof createAdminClient>,
  planId: string,
  profileId: string,
): Promise<{ published: boolean; intervalsUrl: string | null }> {
  const [{ data: plan }, { data: firstWorkout }, { data: conn }] = await Promise.all([
    admin.from("training_plans").select("status").eq("id", planId).maybeSingle(),
    admin
      .from("training_workouts")
      .select("scheduled_at")
      .eq("plan_id", planId)
      .order("scheduled_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    admin
      .from("intervals_connections")
      .select("athlete_id")
      .eq("profile_id", profileId)
      .maybeSingle(),
  ]);
  const published = plan?.status === "published";
  return {
    published,
    intervalsUrl:
      published && firstWorkout?.scheduled_at
        ? intervalsWeekUrl(
            conn?.athlete_id ?? null,
            String(firstWorkout.scheduled_at).slice(0, 10),
          )
        : null,
  };
}

export async function pollAiDraft(generationId: string): Promise<TrainingDraftResult> {
  try {
    const { user, access } = await currentUser();
    const admin = createAdminClient();
    const { data: generation, error } = await admin
      .from("training_ai_generations")
      .select(AI_GENERATION_COLUMNS)
      .eq("id", generationId)
      .single();
    if (error || !generation) throw new Error(error?.message ?? "AI-generatie niet gevonden.");

    const row = generation as AiGenerationRow;
    if (!(await canAccessGeneration(admin, user.id, access, row))) {
      throw new Error("Geen toegang tot deze AI-generatie.");
    }
    return await finishAiGeneration(admin, row);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "AI-concept status ophalen faalde." };
  }
}

/**
 * Een generatie afmaken: ophalen bij OpenAI en er een schema van maken zodra hij
 * klaar is. Zonder sessie, want de dagelijkse cron heeft er geen.
 *
 * Dit was tot 2026-08-20 de binnenkant van pollAiDraft, en daar zat het probleem:
 * een achtergrondgeneratie wordt pas een schema zodra iemand hem ophaalt, en dat
 * deed alleen de browser van het lid. Sloot dat tabblad, dan bleef de generatie
 * staan — een kwart van alle generaties is zo blijven hangen, betaald en zonder
 * resultaat. De cron gebruikt deze functie om die alsnog af te maken.
 */
export async function finishAiGeneration(
  admin: ReturnType<typeof createAdminClient>,
  generation: AiGenerationRow | string,
): Promise<TrainingDraftResult> {
  try {
    let row: AiGenerationRow;
    if (typeof generation === "string") {
      const { data, error } = await admin
        .from("training_ai_generations")
        .select(AI_GENERATION_COLUMNS)
        .eq("id", generation)
        .single();
      if (error || !data) throw new Error(error?.message ?? "AI-generatie niet gevonden.");
      row = data as AiGenerationRow;
    } else {
      row = generation;
    }

    const { data: existingPlan } = await admin
      .from("training_plans")
      .select("id")
      .eq("ai_generation_id", row.id)
      .maybeSingle();
    if (existingPlan) {
      if (row.status !== "completed") {
        await admin.from("training_ai_generations").update({ status: "completed" }).eq("id", row.id);
      }
      const planId = existingPlan.id as string;
      return {
        ok: true,
        generationId: row.id,
        status: "completed",
        planId,
        ...(await planPublishState(admin, planId, row.profile_id)),
      };
    }

    if (row.status === "failed" || row.status === "cancelled") {
      return { ok: true, generationId: row.id, status: row.status, error: row.error ?? "AI-generatie is gestopt." };
    }
    // Afgerond zonder schema: een dagvoorstel dat niets veranderde. Niet opnieuw
    // ophalen, anders maakt elke poll het lege plan opnieuw aan en weer weg.
    if (row.status === "completed") {
      return { ok: true, generationId: row.id, status: "completed", message: NO_CHANGE_MESSAGE };
    }
    if (!row.openai_response_id) throw new Error("OpenAI response-id ontbreekt voor deze AI-generatie.");

    const result = await retrieveTrainingPlanDraftBackground(row.openai_response_id);
    if (result.status === "queued" || result.status === "in_progress") {
      if (row.status !== result.status) {
        await admin.from("training_ai_generations").update({ status: result.status }).eq("id", row.id);
      }
      return { ok: true, generationId: row.id, status: result.status };
    }

    if (result.status === "failed" || result.status === "cancelled" || result.status === "incomplete") {
      const status = result.status === "incomplete" ? "failed" : result.status;
      await admin
        .from("training_ai_generations")
        .update({ status, error: result.error, response_json: result.responseJson })
        .eq("id", row.id);
      return { ok: true, generationId: row.id, status, error: result.error };
    }

    if (result.status !== "completed") {
      return { ok: true, generationId: row.id, status: "in_progress" };
    }

    // Een kapotte herziening niet publiceren: die zou het hele bereik leegmaken.
    // Als mislukt markeren, anders haalt de cron hem elk uur opnieuw op.
    const broken =
      row.adaptation_kind === "plan_update"
        ? brokenPlanUpdateReason(result.plan.workouts ?? [], row.prompt_summary)
        : null;
    if (broken) {
      await admin
        .from("training_ai_generations")
        .update({
          status: "failed",
          error: broken,
          response_json: result.plan,
          completed_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      return { ok: true, generationId: row.id, status: "failed", error: broken };
    }

    const planId = await createPlanFromAiGeneration(admin, row, result.plan);
    await admin
      .from("training_ai_generations")
      .update({
        status: "completed",
        response_json: result.plan,
        completed_at: new Date().toISOString(),
      })
      .eq("id", row.id);

    if (!planId) {
      return { ok: true, generationId: row.id, status: "completed", message: NO_CHANGE_MESSAGE };
    }

    return {
      ok: true,
      generationId: row.id,
      status: "completed",
      planId,
      ...(await planPublishState(admin, planId, row.profile_id)),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "AI-concept status ophalen faalde." };
  }
}
