import { loadSymptomLoadForAi } from "@/lib/training/symptoms";
import { createAdminClient } from "@/lib/supabase/admin";
import { adaptiveDailyPrompt } from "@/lib/training/workouts";
import { buildTodayRides, buildYesterdayContext } from "@/lib/training/adapt-context";
import {
  availabilityNeedsReplan,
  clearReplanPending,
  loadPendingReplan,
  planIsIgnored,
  requestReplan,
} from "@/lib/training/replan";
import { availabilityForAi, loadFixedWorkouts, mondayKey } from "@/lib/training/availability";
import { loadFtpTests, profileForAi } from "@/lib/training/ftp-test";
import type { TrainingAiInput } from "@/lib/training/ai";
import {
  buildIntervalsLoad,
  buildRecentLoad,
  finishAiGeneration,
  planUpdateRunning,
  startBackgroundAdaptation,
  startPlanUpdate,
  STALE_GENERATION_MINUTES,
} from "@/lib/training/draft";
import { preferencesForAi } from "@/lib/training/preferences";
import { currentWeeklyLoad } from "@/lib/training/load-basis";
import { loadProtocolsForAi } from "@/lib/protocols/ai-data";
import { amsterdamDayKey } from "@/lib/training/zwbeterworden";
import { amsterdamWallTimeToIso } from "@/lib/birthdays";
import { checkCronSecret } from "@/lib/cron/auth";
import { amsterdamHour } from "@/lib/greeting";
import { onePlanPerProfile } from "@/lib/training/active-plan";
import { clearTrainingsBesideRaces } from "@/lib/training/publish";
import { prioritizeCandidates, URGENT_RACE_HOURS } from "@/lib/training/adaptation-order";
import { shiftDays } from "@/lib/training/season";
import { refreshEventWorkouts } from "@/lib/training/events";
import { refreshZwiftWorkouts } from "@/lib/events/zwift-route";
import { reconcileZrlReservations } from "@/lib/training/zrl-reservation";
import { getClub } from "@/lib/club";
import {
  loadRecentStrength,
  promptHadStrengthOn,
  STRENGTH_TODAY_REASON,
  type StrengthDay,
} from "@/lib/training/strength-plan";
import { shiftDayKey } from "@/lib/training/mobility";
import { profileIdsBlockedFrom } from "@/lib/auth/permissions";
import { isKeyWorkout } from "@/lib/training/engine/daily";
import type { WellnessSummary } from "@/lib/training/wellness";
import {
  LATE_CHECK_LAST_HOUR,
  LATE_READINESS_REASON,
  lateColumnMissing,
  lowCurrentDeviceReadiness,
  promptHadCurrentReadiness,
} from "@/lib/training/late-readiness";

/**
 * Hoe lang een voorstel blijft staan. Daarna is het achterhaald: het ging over
 * de trainingen van die dag, en die zijn inmiddels geweest.
 */
const PROPOSAL_TTL_DAYS = 3;

/**
 * Hoeveel volledige herzieningen deze run mag draaien. Een herziening is een
 * hele generatie over het resterende schema en duurt dus veel langer dan een
 * dagvoorstel; zonder plafond loopt de run bij een drukke dag tegen de
 * functietimeout. Wie er vandaag buiten valt, is de volgende ochtend aan de beurt —
 * de wijziging blijft immers nieuwer dan de laatste herziening.
 */
const MAX_PLAN_UPDATES_PER_RUN = 5;

/**
 * Hoeveel generaties we per run mogen uitzetten.
 *
 * Uitzetten is goedkoop vergeleken met wachten, maar het aanmelden bij OpenAI mag
 * tot vijftien seconden duren. Een paar per run past ruim binnen de
 * Netlify-invocatie; twintig niet. De cron draait elk uur, dus de rij komt er
 * vanzelf doorheen — en de dagcheck per schema zorgt dat niemand twee keer aan de
 * beurt komt.
 */
const MAX_GENERATIONS_STARTED_PER_RUN = Math.max(
  1,
  Math.min(10, Number.parseInt(process.env.TRAINING_ADAPTATION_MAX_STARTS ?? "", 10) || 3),
);

/**
 * En hoe oud hij hoogstens mag zijn om nog afgemaakt te worden.
 *
 * Dit is geen zuinigheid maar veiligheid. Een herziening beslaat de periode vanaf
 * de dag dat hij is aangevraagd; maak je er twee weken later alsnog een schema
 * van, dan is dat schema het nieuwste en overschrijft het de trainingen die het
 * lid inmiddels heeft — met een voorstel dat op verouderde gegevens rust. Wat de
 * nacht erna wordt opgepakt is nog actueel; wat ouder is, is dat niet.
 */
const STALE_GENERATION_MAX_HOURS = 18;

/** Plafond per run, zodat één nacht niet twintig OpenAI-calls achter elkaar doet. */
const MAX_STALE_GENERATIONS_PER_RUN = 10;

/**
 * Noodrem: zoveel dagvoorstellen mag deze cron per Amsterdamse dag hoogstens uitzetten,
 * over alle leden samen. Herzieningen vallen erbuiten; die hebben een eigen
 * plafond per run en verdwijnen zodra het verzoek is ingelost.
 *
 * De dagcheck hoort het al op één per schema te houden. Maar van 11 tot en met 13
 * september 2026 werkte die niet en zette elke kwartierrun opnieuw een voorstel
 * uit voor dezelfde schema's: zo'n 50 gpt-5.5-calls per dag voor drie leden. Een
 * plafond op het totaal maakt zo'n fout voortaan een kleine rekening in plaats van
 * een grote.
 */
const MAX_GENERATIONS_STARTED_PER_DAY = Math.max(
  1,
  Number.parseInt(process.env.TRAINING_ADAPTATION_MAX_PER_DAY ?? "", 10) || 25,
);

/**
 * Wall-clock budget voor de hele run.
 *
 * Netlify kapt een functie rond de tien seconden af, en dan is de respons weg —
 * inclusief het overzicht van wat er wél is gelukt. Beide lussen kijken hierop,
 * zodat de route altijd netjes terugkomt en vertelt waar hij is gebleven. De rest
 * volgt het uur erna; alles hier is idempotent.
 */
const RUN_BUDGET_MS = 8000;

/**
 * Welk deel daarvan het ophalen hoogstens mag kosten.
 *
 * Ophalen gaat vóór uitzetten, en één afronding (poll bij OpenAI plus het
 * opbouwen van een schema) kan al seconden duren. Zonder deze reservering vreet
 * een rij wachtende generaties het hele budget op en wordt er run na run niets
 * nieuws gestart — dan loopt de achterstand op in plaats van weg. Nu houdt elke
 * run ruimte over om ook te beginnen.
 */
const FINISH_BUDGET_SHARE = 0.6;

type PlanRow = {
  id: string;
  profile_id: string;
  trainer_id: string | null;
  goal_id: string | null;
  title: string;
  end_date: string;
  root_plan_id: string | null;
  created_at: string;
  status: string;
  updated_at: string | null;
};

function since(days: number) {
  return new Date(Date.now() - days * 86400_000).toISOString();
}

/**
 * Lopende schema's om een voorstel voor te maken. Alleen basisplannen: een
 * eerdere aanpassing is zelf geen schema, en zou een voorstel op een voorstel
 * opleveren. En één per lid; zie onePlanPerProfile. Wie een herziening heeft
 * klaarliggen of binnenkort racet gaat voor (adaptation-order.ts).
 */
async function latestPlanCandidates(admin: ReturnType<typeof createAdminClient>) {
  const { data, error } = await admin
    .from("training_plans")
    .select(
      "id, profile_id, trainer_id, goal_id, title, end_date, root_plan_id, created_at, status, updated_at",
    )
    .is("parent_plan_id", null)
    .in("status", ["approved", "published"])
    .gte("end_date", amsterdamDayKey())
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  // Leden wier groepen ZWBeter dicht hebben (0336) krijgen geen voorstel; hun
  // schema blijft staan voor als het weer opengaat.
  const plans = (data ?? []) as PlanRow[];
  const blocked = await profileIdsBlockedFrom(
    admin,
    "training",
    plans.map((plan) => plan.profile_id),
  );
  const open = onePlanPerProfile(plans.filter((plan) => !blocked.has(plan.profile_id)));
  const urgent = await urgentProfiles(
    admin,
    open.map((plan) => plan.profile_id),
  ).catch(() => ({ pendingReplan: new Set<string>(), raceSoon: new Set<string>() }));
  return prioritizeCandidates(open, urgent.pendingReplan, urgent.raceSoon).slice(0, 25);
}

/** Wie een herziening heeft klaarliggen, en wie binnenkort racet. */
async function urgentProfiles(
  admin: ReturnType<typeof createAdminClient>,
  profileIds: string[],
): Promise<{ pendingReplan: Set<string>; raceSoon: Set<string> }> {
  if (profileIds.length === 0) return { pendingReplan: new Set(), raceSoon: new Set() };
  const now = Date.now();
  const [{ data: requests }, { data: races }] = await Promise.all([
    admin.from("training_replan_requests").select("profile_id").in("profile_id", profileIds),
    admin
      .from("training_workouts")
      .select("profile_id")
      .in("profile_id", profileIds)
      .eq("origin", "event")
      .eq("intensity", "race")
      .eq("status", "planned")
      .is("superseded_at", null)
      .gte("scheduled_at", new Date(now).toISOString())
      .lte("scheduled_at", new Date(now + URGENT_RACE_HOURS * 3600_000).toISOString()),
  ]);
  return {
    pendingReplan: new Set((requests ?? []).map((row) => String(row.profile_id))),
    raceSoon: new Set((races ?? []).map((row) => String(row.profile_id))),
  };
}

/**
 * Wat dit schema vandaag al heeft gehad: een dagvoorstel (of een run die dat
 * verving) en een herziening. De twee tellen apart. De herziening draait 's
 * nachts op de wijzigingen van gisteren; het dagvoorstel daarna, op de meting
 * van vandaag. Tot november 2026 verving de herziening het dagvoorstel, en
 * kreeg een lid op zo'n dag geen bijstelling op zijn nacht.
 *
 * Op de generatie kijken en niet alleen op training_adaptation_runs: die tabel
 * kent geen status 'queued', dus de rij die bij het uitzetten de dagcheck moest
 * bezetten werd stilletjes geweigerd. Elke kwartierrun zag dan niets en startte
 * een nieuwe generatie. De generatierij wordt vóór de OpenAI-call geschreven en
 * is er dus altijd.
 *
 * Dit is een snelle voorselectie, geen grendel: tussen deze check en de insert
 * zitten seconden. Twee overlappende runs houdt de unieke index uit migratie 0153
 * uit elkaar (sinds 0324 met de late herkansing als eigen sleutel);
 * startBackgroundAdaptation meldt dat als `duplicate`.
 */
async function handledToday(
  admin: ReturnType<typeof createAdminClient>,
  plan: PlanRow,
  dayStart: string,
): Promise<{ daily: boolean; planUpdate: boolean }> {
  const [{ data: runs }, { data: generations }] = await Promise.all([
    admin
      .from("training_adaptation_runs")
      .select("id, input_json")
      .eq("profile_id", plan.profile_id)
      .eq("source_plan_id", plan.id)
      .gte("created_at", dayStart),
    admin
      .from("training_ai_generations")
      .select("adaptation_kind")
      .eq("parent_plan_id", plan.id)
      .in("adaptation_kind", ["daily", "plan_update"])
      .gte("created_at", dayStart),
  ]);
  // Een run van de herziening draagt de trigger in input_json; de rest hoort bij
  // het dagvoorstel.
  const runKinds = (runs ?? []).map((run) =>
    (run.input_json as { trigger?: unknown } | null)?.trigger ? "plan_update" : "daily",
  );
  const kinds = new Set([
    ...runKinds,
    ...(generations ?? []).map((row) => String(row.adaptation_kind)),
  ]);
  return { daily: kinds.has("daily"), planUpdate: kinds.has("plan_update") };
}

/**
 * Het dagvoorstel wacht op de meting van vannacht. Het horloge zet die pas na
 * het wakker worden in Garmin Connect (of Polar, Oura) en dat stroomt door naar
 * intervals.icu; ZWB kan dat niet afdwingen, wel elk uur vers ophalen. Tot
 * november 2026 draaide het voorstel tussen middernacht en zes uur, en had van
 * 41 voorstellen met wellness er 2 de meting van die dag.
 *
 * Vanaf READINESS_FIRST_HOUR kijkt elke run of de nacht binnen is; zo ja, dan
 * gaat het voorstel meteen uit, zodat een vroege rijder niet hoeft te wachten.
 * Om READINESS_DEADLINE_HOUR gaat het in elk geval, met wat er dan is. Leden
 * zonder wellness wachten nergens op.
 */
const READINESS_FIRST_HOUR = 5;
const READINESS_DEADLINE_HOUR = 9;

/** Is de meting van vannacht er, of valt er niets op te wachten? */
async function readinessSettled(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
  today: string,
  hour: number,
): Promise<boolean> {
  if (hour >= READINESS_DEADLINE_HOUR) return true;
  const { wellnessForAi } = await import("@/lib/training/wellness");
  // Vóór het eerste uur is de nacht er nog niet; de kopie mag dan blijven.
  const wellness = await wellnessForAi(admin, profileId, {
    fresh: hour >= READINESS_FIRST_HOUR,
  }).catch(() => null);
  // Geen wellness of geen readiness-bron: dan valt er niets af te wachten.
  if (!wellness?.readinessDate) return true;
  return wellness.readinessDate >= today;
}

/**
 * Leden die vandaag een sleutelsessie hebben staan, in één query voor alle
 * kandidaten. De late herkansing gaat alleen over hen; zo kost hij de andere
 * leden geen enkele query per uur.
 */
async function profilesWithKeyWorkoutToday(
  admin: ReturnType<typeof createAdminClient>,
  profileIds: string[],
  today: string,
): Promise<Set<string>> {
  if (profileIds.length === 0) return new Set();
  const { data } = await admin
    .from("training_workouts")
    .select("profile_id, intensity")
    .in("profile_id", profileIds)
    .is("superseded_at", null)
    .eq("status", "planned")
    .not("origin", "in", "(member,event)")
    .is("test_type", null)
    .gte("scheduled_at", `${today}T00:00:00`)
    .lte("scheduled_at", `${today}T23:59:59`);
  return new Set(
    (data ?? [])
      .filter((row) => isKeyWorkout({ intensity: String(row.intensity ?? "") }))
      .map((row) => String(row.profile_id)),
  );
}

/**
 * Late herkansing op de readiness van vandaag; waarom, zie late-readiness.ts.
 *
 * Eén keer per dag, alleen als het ertoe doet: de meting van het apparaat is
 * van vandaag en laag (`lowCurrentDeviceReadiness`), het lid heeft nog niet
 * gereden, er staat vandaag een sleutelsessie (de beller filtert daarop), en
 * geen generatie van vandaag had deze meting al. Geeft de verse samenvatting
 * terug als de herkansing moet lopen, anders null.
 */
async function lateReadinessDue(
  admin: ReturnType<typeof createAdminClient>,
  plan: PlanRow,
  dayStart: string,
): Promise<WellnessSummary | null> {
  const { getWellnessSummary, wellnessForAi } = await import("@/lib/training/wellness");
  // Eerst de kopie: een Garmin-lid valt hier al af, en alleen wie nog op de
  // meting van vandaag wacht, kost een call naar intervals.icu.
  const stored = await getWellnessSummary(admin, plan.profile_id).catch(() => null);
  if (stored?.readinessSource !== "device") return null;
  const wellness = stored.readinessCurrent
    ? stored
    : await wellnessForAi(admin, plan.profile_id, { fresh: true }).catch(() => null);
  if (!wellness || !lowCurrentDeviceReadiness(wellness)) return null;

  const { data: generations } = await admin
    .from("training_ai_generations")
    .select("adaptation_reason, prompt_summary")
    .eq("parent_plan_id", plan.id)
    .eq("adaptation_kind", "daily")
    .gte("created_at", dayStart);
  for (const row of generations ?? []) {
    // De krachtcontrole gebruikt dezelfde extra plek (strength-plan.ts).
    if (row.adaptation_reason === LATE_READINESS_REASON || row.adaptation_reason === STRENGTH_TODAY_REASON) {
      return null;
    }
    if (promptHadCurrentReadiness(row.prompt_summary)) return null;
  }

  const rides = await buildTodayRides(admin, plan.profile_id).catch(() => null);
  if (rides == null || rides.length > 0) return null;
  return wellness;
}

/**
 * Zet de late herkansing uit als hij nodig is. Null als er niets te doen was;
 * `attempted` telt mee voor het plafond per run, net als een gewoon voorstel.
 */
async function runLateReadinessCheck(
  admin: ReturnType<typeof createAdminClient>,
  plan: PlanRow,
  today: string,
  dayStart: string,
  shortName: string,
): Promise<{ status: string; attempted: boolean; error?: string } | null> {
  try {
    const wellness = await lateReadinessDue(admin, plan, dayStart);
    if (!wellness) return null;

    const built = await buildDailyInput(admin, plan, shortName, {
      requireActivity: false,
      wellness,
    });
    if (!built.ok) return null;

    const started = await startBackgroundAdaptation({
      admin,
      input: built.input,
      prompt: adaptiveDailyPrompt(),
      profileId: plan.profile_id,
      trainerId: plan.trainer_id,
      goalId: plan.goal_id,
      parentPlanId: plan.id,
      adaptationKind: "daily",
      adaptationReason: LATE_READINESS_REASON,
      adaptFromDate: today,
      lateReadiness: true,
      options: { reasoningEffort: "low", minWorkouts: 0 },
    });
    if (started.ok) return { status: "late_readiness_queued", attempted: true };
    if (started.duplicate) return { status: "already_started", attempted: false };
    if (lateColumnMissing(started.error)) {
      return { status: "late_readiness_unavailable", attempted: false };
    }
    await admin.from("training_adaptation_runs").insert({
      profile_id: plan.profile_id,
      trainer_id: plan.trainer_id,
      source_plan_id: plan.id,
      status: "failed",
      input_json: { reason: LATE_READINESS_REASON },
      error: started.error,
    });
    return { status: "failed", attempted: true, error: started.error };
  } catch (err) {
    return {
      status: "failed",
      attempted: false,
      error: err instanceof Error ? err.message : "Late herkansing faalde.",
    };
  }
}

/**
 * Krachttraining die vandaag binnenkomt terwijl er nog een sleutelsessie
 * openstaat: één extra dagaanpassing (besluit van de eigenaar, 2026-12-03; zie
 * strength-plan.ts). Alleen als het lid nog niet gereden heeft, er vandaag nog
 * geen extra voorstel liep, en geen voorstel van vandaag deze krachttraining al
 * kende. Geeft de krachtdagen terug als de aanpassing moet lopen, anders null.
 */
async function strengthCheckDue(
  admin: ReturnType<typeof createAdminClient>,
  plan: PlanRow,
  today: string,
  dayStart: string,
): Promise<StrengthDay[] | null> {
  const { data: generations } = await admin
    .from("training_ai_generations")
    .select("adaptation_reason, prompt_summary")
    .eq("parent_plan_id", plan.id)
    .eq("adaptation_kind", "daily")
    .gte("created_at", dayStart);
  const rows = generations ?? [];
  if (rows.some((row) => row.adaptation_reason === LATE_READINESS_REASON || row.adaptation_reason === STRENGTH_TODAY_REASON)) {
    return null;
  }

  // Zonder verse sync ziet een Strava-lid zijn krachtsessie van vandaag niet.
  const recentStrength = await loadRecentStrength(admin, plan.profile_id, today, { refresh: true });
  if (!recentStrength.some((day) => day.date === today)) return null;
  if (rows.some((row) => promptHadStrengthOn(row.prompt_summary, today))) return null;

  const rides = await buildTodayRides(admin, plan.profile_id).catch(() => null);
  if (rides == null || rides.length > 0) return null;
  return recentStrength;
}

/** Zet de krachtcontrole uit als hij nodig is; zelfde vorm als de late herkansing. */
async function runStrengthCheck(
  admin: ReturnType<typeof createAdminClient>,
  plan: PlanRow,
  today: string,
  dayStart: string,
  shortName: string,
): Promise<{ status: string; attempted: boolean; error?: string } | null> {
  try {
    const recentStrength = await strengthCheckDue(admin, plan, today, dayStart);
    if (!recentStrength) return null;

    const built = await buildDailyInput(admin, plan, shortName, { requireActivity: false, recentStrength });
    if (!built.ok) return null;

    const started = await startBackgroundAdaptation({
      admin,
      input: built.input,
      prompt: adaptiveDailyPrompt(),
      profileId: plan.profile_id,
      trainerId: plan.trainer_id,
      goalId: plan.goal_id,
      parentPlanId: plan.id,
      adaptationKind: "daily",
      adaptationReason: STRENGTH_TODAY_REASON,
      adaptFromDate: today,
      // De plek van het tweede voorstel van de dag (0324).
      lateReadiness: true,
      options: { reasoningEffort: "low", minWorkouts: 0 },
    });
    if (started.ok) return { status: "strength_queued", attempted: true };
    if (started.duplicate) return { status: "already_started", attempted: false };
    if (lateColumnMissing(started.error)) return { status: "strength_unavailable", attempted: false };
    await admin.from("training_adaptation_runs").insert({
      profile_id: plan.profile_id,
      trainer_id: plan.trainer_id,
      source_plan_id: plan.id,
      status: "failed",
      input_json: { reason: STRENGTH_TODAY_REASON },
      error: started.error,
    });
    return { status: "failed", attempted: true, error: started.error };
  } catch (err) {
    return {
      status: "failed",
      attempted: false,
      error: err instanceof Error ? err.message : "Krachtcontrole faalde.",
    };
  }
}

type DailyInput =
  | { ok: true; input: TrainingAiInput }
  | { ok: false; reason: string };

/**
 * De invoer van een dagvoorstel. Gedeeld door het ochtendvoorstel en de late
 * herkansing; die laatste vraagt geen rit van gisteren, want daar is de meting
 * de aanleiding.
 */
async function buildDailyInput(
  admin: ReturnType<typeof createAdminClient>,
  plan: PlanRow,
  shortName: string,
  options: {
    requireActivity: boolean;
    wellness?: WellnessSummary | null;
    /** Al opgehaalde krachtdagen (de krachtcontrole); anders hier geladen. */
    recentStrength?: StrengthDay[];
  },
): Promise<DailyInput> {
  const [{ data: recentActivities }, { data: goal }, { data: profile }] = await Promise.all([
    options.requireActivity
      ? admin
          .from("strava_activities")
          .select("distance_m, total_elevation_gain_m, moving_time_seconds")
          .eq("profile_id", plan.profile_id)
          .gte("start_date", since(1))
      : Promise.resolve({ data: null }),
    plan.goal_id
      ? admin.from("training_goals").select("*").eq("id", plan.goal_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("profiles")
      .select("display_name, ftp_watts, weight_kg, zrl_category, sex")
      .eq("id", plan.profile_id)
      .single(),
  ]);

  // De activiteiten van gisteren zijn alleen de trigger; de AI krijgt de
  // trainingsbelasting over 28 dagen, net als de andere flows.
  const today = amsterdamDayKey();
  const recentStrength =
    options.recentStrength ?? (await loadRecentStrength(admin, plan.profile_id, today).catch(() => []));

  // Ook krachttraining van gisteren of vandaag is een aanleiding: zonder rit
  // bleef de sleutelsessie na een sportschooldag anders gewoon staan.
  const strengthSinceYesterday = recentStrength.some((day) => day.date >= shiftDayKey(today, -1));
  if (
    options.requireActivity &&
    (!recentActivities || recentActivities.length === 0) &&
    !strengthSinceYesterday
  ) {
    return { ok: false, reason: "Geen nieuwe activiteit of geen doel/profiel." };
  }
  if (!goal || !profile) return { ok: false, reason: "Geen nieuwe activiteit of geen doel/profiel." };

  const planEnd = String(plan.end_date).slice(0, 10);
  const { wellnessForAi, wellnessInputForAi } = await import("@/lib/training/wellness");
  const [wellness, yesterday, todayRides, recent, intervalsLoad, availability, fixedWorkouts, ftpTests] =
    await Promise.all([
      // Altijd vers. Om negen uur gaat het voorstel uit zonder te wachten, en
      // de kopie mocht dan tot zes uur oud zijn: een meting die om half negen
      // binnenkwam, zag het voorstel van negen uur niet.
      options.wellness !== undefined
        ? Promise.resolve(options.wellness)
        : wellnessForAi(admin, plan.profile_id, { fresh: true }).catch(() => null),
      buildYesterdayContext(admin, plan.profile_id).catch(() => null),
      buildTodayRides(admin, plan.profile_id).catch(() => []),
      buildRecentLoad(admin, plan.profile_id),
      buildIntervalsLoad(admin, plan.profile_id),
      availabilityForAi(admin, plan.profile_id, today, planEnd),
      loadFixedWorkouts(admin, plan.profile_id, today, planEnd).catch(() => []),
      loadFtpTests(admin, plan.profile_id, 1).catch(() => []),
    ]);

  // Wat er nog gepland staat vanaf vandaag; zonder dit verzint de AI de
  // resterende week opnieuw in plaats van hem aan te passen. Op profiel en
  // datum, niet op plan_id: eerdere aanpassingen wonen in afgeleide plannen.
  // Zonder de vaste afspraken: die staan al in fixedWorkouts. Stonden ze hier
  // óók, dan gaf de AI de ZRL-race van vandaag terug als "de aangepaste
  // training" en kwam er een kopie naast het clubevent (22 september 2026).
  const { data: planned } = await admin
    .from("training_workouts")
    .select("scheduled_at, title, duration_minutes, intensity")
    .eq("profile_id", plan.profile_id)
    .is("superseded_at", null)
    .eq("status", "planned")
    .not("origin", "in", "(member,event)")
    .is("test_type", null)
    .gte("scheduled_at", `${today}T00:00:00`)
    .lte("scheduled_at", `${planEnd}T23:59:59`)
    .order("scheduled_at", { ascending: true });

  return {
    ok: true,
    input: {
      athleteName: profile.display_name ?? `${shortName}-lid`,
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
      },
      profile: profileForAi(profile, ftpTests[0]?.testedOn ?? null),
      symptoms: await loadSymptomLoadForAi(admin, plan.profile_id),
      recentLoad: recent,
      currentLoad: currentWeeklyLoad({ recentLoad: recent, intervalsLoad }),
      wellness: wellnessInputForAi(wellness),
      intervalsLoad,
      availability,
      ...(recentStrength.length > 0 ? { recentStrength } : {}),
      fixedWorkouts,
      preferences: await preferencesForAi(admin, plan.profile_id),
      protocols: await loadProtocolsForAi(admin, plan.profile_id, today, planEnd),
      todayRides,
      yesterday,
      currentPlan: {
        title: plan.title,
        fromDate: today,
        toDate: planEnd,
        workouts: (planned ?? []).map((workout) => ({
          date: String(workout.scheduled_at).slice(0, 10),
          title: workout.title as string,
          durationMinutes: Number(workout.duration_minutes ?? 0),
          intensity: workout.intensity as string,
        })),
      },
    },
  };
}

/** Hoeveel generaties de cron vandaag al heeft uitgezet; voor de noodrem. */
async function generationsStartedToday(
  admin: ReturnType<typeof createAdminClient>,
  dayStart: string,
): Promise<number> {
  const { count } = await admin
    .from("training_ai_generations")
    .select("id", { count: "exact", head: true })
    .eq("adaptation_kind", "daily")
    .gte("created_at", dayStart);
  return count ?? 0;
}

/**
 * Voorstellen die niemand heeft opgepakt en die over een voorbije dag gingen.
 * Zonder dit blijven ze in het schema hangen als suggestie voor gisteren.
 */
async function archiveStaleProposals(admin: ReturnType<typeof createAdminClient>) {
  const cutoff = new Date(Date.now() - PROPOSAL_TTL_DAYS * 86400_000).toISOString();
  const { data } = await admin
    .from("training_plans")
    .update({ status: "archived" })
    .eq("adaptation_kind", "daily")
    .eq("status", "draft")
    .or(`created_at.lt.${cutoff},adapt_from_date.lt.${amsterdamDayKey()}`)
    .select("id");
  return (data ?? []).length;
}

type ReplanTrigger = {
  /** Waarom er herzien wordt; komt in de reden van het bijgewerkte schema. */
  reason: string;
  /** 'request' = vastgelegd verzoek, 'availability' = afgeleid uit tijdstempels. */
  source: "request" | "availability";
  at: string;
};

/**
 * Ligt er voor dit lid een herziening klaar die overdag niet is gelukt?
 *
 * Twee bronnen, in deze volgorde. Het vastgelegde verzoek
 * (`training_replan_requests`) is de gewone weg: elke wijziging die om een
 * herziening vraagt zet er een, en hij verdwijnt zodra er een schema uit is
 * gekomen. Dat dekt ook een afmelding, waarbij het blok uit het schema wordt
 * verwijderd en er dus niets meer valt af te lezen.
 *
 * Daarnaast blijft de afleiding op beschikbaarheid staan als terugval: die
 * wijziging is achteraf nog zichtbaar, dus een verzoek dat nooit is vastgelegd
 * (of van vóór migratie 0132 dateert) valt daar alsnog op.
 */
async function pendingReplanFor(
  admin: ReturnType<typeof createAdminClient>,
  plan: PlanRow,
  todayKey: string,
): Promise<ReplanTrigger | null> {
  // Zelfde rem als overdag: een schema dat stilligt herzien we niet, ook niet
  // in de automatische run. Het verzoek blijft staan tot het lid weer rijdt.
  if (await planIsIgnored(admin, plan.profile_id).catch(() => false)) return null;

  const request = await loadPendingReplan(admin, plan.profile_id).catch(() => null);
  if (request) {
    return { reason: request.reason, source: "request", at: request.requestedAt };
  }

  const changedAt = await availabilityChangedSinceRevision(admin, plan, todayKey).catch(
    () => null,
  );
  if (!changedAt) return null;
  return {
    reason: "Je beschikbaarheid is aangepast.",
    source: "availability",
    at: changedAt,
  };
}

/**
 * Beschikbaarheid die is gewijzigd nadat het schema voor het laatst is herzien.
 *
 * Bij het opslaan legt het lid een verzoek vast, maar dat kan ontbreken: een
 * mislukte schrijfactie, of een wijziging van vóór 0132. Zonder deze controle
 * bleef zo'n wijziging liggen tot het lid toevallig iets anders deed.
 *
 * Vergeleken wordt met het laatste moment waarop het schema de beschikbaarheid
 * werkelijk heeft verwerkt: het aanmaken van het basisplan, of een geslaagde
 * herziening daarna. Een dagaanpassing telt niet mee — die laat de verdere
 * toekomst juist met rust en kan een gewijzigde week dus niet hebben verwerkt.
 *
 * Weken die al voorbij zijn tellen ook niet mee: daar valt niets meer aan te
 * plannen.
 */
async function availabilityChangedSinceRevision(
  admin: ReturnType<typeof createAdminClient>,
  plan: PlanRow,
  todayKey: string,
): Promise<string | null> {
  const weekFloor = mondayKey(todayKey);
  const [{ data: availability }, { data: lastUpdate }] = await Promise.all([
    admin
      .from("training_availability")
      .select("updated_at")
      .eq("profile_id", plan.profile_id)
      .or(`week_start.is.null,week_start.gte.${weekFloor}`)
      .order("updated_at", { ascending: false })
      .limit(1),
    admin
      .from("training_ai_generations")
      .select("created_at")
      .eq("profile_id", plan.profile_id)
      .eq("adaptation_kind", "plan_update")
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const changedAt = (availability ?? [])[0]?.updated_at as string | undefined;
  const needed = availabilityNeedsReplan(
    changedAt,
    plan.created_at,
    lastUpdate?.created_at ? String(lastUpdate.created_at) : null,
  );
  return needed ? (changedAt as string) : null;
}

/**
 * Generaties die zijn blijven hangen alsnog afmaken.
 *
 * Een achtergrondgeneratie wordt pas een schema zodra iemand hem ophaalt, en dat
 * deed tot nu toe alleen de browser van het lid. Sloot dat tabblad, dan bleef de
 * generatie eeuwig op 'queued' of 'in_progress' staan: op 20 augustus 2026 gold
 * dat voor 20 van de 79 generaties, sommige weken oud. Allemaal betaald, geen
 * enkele een schema.
 */
async function finishStaleGenerations(
  admin: ReturnType<typeof createAdminClient>,
  results: Array<{ profileId: string; status: string; draftPlanId?: string; error?: string }>,
  deadline: number,
): Promise<number> {
  const cutoff = new Date(Date.now() - STALE_GENERATION_MINUTES * 60_000).toISOString();
  const tooOld = new Date(Date.now() - STALE_GENERATION_MAX_HOURS * 3600_000).toISOString();

  // Te oud om nog een schema van te maken: afsluiten, niet uitvoeren. Anders
  // blijft de cron ze elke nacht opnieuw zien én zou hij er een schema van maken
  // dat het huidige overschrijft.
  const { data: verlopen } = await admin
    .from("training_ai_generations")
    .update({ status: "failed", error: "Niet afgemaakt binnen de tijd; verlopen." })
    .in("status", ["queued", "in_progress"])
    .lt("created_at", tooOld)
    .select("id");

  const { data: stale } = await admin
    .from("training_ai_generations")
    .select("id, profile_id, trainer_id, adaptation_kind, created_at")
    .in("status", ["queued", "in_progress"])
    .lt("created_at", cutoff)
    .gte("created_at", tooOld)
    .order("created_at", { ascending: true })
    .limit(MAX_STALE_GENERATIONS_PER_RUN);

  if ((verlopen ?? []).length > 0) {
    results.push({
      profileId: "-",
      status: `expired_${(verlopen ?? []).length}`,
    });
  }

  let afgemaakt = 0;
  for (const row of stale ?? []) {
    // Elke afronding is een poll bij OpenAI plus, als hij klaar is, het opbouwen
    // van een schema. Tien daarvan passen niet gegarandeerd in één invocatie.
    if (Date.now() > deadline) break;

    const outcome = await finishAiGeneration(admin, row.id as string).catch((err) => ({
      ok: false as const,
      error: err instanceof Error ? err.message : "Ophalen faalde.",
    }));

    // Nog steeds onderweg is geen fout: OpenAI is er dan zelf nog mee bezig.
    const nogBezig =
      outcome.ok && (outcome.status === "queued" || outcome.status === "in_progress");
    if (nogBezig) continue;

    if (outcome.ok && outcome.planId) afgemaakt += 1;
    // Klaar, maar zonder schema: een dagvoorstel waar niets uit kwam om neer te
    // zetten. Dat is geen fout; zie createPlanFromAiGeneration.
    const nietsTeDoen = outcome.ok && outcome.status === "completed" && !outcome.planId;

    await admin.from("training_adaptation_runs").insert({
      profile_id: row.profile_id,
      trainer_id: row.trainer_id,
      status: outcome.ok && outcome.planId ? "completed" : nietsTeDoen ? "skipped" : "failed",
      draft_plan_id: outcome.ok ? outcome.planId ?? null : null,
      input_json: {
        trigger: "stale_generation",
        generationId: row.id,
        kind: row.adaptation_kind ?? "basis",
        startedAt: row.created_at,
      },
      error: outcome.ok ? (outcome.error ?? null) : outcome.error,
    });
    results.push({
      profileId: row.profile_id as string,
      status:
        outcome.ok && outcome.planId
          ? "generation_finished"
          : nietsTeDoen
            ? "generation_no_change"
            : "generation_failed",
      draftPlanId: outcome.ok ? outcome.planId : undefined,
      error: outcome.ok ? outcome.error : outcome.error,
    });
  }
  return afgemaakt;
}

export async function POST(request: Request) {
  const clubTexts = (await getClub()).texts;
  const auth = checkCronSecret(request, "TRAINING_ADAPTATION_SECRET");
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.message }, { status: 401 });
  }

  const admin = createAdminClient();
  const deadline = Date.now() + RUN_BUDGET_MS;
  const results: Array<{ profileId: string; status: string; draftPlanId?: string; error?: string }> = [];

  try {
    const archived = await archiveStaleProposals(admin).catch(() => 0);

    // Eerst het werk dat al betaald is: generaties die op iemand wachtten.
    const finishedGenerations = await finishStaleGenerations(
      admin,
      results,
      Date.now() + RUN_BUDGET_MS * FINISH_BUDGET_SHARE,
    ).catch(() => 0);

    let planUpdatesRun = 0;
    let generationsStarted = 0;
    // Eén dag is een Amsterdamse dag, net als adapt_from_date van het voorstel.
    // Met een UTC-grens kon een run tussen 00:00 en 02:00 's nachts (zomertijd)
    // nog als "gisteren" tellen en daarna na middernacht UTC een tweede voorstel
    // voor dezelfde Amsterdamse dag uitzetten.
    const today = amsterdamDayKey();
    const dayStart = amsterdamWallTimeToIso(today, "00:00") ?? `${today}T00:00:00.000Z`;
    let dailyStartedToday = await generationsStartedToday(admin, dayStart);

    const candidates = await latestPlanCandidates(admin);
    // Per lid of de meting van vannacht er is. Parallel: tussen vijf en negen
    // haalt dit bij intervals.icu op, en na elkaar past dat niet in de run.
    const hour = amsterdamHour();
    const settled = new Map(
      await Promise.all(
        candidates.map(
          async (plan) =>
            [plan.profile_id, await readinessSettled(admin, plan.profile_id, today, hour)] as const,
        ),
      ),
    );

    // Voor de late herkansing: alleen wie vandaag een sleutelsessie heeft, en
    // alleen zolang een tweede voorstel nog zin heeft.
    const lateCandidates =
      hour < LATE_CHECK_LAST_HOUR && dailyStartedToday < MAX_GENERATIONS_STARTED_PER_DAY
        ? await profilesWithKeyWorkoutToday(
            admin,
            candidates.map((plan) => plan.profile_id),
            today,
          ).catch(() => new Set<string>())
        : new Set<string>();

    for (const plan of candidates) {
      // Plafond of budget bereikt: de rest komt volgend uur. Niet doorgaan, want
      // elke start kost tot vijftien seconden en de invocatie stopt na een
      // seconde of tien.
      if (generationsStarted >= MAX_GENERATIONS_STARTED_PER_RUN) break;
      if (Date.now() > deadline) break;

      const handled = await handledToday(admin, plan, dayStart);
      if (handled.daily) {
        if (
          lateCandidates.has(plan.profile_id) &&
          dailyStartedToday < MAX_GENERATIONS_STARTED_PER_DAY
        ) {
          const outcome =
            (await runLateReadinessCheck(admin, plan, today, dayStart, clubTexts.shortName)) ??
            (generationsStarted < MAX_GENERATIONS_STARTED_PER_RUN && Date.now() < deadline
              ? await runStrengthCheck(admin, plan, today, dayStart, clubTexts.shortName)
              : null);
          if (outcome) {
            if (outcome.attempted) generationsStarted += 1;
            if (outcome.status === "late_readiness_queued" || outcome.status === "strength_queued") {
              dailyStartedToday += 1;
            }
            results.push({ profileId: plan.profile_id, status: outcome.status, error: outcome.error });
          }
        }
        continue;
      }

      // Wat het lid overdag veranderde, verwerkt de cron 's nachts in één
      // herziening (replan.ts bundelt de verzoeken), alleen over de weken die het
      // raakt, minstens twee (replan-window.ts). Na negen uur niet meer: dan wacht
      // het tot de volgende nacht, zodat de wijzigingen van een hele dag samen
      // gaan. Het dagvoorstel volgt 's ochtends, op het bijgewerkte schema.
      if (
        !handled.planUpdate &&
        hour < READINESS_DEADLINE_HOUR &&
        planUpdatesRun < MAX_PLAN_UPDATES_PER_RUN
      ) {
        const trigger = await pendingReplanFor(admin, plan, today);
        if (trigger) {
          planUpdatesRun += 1;
          const runLog = { trigger: trigger.source, reason: trigger.reason, at: trigger.at };
          try {
            // Uitzetten, niet uitvoeren: startPlanUpdate meldt de generatie aan bij
            // OpenAI en geeft meteen terug. finishStaleGenerations pikt hem een
            // van de volgende uren op en maakt er het schema van.
            const update = await startPlanUpdate({
              admin,
              planId: plan.id,
              actorId: plan.profile_id,
              reason: `${trigger.reason} Het schema is automatisch herzien.`,
              // Uitgesteld, maar het blijft een herziening na een wijziging.
              trigger: "follow_up",
              authorized: true,
              rollingWindow: true,
            });
            generationsStarted += 1;

            // Geen AI-fout maar een structurele: het schema is afgelopen, hangt
            // niet aan een doel, of is verdwenen. Morgen lukt het dan ook niet,
            // dus het verzoek gaat weg in plaats van elke nacht een poging te
            // kosten.
            if (!update.ok) {
              await clearReplanPending(admin, plan.profile_id, new Date().toISOString());
              await admin.from("training_adaptation_runs").insert({
                profile_id: plan.profile_id,
                trainer_id: plan.trainer_id,
                source_plan_id: plan.id,
                status: "skipped",
                input_json: { ...runLog, error: update.error },
              });
              results.push({ profileId: plan.profile_id, status: "skipped", error: update.error });
              continue;
            }
            // Geen rij in training_adaptation_runs: er is nog geen schema, en de
            // generatie zelf bezet de dagcheck (zie handledToday).
            results.push({ profileId: plan.profile_id, status: "plan_update_queued" });
          } catch (err) {
            const error = err instanceof Error ? err.message : "Automatische herziening faalde.";
            await admin.from("training_adaptation_runs").insert({
              profile_id: plan.profile_id,
              trainer_id: plan.trainer_id,
              source_plan_id: plan.id,
              status: "failed",
              input_json: runLog,
              error,
            });
            results.push({ profileId: plan.profile_id, status: "failed", error });
          }
          continue;
        }
      }

      // De herziening van vannacht moet klaar zijn: het voorstel past het
      // schema aan zoals het er dan ligt.
      if (await planUpdateRunning(admin, plan.profile_id)) {
        results.push({ profileId: plan.profile_id, status: "waiting_plan_update" });
        continue;
      }
      if (!settled.get(plan.profile_id)) {
        results.push({ profileId: plan.profile_id, status: "waiting_readiness" });
        continue;
      }

      if (dailyStartedToday >= MAX_GENERATIONS_STARTED_PER_DAY) {
        results.push({ profileId: plan.profile_id, status: "daily_cap_reached" });
        continue;
      }

      try {
        // Eerst een training naast een race van deze week weghalen: de
        // dagaanpassing kan een racedag zelf niet aanraken en schreef dan alleen
        // "haal die training weg" in de waarschuwingen (Femke, 1 en 2 december
        // 2026). Kost geen AI-aanroep.
        await clearTrainingsBesideRaces(admin, plan.profile_id, today, shiftDays(today, 7)).catch(
          () => 0,
        );
        const built = await buildDailyInput(admin, plan, clubTexts.shortName, {
          requireActivity: true,
        });
        if (!built.ok) {
          await admin.from("training_adaptation_runs").insert({
            profile_id: plan.profile_id,
            trainer_id: plan.trainer_id,
            source_plan_id: plan.id,
            status: "skipped",
            input_json: { reason: built.reason },
          });
          results.push({ profileId: plan.profile_id, status: "skipped" });
          continue;
        }
        const { input } = built;

        // Uitzetten, niet uitvoeren. Het voorstel wordt een schema zodra
        // finishStaleGenerations 'm ophaalt, een van de volgende uren.
        const started = await startBackgroundAdaptation({
          admin,
          input,
          prompt: adaptiveDailyPrompt(),
          profileId: plan.profile_id,
          trainerId: plan.trainer_id,
          goalId: plan.goal_id,
          parentPlanId: plan.id,
          adaptationKind: "daily",
          adaptationReason: "Dagelijkse bijstelling op basis van je laatste ritten.",
          adaptFromDate: today,
          // Geen minimum: hoeft er niets te veranderen, dan is een lege lijst
          // het goede antwoord. Met minimaal één workout verzon de AI iets — een
          // rustdag of een kopie van de race van vandaag.
          options: { reasoningEffort: "low", minWorkouts: 0 },
        });
        generationsStarted += 1;

        if (!started.ok && started.duplicate) {
          // Een overlappende run was ons net voor. Niets te doen, niets te loggen.
          results.push({ profileId: plan.profile_id, status: "already_started" });
          continue;
        }

        if (!started.ok) {
          await admin.from("training_adaptation_runs").insert({
            profile_id: plan.profile_id,
            trainer_id: plan.trainer_id,
            source_plan_id: plan.id,
            status: "failed",
            input_json: { recent: input.recentLoad },
            error: started.error,
          });
          results.push({ profileId: plan.profile_id, status: "failed", error: started.error });
          continue;
        }

        // Geen rij in training_adaptation_runs: er is nog geen schema, en de
        // generatie zelf bezet de dagcheck (zie handledToday).
        dailyStartedToday += 1;
        results.push({ profileId: plan.profile_id, status: "queued" });
      } catch (err) {
        await admin.from("training_adaptation_runs").insert({
          profile_id: plan.profile_id,
          trainer_id: plan.trainer_id,
          source_plan_id: plan.id,
          status: "failed",
          error: err instanceof Error ? err.message : "Dagelijkse aanpassing faalde.",
        });
        results.push({
          profileId: plan.profile_id,
          status: "failed",
          error: err instanceof Error ? err.message : "Dagelijkse aanpassing faalde.",
        });
      }
    }

    // Eventblokken bijwerken waarvan de route of Zwift-link sinds de toezegging
    // is veranderd, en doorzetten wat na het opslaan van een event is blijven
    // liggen. Met wat er van het budget over is; de rest volgt de run erna.
    // Eerst de workout van komende Zwift-groepstrainingen opnieuw inlezen, zodat
    // een aangepaste workout in dezelfde ronde in het schema komt.
    const zwiftWorkouts = await refreshZwiftWorkouts(admin, { deadline }).catch(() => null);
    const eventWorkouts = await refreshEventWorkouts(admin, { deadline }).catch(() => null);

    // ZRL-beschikbaarheid als gereserveerde race (zrl-reservation.ts): neerzetten
    // voor wie pas later een schema kreeg, weghalen bij wie na de race niet
    // opgesteld bleek. Wie zo een andere week kreeg, krijgt een verzoek dat de
    // volgende nacht meegaat.
    const zrlReservations = await reconcileZrlReservations(admin, { deadline }).catch(() => null);
    for (const profileId of zrlReservations?.changedProfiles ?? []) {
      if (Date.now() > deadline) break;
      await requestReplan(admin, profileId, "ZRL-beschikbaarheid in het schema bijgewerkt.").catch(
        () => null,
      );
    }

    return Response.json({
      ok: true,
      archived,
      finishedGenerations,
      generationsStarted,
      zwiftWorkouts,
      eventWorkouts,
      zrlReservations,
      budgetSpent: Date.now() > deadline,
      results,
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "Adaptatie-cron faalde." },
      { status: 500 },
    );
  }
}

export const GET = POST;
