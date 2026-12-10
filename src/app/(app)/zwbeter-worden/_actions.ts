"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { purgeWellnessForProfile, syncWellnessForUser } from "@/lib/training/wellness";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAccess } from "@/lib/auth/permissions";
import {
  deleteIntervalsWorkoutEvent,
  fetchIntervalsAthlete,
  fetchIntervalsDayPowerCurve,
} from "@/lib/intervals/client";
import { wattsAtDuration } from "@/lib/teams/power-profile";
import { syncPowerProfileFor } from "@/lib/teams/power-sync";
import { sendNotificationToMembers } from "@/lib/push/send";
import {
  clearDayForTest,
  pushPlanWorkoutsToIntervals,
  pushWorkoutToIntervals,
  removePlanEventsFromIntervals,
} from "@/lib/training/publish";
import { requestReplan } from "@/lib/training/replan";
import { syncEventWorkout } from "@/lib/training/events";
import {
  activeBasePlan,
  archiveOtherBasePlans,
  extendRootPlanEnd,
} from "@/lib/training/active-plan";
import { goalsAwaitingPlan } from "@/lib/training/goals-awaiting-plan";
import {
  clampMinutes,
  mondayKey,
  normalizeMinutesByDay,
  normalizeStrengthDays,
  strengthDaysFromForm,
  WEEKDAY_SLUGS,
  type MinutesByDay,
} from "@/lib/training/availability";
import {
  blocksFromForm,
  normalizeWorkoutBlocks,
  resizeBlocks,
  WORKOUT_INTENSITIES,
  type WorkoutIntensity,
} from "@/lib/training/workouts";
import { fitScheduleToAvailability } from "@/lib/training/availability-fit";
import { writeWorkoutDuration } from "@/lib/training/shorten-today";
import {
  joinRide,
  relinkRide,
  reviewNotificationBody,
  splitRide,
} from "@/lib/training/completion";
import { clampRpe, writeRideRpe } from "@/lib/training/ride-rpe";
import { NO_WORKOUT } from "./_components/ride-link";
import {
  asFtpTestType,
  deleteFtpTest,
  ftpChange,
  ftpCheck,
  FTP_TEST_LABELS,
  FTP_TEST_RESULT_SECONDS,
  recordFtpTest,
  updateFtpTest,
} from "@/lib/training/ftp-test";
import { insertFtpTestWorkout } from "@/lib/training/draft";
import { amsterdamDayKey } from "@/lib/training/zwbeterworden";
import {
  computeGoalForecast,
  goalRouteFromGpx,
  type GoalTargetRow,
  type StoredGoalRoute,
} from "@/lib/training/goal-forecast";
import {
  parseGoalTargetTime,
  TARGET_TIME_GOAL_TYPES,
  type GoalRiding,
} from "@/lib/training/goal-target-time";
import { TRAINING_FORM_SLUGS } from "@/lib/training/training-forms";
import {
  isUpcomingRace,
  raceWarmupExternalId,
  removeRaceWarmup,
  warmupRaceId,
  warmupStart,
} from "@/lib/training/race-warmup";
import { encryptSecret } from "@/lib/crypto/secrets";
import { canCoach } from "@/lib/training/coach-access";
import { methodLabelOf } from "@/lib/training/method-label";
import { ownWorkoutTemplates } from "@/lib/training/own-workouts";
import { extendWithEndurance, extraEnduranceMinutes } from "@/lib/training/extend-workout";
import { replanResultMessage } from "@/lib/training/coach-chat";
import { fetchZwiftPublicEvent, parseZwiftEventUrl } from "@/lib/events/zwift-route";
import { mapZwiftEventToRow } from "@/lib/zwift/event-cache";
import { ownRidePrefillFromZwift, type OwnRideZwiftPrefill } from "@/lib/training/own-ride-zwift";
import {
  addPreference,
  canRemovePreference,
  preferenceRoleFor,
} from "@/lib/training/preferences";
import {
  generateOutdoorRoutes,
  loadStartPoints,
} from "@/lib/training/outdoor-suggestions";
import { getClub } from "@/lib/club";

const GOAL_TYPES = ["zrl", "ladder", "outdoor_event", "gran_fondo", "ftp", "base_fitness", "rebuild"];
const MODES = ["indoor", "outdoor", "mixed"];
const LEVELS = ["beginner", "intermediate", "advanced"];
const INTENSITIES = ["easy", "balanced", "hard"];
type TrainingActionState = {
  ok: boolean;
  error?: string;
  message?: string;
} | null;

export type WorkoutReportActionState = {
  status: "idle" | "success" | "error";
  message: string;
};

function optionalString(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim();
  return text || null;
}

function optionalNumber(value: FormDataEntryValue | null) {
  const text = optionalString(value);
  if (!text) return null;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const ATHLETE_FEELS = ["goed", "neutraal", "zwaar", "slecht"];

/** Gevoel uit het formulier; een onbekende waarde is een fout, geen stille leegte. */
function optionalFeel(value: FormDataEntryValue | null) {
  const feel = optionalString(value);
  if (feel && !ATHLETE_FEELS.includes(feel)) throw new Error("Ongeldig gevoel.");
  return feel;
}

function mustString(value: FormDataEntryValue | null, label: string) {
  const text = optionalString(value);
  if (!text) throw new Error(`${label} ontbreekt.`);
  return text;
}

function assertWorkoutIntensity(value: string): asserts value is WorkoutIntensity {
  if (!(WORKOUT_INTENSITIES as readonly string[]).includes(value)) {
    throw new Error("Ongeldige intensiteit.");
  }
}

/** Loopt dit schema (goedgekeurd of gepubliceerd)? Dan gaan wijzigingen meteen naar intervals.icu. */
async function planIsRunning(
  admin: ReturnType<typeof createAdminClient>,
  planId: string | null,
): Promise<boolean> {
  if (!planId) return false;
  const { data } = await admin.from("training_plans").select("status").eq("id", planId).maybeSingle();
  return data?.status === "approved" || data?.status === "published";
}

async function currentUser() {
  const supabase = await createClient();
  const access = await getCurrentUserAccess(supabase);
  if (!access.user) throw new Error("Niet ingelogd.");
  return { supabase, access, user: access.user };
}

export async function connectIntervalsWithKey(apiKey: string) {
  const trimmed = apiKey.trim();
  if (!trimmed) return { ok: false as const, error: "Geen API-key opgegeven." };
  if (trimmed.length < 16) {
    return { ok: false as const, error: "Dit ziet er niet uit als een geldige API-key (te kort)." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Niet ingelogd." };

  let athlete;
  try {
    athlete = await fetchIntervalsAthlete(trimmed);
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Kon intervals.icu niet bereiken.",
    };
  }

  if (!athlete.id) return { ok: false as const, error: "intervals.icu gaf geen athlete-id terug." };

  const { error } = await supabase.from("intervals_connections").upsert(
    {
      profile_id: user.id,
      api_key: encryptSecret(trimmed), // versleuteld at rest (F4)
      athlete_id: athlete.id,
      athlete_name: athlete.name ?? null,
    },
    { onConflict: "profile_id" },
  );
  if (error) return { ok: false as const, error: error.message };

  // Meteen het powerprofiel ophalen: anders staan de teams en de ladder leeg tot
  // iemand op de sync-knop drukt of de wekelijkse job draait. Mislukt het, dan
  // blijft de koppeling staan; de knop en de job proberen het later opnieuw.
  await syncPowerProfileFor(createAdminClient(), user.id);

  revalidatePath("/zwbeter-worden", "layout");
  revalidatePath("/profiel");
  revalidatePath("/teams", "layout");
  revalidatePath("/dashboard");
  return { ok: true as const, athleteName: athlete.name ?? athlete.id };
}

export async function disconnectIntervals() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Niet ingelogd." };

  // Wat al binnen is (ritten, belasting, zonetijden) blijft staan voor historie,
  // schema en trainer. De herstelwaarden niet: die rusten op toestemming, en
  // ontkoppelen trekt die in. Zo staat het op /privacy. Eerst wissen: lukt dat
  // niet, dan blijft de koppeling staan en kan het lid het opnieuw proberen.
  const purge = await purgeWellnessForProfile(createAdminClient(), user.id);
  if (purge.error) return { ok: false as const, error: purge.error };

  const { error } = await supabase.from("intervals_connections").delete().eq("profile_id", user.id);
  if (error) return { ok: false as const, error: error.message };

  revalidatePath("/zwbeter-worden", "layout");
  revalidatePath("/profiel");
  revalidatePath("/dashboard");
  return { ok: true as const };
}

export async function setWellnessOptIn(optIn: boolean) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Niet ingelogd." };

  // Alleen schrijven als er een intervals-koppeling is.
  const { data: conn } = await supabase
    .from("intervals_connections")
    .select("profile_id, api_key, athlete_id")
    .eq("profile_id", user.id)
    .maybeSingle();
  if (!conn) {
    return {
      ok: false as const,
      error: "Koppel eerst intervals.icu voordat je herstel-data deelt.",
    };
  }

  const { error } = await supabase
    .from("intervals_connections")
    .update({ wellness_opt_in: optIn })
    .eq("profile_id", user.id);
  if (error) return { ok: false as const, error: error.message };

  // Opt-in uit = toestemming ingetrokken: de opgeslagen herstelwaarden gaan weg.
  // Weer aanzetten haalt ze opnieuw op bij intervals.icu.
  if (!optIn) {
    const purge = await purgeWellnessForProfile(createAdminClient(), user.id);
    if (purge.error) return { ok: false as const, error: purge.error };
  }

  // Bij aanzetten meteen een eerste sync draaien (best-effort, service-role).
  // Mislukt die, dan is dat niet erg: elke volgende keer dat het lid een
  // trainingspagina opent haalt refreshWellnessIfStale de achterstand in.
  if (optIn && conn.api_key && conn.athlete_id) {
    const admin = createAdminClient();
    await syncWellnessForUser(
      admin,
      conn.api_key as string,
      conn.athlete_id as string,
      user.id,
    ).catch((err) => {
      console.error("[wellness] eerste sync na opt-in mislukt", {
        profileId: user.id,
        error: err instanceof Error ? err.message : String(err),
      });
      return { upserted: 0 };
    });
  }

  revalidatePath("/zwbeter-worden", "layout");
  return { ok: true as const };
}

export async function createTrainingGoal(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const goalType = mustString(formData.get("goal_type"), "Doeltype");
    const preferredMode = optionalString(formData.get("preferred_mode")) ?? "mixed";
    const experienceLevel = optionalString(formData.get("experience_level")) ?? "intermediate";
    const desiredIntensity = optionalString(formData.get("desired_intensity")) ?? "balanced";
    // Beschikbaarheid hoort bij het doel: zonder minuten per dag kent de planner
    // alleen dagen, en dan belandt het weekvolume in een paar lange blokken. De
    // beschikbare dagen leiden we eruit af; die kolom blijft bestaan omdat oudere
    // schema's erop leunen.
    const minutesByDay: MinutesByDay = {};
    for (const day of WEEKDAY_SLUGS) {
      minutesByDay[day] = clampMinutes(formData.get(`minutes_${day}`));
    }
    const availableDays = WEEKDAY_SLUGS.filter((day) => (minutesByDay[day] ?? 0) > 0);
    const strengthDays = strengthDaysFromForm(formData);

    if (!GOAL_TYPES.includes(goalType)) throw new Error("Ongeldig doeltype.");
    if (!MODES.includes(preferredMode)) throw new Error("Ongeldige trainingsvoorkeur.");
    if (!LEVELS.includes(experienceLevel)) throw new Error("Ongeldig ervaringsniveau.");
    if (!INTENSITIES.includes(desiredIntensity)) throw new Error("Ongeldige intensiteit.");
    if (availableDays.length === 0) {
      throw new Error("Vul in hoeveel tijd je per dag hebt; zonder dat kan er geen schema komen.");
    }

    const title = mustString(formData.get("title"), "Titel");
    let targetDate = optionalString(formData.get("target_date"));

    // Een doeltijd hoort bij één rit op één dag en vraagt een parcours: een
    // clubevent met GPX of een eigen GPX, waarvan alleen het hoogteprofiel
    // bewaard blijft. Zonder doeltijd blijven de kolommen uit de insert, zodat
    // een doel ook zonder migratie 0257 op te slaan is.
    const target = TARGET_TIME_GOAL_TYPES.includes(goalType)
      ? await targetTimeFromForm(admin, formData)
      : null;
    if (target?.eventDate && !targetDate) targetDate = target.eventDate;

    // Een tweede klik op "Doel opslaan" leverde tot 2026-08-20 een tweede doel op
    // — vijf van de twintig doelen waren zo'n herhaling, telkens twee seconden na
    // de vorige. Het schema hangt aan één doel-id, dus de rest blijft als wees
    // achter en niemand ziet nog welk doel het echte is.
    const { data: recent } = await admin
      .from("training_goals")
      .select("id")
      .eq("profile_id", user.id)
      .eq("title", title)
      .eq("goal_type", goalType)
      .gte("created_at", new Date(Date.now() - 5 * 60_000).toISOString())
      .limit(1);
    if ((recent ?? []).length > 0) {
      revalidatePath("/zwbeter-worden", "layout");
      return { ok: true as const };
    }

    const { data: created, error } = await admin.from("training_goals").insert({
      profile_id: user.id,
      title,
      goal_type: goalType,
      target_date: targetDate,
      available_days: availableDays,
      max_hours_per_week: optionalNumber(formData.get("max_hours_per_week")),
      preferred_mode: preferredMode,
      experience_level: experienceLevel,
      desired_intensity: desiredIntensity,
      risk_notes: optionalString(formData.get("risk_notes")),
      created_by: user.id,
      ...(target
        ? {
            target_time_seconds: target.seconds,
            target_riding: target.riding,
            target_event_id: target.eventId,
            target_route: target.route,
          }
        : {}),
    })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    // Eerste prognose meteen, zodat het lid het oordeel ziet zodra het doel er
    // staat. Mislukt die, dan blijft het doel staan; de pagina probeert het later.
    if (target && created) {
      const forForecast: GoalTargetRow = {
        id: created.id as string,
        profile_id: user.id,
        status: "active",
        target_date: targetDate,
        target_event_id: target.eventId,
        target_time_seconds: target.seconds,
        target_riding: target.riding,
        target_route: target.route,
      };
      await computeGoalForecast(admin, forForecast).catch((err) => {
        console.error("[doeltijd] eerste prognose mislukt", {
          goalId: created.id,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }

    // Komt dit doel uit een mikpunt op de jaarplanning, leg de koppeling dan
    // vast. Zonder die verwijzing blijft de tijdlijn zeggen dat het A-doel nog
    // geen schema heeft, ook nadat het lid er net een doel voor heeft gemaakt.
    const seasonTargetId = optionalString(formData.get("season_target_id"));
    if (seasonTargetId && created?.id) {
      await admin
        .from("training_season_targets")
        .update({ goal_id: created.id, updated_by: user.id })
        .eq("id", seasonTargetId)
        .eq("profile_id", user.id);
    }

    // De standaardweek alleen aanvullen, niet overschrijven: wie zijn
    // beschikbaarheid al op de schemapagina heeft ingesteld, houdt die.
    const { data: bestaand } = await admin
      .from("training_availability")
      .select("id")
      .eq("profile_id", user.id)
      .is("week_start", null)
      .maybeSingle();
    if (!bestaand) {
      await admin.from("training_availability").insert({
        profile_id: user.id,
        week_start: null,
        minutes_by_day: minutesByDay,
        // Alleen meesturen als er iets is aangevinkt: zo blijft een doel
        // aanmaken werken zolang 0385 nog niet is toegepast.
        ...(strengthDays.length > 0 ? { strength_days: strengthDays } : {}),
        created_by: user.id,
        updated_by: user.id,
      });
    }

    // Het doel staat nu klaar voor een conceptschema; dat draait alleen de
    // trainer. Wie zichzelf coacht, heeft het net zelf ingevuld.
    const [{ data: trainers }, { data: athlete }] = await Promise.all([
      admin
        .from("training_coach_assignments")
        .select("trainer_id")
        .eq("athlete_id", user.id)
        .eq("status", "active"),
      admin.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    ]);
    await sendNotificationToMembers(
      "on_training_plan",
      {
        title: "Doel klaar voor een schema",
        body: `${athlete?.display_name ?? "Een lid"}: ${title}`,
        url: `/zwbeter-worden/trainer/doelen?athlete=${user.id}`,
        tag: `training-goal-${created?.id ?? user.id}`,
      },
      {
        profileIds: (trainers ?? []).map((row) => row.trainer_id as string),
        excludeProfileId: user.id,
      },
    ).catch(() => null);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Doel opslaan faalde." };
  }
}

/**
 * Een opgeslagen doel bijwerken. De beschikbaarheid hoort hier niet bij: die
 * staat sinds 0115 in training_availability en is op de schemapagina te
 * wijzigen. De doeltijd heeft een eigen formulier (updateGoalTargetTime); wordt
 * het doeltype er een zonder eindtijd, dan gaan doeltijd, parcours en prognoses
 * eraf, want die horen bij één rit op één dag.
 */
export async function updateTrainingGoal(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const goalId = mustString(formData.get("goal_id"), "Doel");
    const { data: goal } = await admin
      .from("training_goals")
      .select("id, target_time_seconds")
      .eq("id", goalId)
      .eq("profile_id", user.id)
      .maybeSingle();
    if (!goal) throw new Error("Doel niet gevonden.");

    const goalType = mustString(formData.get("goal_type"), "Doeltype");
    const preferredMode = optionalString(formData.get("preferred_mode")) ?? "mixed";
    const experienceLevel = optionalString(formData.get("experience_level")) ?? "intermediate";
    const desiredIntensity = optionalString(formData.get("desired_intensity")) ?? "balanced";
    if (!GOAL_TYPES.includes(goalType)) throw new Error("Ongeldig doeltype.");
    if (!MODES.includes(preferredMode)) throw new Error("Ongeldige trainingsvoorkeur.");
    if (!LEVELS.includes(experienceLevel)) throw new Error("Ongeldig ervaringsniveau.");
    if (!INTENSITIES.includes(desiredIntensity)) throw new Error("Ongeldige intensiteit.");

    const dropTarget = Boolean(goal.target_time_seconds) && !TARGET_TIME_GOAL_TYPES.includes(goalType);
    const { error } = await admin
      .from("training_goals")
      .update({
        title: mustString(formData.get("title"), "Titel"),
        goal_type: goalType,
        target_date: optionalString(formData.get("target_date")),
        max_hours_per_week: optionalNumber(formData.get("max_hours_per_week")),
        preferred_mode: preferredMode,
        experience_level: experienceLevel,
        desired_intensity: desiredIntensity,
        risk_notes: optionalString(formData.get("risk_notes")),
        updated_at: new Date().toISOString(),
        ...(dropTarget
          ? {
              target_time_seconds: null,
              target_riding: null,
              target_event_id: null,
              target_route: null,
            }
          : {}),
      })
      .eq("id", goalId);
    if (error) throw new Error(error.message);
    if (dropTarget) {
      await admin.from("training_goal_forecasts").delete().eq("goal_id", goalId);
    }

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Doel opslaan faalde." };
  }
}

/**
 * Een eigen doel verwijderen. Prognoses gaan mee (cascade); een AI-generatie of
 * een mikpunt op de jaarplanning dat ernaar verwees blijft staan, zonder doel
 * (on delete set null).
 *
 * Niet zolang er een schema aan hangt dat niet is gearchiveerd: zonder doel kan
 * dat schema niet meer worden bijgewerkt en komt er geen volgend blok
 * (preparePlanUpdate weigert dan). Een schema verwijderen blijft aan de trainer
 * (deleteTrainingPlan).
 */
export async function deleteTrainingGoal(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const goalId = mustString(formData.get("goal_id"), "Doel");
    const { data: plans, error: planError } = await admin
      .from("training_plans")
      .select("id")
      .eq("goal_id", goalId)
      .eq("profile_id", user.id)
      .neq("status", "archived")
      .limit(1);
    if (planError) throw new Error(planError.message);
    if ((plans ?? []).length > 0) {
      throw new Error("Aan dit doel hangt een schema. Vraag je trainer dat eerst te verwijderen.");
    }

    const { data: deleted, error } = await admin
      .from("training_goals")
      .delete()
      .eq("id", goalId)
      .eq("profile_id", user.id)
      .select("id");
    if (error) throw new Error(error.message);
    if ((deleted ?? []).length === 0) throw new Error("Doel niet gevonden.");

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Doel verwijderen faalde.",
    };
  }
}

/** Een GPX van een gran fondo van 200 km is een paar megabyte. */
const MAX_GOAL_GPX_BYTES = 8 * 1024 * 1024;

const GOAL_TARGET_COLUMNS =
  "id, profile_id, status, target_date, target_event_id, target_time_seconds, target_riding, target_route";

function ridingFromForm(formData: FormData): GoalRiding {
  return formData.get("target_riding") === "group" ? "group" : "alone";
}

/**
 * De doeltijd uit het doelformulier, met het parcours erbij. Null als er geen
 * doeltijd is ingevuld; een fout als die er wel is maar niet klopt.
 */
async function targetTimeFromForm(
  admin: ReturnType<typeof createAdminClient>,
  formData: FormData,
): Promise<{
  seconds: number;
  riding: GoalRiding;
  eventId: string | null;
  route: StoredGoalRoute | null;
  eventDate: string | null;
} | null> {
  const raw = optionalString(formData.get("target_time"));
  if (!raw) return null;
  const seconds = parseGoalTargetTime(raw);
  if (!seconds) throw new Error("Vul de doeltijd in als u:mm, tussen 0:10 en 24:00.");
  const riding = ridingFromForm(formData);

  const eventId = optionalString(formData.get("target_event_id"));
  if (eventId) {
    const { data: event } = await admin
      .from("events")
      .select("id, start_at, gpx_path, zwift_route_id")
      .eq("id", eventId)
      .maybeSingle();
    if (!event?.gpx_path || event.zwift_route_id) throw new Error("Dit event heeft geen GPX.");
    return {
      seconds,
      riding,
      eventId,
      route: null,
      eventDate: amsterdamDayKey(new Date(event.start_at as string)),
    };
  }

  const file = formData.get("target_gpx");
  if (!(file instanceof File) || file.size === 0) {
    throw new Error("Kies een event of een GPX voor de doeltijd.");
  }
  if (file.size > MAX_GOAL_GPX_BYTES) throw new Error("De GPX is groter dan 8 MB.");
  const name = file.name.replace(/\.gpx$/i, "").trim().slice(0, 120) || null;
  const parsed = await goalRouteFromGpx(admin, await file.text(), name);
  if (!parsed.ok) throw new Error(parsed.error);
  return { seconds, riding, eventId: null, route: parsed.stored, eventDate: null };
}

/** Doeltijd of groep aanpassen; het parcours blijft. Leeg = doeltijd eraf. */
export async function updateGoalTargetTime(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const goalId = mustString(formData.get("goal_id"), "Doel");
    const { data: goal } = await admin
      .from("training_goals")
      .select("id")
      .eq("id", goalId)
      .eq("profile_id", user.id)
      .maybeSingle();
    if (!goal) throw new Error("Doel niet gevonden.");

    const raw = optionalString(formData.get("target_time"));
    const seconds = raw ? parseGoalTargetTime(raw) : null;
    if (raw && !seconds) throw new Error("Vul de doeltijd in als u:mm, tussen 0:10 en 24:00.");

    const { data: updated, error } = await admin
      .from("training_goals")
      .update({
        target_time_seconds: seconds,
        target_riding: ridingFromForm(formData),
        updated_at: new Date().toISOString(),
      })
      .eq("id", goalId)
      .select(GOAL_TARGET_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    if (seconds && updated) {
      await computeGoalForecast(admin, updated as GoalTargetRow);
    }

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Doeltijd opslaan faalde.",
    };
  }
}

export async function grantTrainerAccess(formData: FormData) {
  try {
    const { user } = await currentUser();
    const trainerId = mustString(formData.get("trainer_id"), "Trainer");
    const admin = createAdminClient();

    const { data: trainer } = await admin
      .from("profiles")
      .select("id, community_roles")
      .eq("id", trainerId)
      .maybeSingle();
    if (!trainer || !((trainer.community_roles as string[] | null) ?? []).includes("trainer")) {
      throw new Error("Kies een profiel met de rol Trainer.");
    }

    const { data: existing } = await admin
      .from("training_coach_assignments")
      .select("id")
      .eq("athlete_id", user.id)
      .eq("trainer_id", trainerId)
      .maybeSingle();

    const values = {
      athlete_id: user.id,
      trainer_id: trainerId,
      status: "active",
      notes: optionalString(formData.get("notes")),
      granted_by: user.id,
      revoked_by: null,
      revoked_at: null,
      granted_at: new Date().toISOString(),
    };
    const result = existing
      ? await admin.from("training_coach_assignments").update(values).eq("id", existing.id)
      : await admin.from("training_coach_assignments").insert(values);
    if (result.error) throw new Error(result.error.message);

    // Had het lid al een doel ingevuld, dan ging die melding naar niemand: de
    // trainer was toen nog niet gekoppeld. Zeg het er nu bij.
    const [{ data: athlete }, awaiting] = await Promise.all([
      admin.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
      goalsAwaitingPlan(admin, [user.id]).catch(() => new Map<string, string[]>()),
    ]);
    const name = athlete?.display_name ?? "Een lid";
    const waitingGoals = awaiting.get(user.id)?.length ?? 0;
    await sendNotificationToMembers(
      "on_training_plan",
      waitingGoals > 0
        ? {
            title: "Doel klaar voor een schema",
            body: `${name} gaf je trainer-toegang en heeft ${
              waitingGoals === 1 ? "een doel" : `${waitingGoals} doelen`
            } zonder schema.`,
            url: `/zwbeter-worden/trainer/doelen?athlete=${user.id}`,
            tag: `training-access-${user.id}-${trainerId}`,
          }
        : {
            title: "Trainer-toegang gekregen",
            body: `${name} gaf je toegang tot trainingsdata.`,
            url: `/zwbeter-worden/trainer?athlete=${user.id}`,
            tag: `training-access-${user.id}-${trainerId}`,
          },
      { profileIds: [trainerId], excludeProfileId: user.id },
    ).catch(() => null);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Trainer koppelen faalde." };
  }
}

export async function grantTrainerAccessState(
  _prevState: TrainingActionState,
  formData: FormData,
): Promise<TrainingActionState> {
  const result = await grantTrainerAccess(formData);
  return result.ok ? { ok: true, message: "Trainer gekoppeld." } : result;
}

export async function revokeTrainerAccess(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    const assignmentId = mustString(formData.get("assignment_id"), "Koppeling");
    const admin = createAdminClient();

    const { data: assignment } = await admin
      .from("training_coach_assignments")
      .select("athlete_id")
      .eq("id", assignmentId)
      .maybeSingle();
    if (!assignment) throw new Error("Koppeling niet gevonden.");
    if (assignment.athlete_id !== user.id && !access.has("training.manage_assignments")) {
      throw new Error("Geen rechten om deze koppeling in te trekken.");
    }

    const { error } = await admin
      .from("training_coach_assignments")
      .update({
        status: "revoked",
        revoked_by: user.id,
        revoked_at: new Date().toISOString(),
      })
      .eq("id", assignmentId);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Koppeling intrekken faalde." };
  }
}

export async function revokeTrainerAccessState(
  _prevState: TrainingActionState,
  formData: FormData,
): Promise<TrainingActionState> {
  const result = await revokeTrainerAccess(formData);
  return result.ok ? { ok: true, message: "Koppeling ingetrokken." } : result;
}


export async function updateTrainingPlan(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    if (!access.has("training.create_plans")) throw new Error("Geen rechten om schema's te wijzigen.");
    const planId = mustString(formData.get("plan_id"), "Schema");
    const admin = createAdminClient();
    const { data: plan } = await admin.from("training_plans").select("profile_id").eq("id", planId).single();
    if (!plan) throw new Error("Schema niet gevonden.");
    if (!access.has("training.manage_assignments") && !(await canCoach(admin, user.id, plan.profile_id))) {
      throw new Error("Geen trainer-toegang voor dit lid.");
    }

    // De status blijft staan: titel, data of samenvatting wijzigen veranderen
    // niets aan wat er in intervals.icu staat. Tot 2026-10-26 ging een lopend
    // schema hier terug naar Concept en moest het opnieuw door goedkeuren.
    const { error } = await admin
      .from("training_plans")
      .update({
        title: mustString(formData.get("title"), "Titel"),
        summary: optionalString(formData.get("summary")),
        start_date: mustString(formData.get("start_date"), "Startdatum"),
        end_date: mustString(formData.get("end_date"), "Einddatum"),
      })
      .eq("id", planId);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Schema wijzigen faalde." };
  }
}

export async function deleteTrainingPlan(planId: string) {
  try {
    const { user, access } = await currentUser();
    if (!access.has("training.create_plans")) throw new Error("Geen rechten om schema's te verwijderen.");
    const admin = createAdminClient();
    const { data: plan } = await admin
      .from("training_plans")
      .select("id, profile_id")
      .eq("id", planId)
      .single();
    if (!plan) throw new Error("Schema niet gevonden.");
    if (!access.has("training.manage_assignments") && !(await canCoach(admin, user.id, plan.profile_id))) {
      throw new Error("Geen trainer-toegang voor dit lid.");
    }

    const { failed } = await removePlanEventsFromIntervals(admin, planId, plan.profile_id);
    if (failed > 0) {
      throw new Error("Niet alle trainingen konden uit intervals.icu worden gehaald. Probeer het opnieuw.");
    }

    const { error } = await admin.from("training_plans").delete().eq("id", planId);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Schema verwijderen faalde." };
  }
}

export async function updateWorkout(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    if (!access.has("training.create_plans")) throw new Error("Geen rechten om workouts te wijzigen.");
    const workoutId = mustString(formData.get("workout_id"), "Workout");
    const admin = createAdminClient();
    const { data: workout } = await admin
      .from("training_workouts")
      .select("profile_id, plan_id, intervals_event_id")
      .eq("id", workoutId)
      .single();
    if (!workout) throw new Error("Workout niet gevonden.");
    if (!access.has("training.manage_assignments") && !(await canCoach(admin, user.id, workout.profile_id))) {
      throw new Error("Geen trainer-toegang voor dit lid.");
    }

    const intensity = optionalString(formData.get("intensity")) ?? "endurance";
    assertWorkoutIntensity(intensity);
    const blocks = blocksFromForm(formData, intensity);
    const durationMinutes =
      Math.round(optionalNumber(formData.get("duration_minutes")) ?? 0) ||
      blocks.reduce((total, block) => total + block.durationMinutes, 0) ||
      60;

    const { error } = await admin
      .from("training_workouts")
      .update({
        title: mustString(formData.get("title"), "Titel"),
        scheduled_at: `${mustString(formData.get("date"), "Datum")}T${optionalString(formData.get("time")) ?? "09:00"}:00+01:00`,
        duration_minutes: durationMinutes,
        intensity,
        target_type: optionalString(formData.get("target_type")) ?? "power",
        description: optionalString(formData.get("description")),
        structure_json: blocks,
        publish_status: "pending",
        publish_error: null,
      })
      .eq("id", workoutId);
    if (error) throw new Error(error.message);

    // Staat de workout al in intervals.icu, dan moet de wijziging daar meteen
    // heen: het lid rijdt hem morgen van zijn fietscomputer. Loopt het schema,
    // dan ook als hij er nog niet stond (eerder mislukt of net toegevoegd).
    if (workout.intervals_event_id || (await planIsRunning(admin, workout.plan_id))) {
      await pushWorkoutToIntervals(admin, workoutId).catch(() => null);
    }

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Workout wijzigen faalde." };
  }
}

/**
 * Rustdag: de renner heeft vandaag geen tijd of ruimte. De geplande workout
 * vervalt en verdwijnt ook uit de intervals.icu-kalender.
 */
export async function markTodayRestDay(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const note = optionalString(formData.get("note"));

    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Amsterdam" });
    const { data: workouts } = await admin
      .from("training_workouts")
      .select("id, trainer_id, intervals_event_id, status, scheduled_at")
      .eq("profile_id", user.id)
      .gte("scheduled_at", `${today}T00:00:00`)
      .lt("scheduled_at", `${today}T23:59:59`)
      .order("scheduled_at", { ascending: true });
    // Alleen een open training: wie 's ochtends reed en 's avonds rust neemt, houdt
    // de gereden training.
    const workout = (workouts ?? []).find((row) => row.status === "planned");
    if (!workout) {
      return { ok: false as const, error: "Er staat vandaag geen training gepland." };
    }

    const { error } = await admin
      .from("training_workouts")
      .update({ status: "skipped" })
      .eq("id", workout.id);
    if (error) throw new Error(error.message);

    await admin.from("training_workout_reports").upsert(
      {
        workout_id: workout.id,
        profile_id: user.id,
        trainer_id: workout.trainer_id,
        athlete_report: note ?? "Rustdag genomen.",
        intervals_event_id: workout.intervals_event_id,
        created_by: user.id,
        updated_by: user.id,
      },
      { onConflict: "workout_id,profile_id" },
    );

    if (workout.intervals_event_id) {
      const { data: conn } = await admin
        .from("intervals_connections")
        .select("api_key, athlete_id")
        .eq("profile_id", user.id)
        .maybeSingle();
      if (conn?.api_key && conn.athlete_id) {
        await deleteIntervalsWorkoutEvent(
          conn.api_key,
          conn.athlete_id,
          workout.intervals_event_id,
        ).catch(() => null);
      }
      await admin
        .from("training_workouts")
        .update({ intervals_event_id: null, publish_status: "pending" })
        .eq("id", workout.id);
    }

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Rustdag opslaan faalde.",
    };
  }
}

export async function saveWorkoutReport(formData: FormData) {
  try {
    const { user } = await currentUser();
    const workoutId = mustString(formData.get("workout_id"), "Workout");
    const admin = createAdminClient();
    const { data: workout } = await admin
      .from("training_workouts")
      .select("id, profile_id, trainer_id, intervals_event_id")
      .eq("id", workoutId)
      .single();
    if (!workout) throw new Error("Workout niet gevonden.");
    if (workout.profile_id !== user.id) throw new Error("Alleen de renner kan deze rapportage invullen.");

    const rpe = optionalNumber(formData.get("athlete_rpe"));
    const feel = optionalFeel(formData.get("athlete_feel"));
    const values = {
      workout_id: workoutId,
      profile_id: workout.profile_id,
      trainer_id: workout.trainer_id,
      athlete_rpe: rpe ? Math.max(1, Math.min(10, Math.round(rpe))) : null,
      athlete_feel: feel,
      athlete_report: optionalString(formData.get("athlete_report")),
      intervals_event_id: workout.intervals_event_id,
      created_by: user.id,
      updated_by: user.id,
    };

    const { error } = await admin
      .from("training_workout_reports")
      .upsert(values, { onConflict: "workout_id,profile_id" });
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Rapportage opslaan faalde." };
  }
}

/**
 * useActionState-variant van saveWorkoutReport. Het oude formulier negeerde de
 * returnwaarde van de Server Action, waardoor succes en fouten er op mobiel
 * allebei uitzagen als een knop die niets deed.
 */
export async function saveWorkoutReportWithState(
  _previous: WorkoutReportActionState,
  formData: FormData,
): Promise<WorkoutReportActionState> {
  const result = await saveWorkoutReport(formData);
  return result.ok
    ? { status: "success", message: "Rapportage opgeslagen." }
    : { status: "error", message: result.error };
}

export async function saveTrainerFeedback(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    if (!access.has("training.create_plans")) throw new Error("Geen rechten om feedback te geven.");
    const workoutId = mustString(formData.get("workout_id"), "Workout");
    const admin = createAdminClient();
    const { data: workout } = await admin
      .from("training_workouts")
      .select("id, profile_id, trainer_id, intervals_event_id")
      .eq("id", workoutId)
      .single();
    if (!workout) throw new Error("Workout niet gevonden.");
    if (!access.has("training.manage_assignments") && !(await canCoach(admin, user.id, workout.profile_id))) {
      throw new Error("Geen trainer-toegang voor dit lid.");
    }

    const { error } = await admin.from("training_workout_reports").upsert(
      {
        workout_id: workoutId,
        profile_id: workout.profile_id,
        trainer_id: user.id,
        trainer_feedback: optionalString(formData.get("trainer_feedback")),
        intervals_event_id: workout.intervals_event_id,
        created_by: user.id,
        updated_by: user.id,
      },
      { onConflict: "workout_id,profile_id" },
    );
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Feedback opslaan faalde." };
  }
}

export async function setPlanStatus(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    const status = mustString(formData.get("status"), "Status");
    // Geen 'review' meer: die status werd nergens gelezen (analyse 2026-10-26).
    if (!["approved", "archived"].includes(status)) throw new Error("Ongeldige status.");
    const planId = mustString(formData.get("plan_id"), "Schema");
    const admin = createAdminClient();
    const { data: plan } = await admin
      .from("training_plans")
      .select("profile_id, parent_plan_id")
      .eq("id", planId)
      .single();
    if (!plan) throw new Error("Schema niet gevonden.");
    // Een renner mag zijn EIGEN dag-aanpassing (afgeleid plan) zelf beheren,
    // ook zonder trainer/bestuur-rol.
    const ownAdaptation = plan.profile_id === user.id && plan.parent_plan_id != null;
    if (!access.has("training.create_plans") && !ownAdaptation) {
      throw new Error("Geen rechten voor schema-status.");
    }
    if (
      !ownAdaptation &&
      !access.has("training.manage_assignments") &&
      !(await canCoach(admin, user.id, plan.profile_id))
    ) {
      throw new Error("Geen trainer-toegang voor dit lid.");
    }
    const patch: Record<string, string | null> = { status };
    if (status === "approved") {
      patch.approved_by = user.id;
      patch.approved_at = new Date().toISOString();
    }
    const { error } = await admin.from("training_plans").update(patch).eq("id", planId);
    if (error) throw new Error(error.message);
    // Een goedgekeurd basisplan is vanaf nu het schema; het vorige gaat naar het
    // archief. Zie onePlanPerProfile() voor wat er misging zolang dat niet zo was.
    if (status === "approved" && !plan.parent_plan_id) {
      await archiveOtherBasePlans(admin, planId, plan.profile_id);
    }
    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Status wijzigen faalde." };
  }
}

export async function publishTrainingPlan(formData: FormData) {
  const clubTexts = (await getClub()).texts;
  try {
    const { user, access } = await currentUser();
    const planId = mustString(formData.get("plan_id"), "Schema");
    const admin = createAdminClient();
    const { data: plan } = await admin
      .from("training_plans")
      .select("profile_id, status, parent_plan_id, approved_at")
      .eq("id", planId)
      .single();
    if (!plan) throw new Error("Schema niet gevonden.");
    // Renner mag zijn EIGEN dag-aanpassing zelf publiceren (ook zonder rol).
    const ownAdaptation = plan.profile_id === user.id && plan.parent_plan_id != null;
    if (!access.has("training.publish_plans") && !ownAdaptation) {
      throw new Error("Geen rechten om schema's te publiceren.");
    }
    // Publiceren is ook goedkeuren: een concept hoeft niet eerst apart te worden
    // goedgekeurd. Twee knoppen voor één besluit leverden vragen op, en
    // goedkeuren alleen archiveerde het lopende schema terwijl de nieuwe
    // trainingen nog niet in intervals.icu stonden (analyse 2026-10-26).
    if (
      !ownAdaptation &&
      !access.has("training.manage_assignments") &&
      !(await canCoach(admin, user.id, plan.profile_id))
    ) {
      throw new Error("Geen trainer-toegang voor dit lid.");
    }

    const { connected, failed, pushed } = await pushPlanWorkoutsToIntervals(
      admin,
      planId,
      plan.profile_id,
    );
    if (!connected) {
      throw new Error("Dit lid heeft intervals.icu nog niet gekoppeld.");
    }

    // Kwam een deel niet aan, dan staat de rest wel in intervals.icu: goedgekeurd,
    // zodat het als lopend schema telt en "Opnieuw publiceren" de rest nastuurt.
    // Kwam er niets aan bij een concept, dan blijft het een concept.
    const wasRunning = ["approved", "published"].includes(plan.status);
    if (failed === 0 || pushed > 0 || wasRunning) {
      const now = new Date().toISOString();
      const approval = plan.approved_at ? {} : { approved_by: user.id, approved_at: now };
      await admin
        .from("training_plans")
        .update(
          failed === 0
            ? { ...approval, status: "published", published_by: user.id, published_at: now }
            : { ...approval, status: plan.status === "published" ? "published" : "approved" },
        )
        .eq("id", planId);
      if (!plan.parent_plan_id) {
        await archiveOtherBasePlans(admin, planId, plan.profile_id);
      }
    }

    if (failed === 0) {
      if (plan.parent_plan_id) {
        await extendRootPlanEnd(admin, planId);
      }
      await sendNotificationToMembers(
        "on_training_plan",
        {
          title: "Trainingsschema gepubliceerd",
          body: `Je schema staat klaar in ${clubTexts.shortName} en intervals.icu.`,
          url: "/zwbeter-worden",
          tag: `training-published-${planId}`,
        },
        { profileIds: [plan.profile_id] },
      ).catch(() => null);
    }

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const, failed };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Publiceren faalde." };
  }
}

/**
 * Zet een workout uit de bibliotheek op een datum in een schema. Tot nu toe kon
 * een workout alleen ontstaan uit een AI-generatie; dit is het handmatige pad.
 */
export async function addWorkoutFromTemplate(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    if (!access.has("training.create_plans")) throw new Error("Geen rechten om workouts te maken.");
    const planId = mustString(formData.get("plan_id"), "Schema");
    const templateId = mustString(formData.get("template_id"), "Workout");
    const date = mustString(formData.get("date"), "Datum");
    const time = optionalString(formData.get("time")) ?? "09:00";

    const admin = createAdminClient();
    const [{ data: plan }, { data: template }] = await Promise.all([
      admin
        .from("training_plans")
        .select("id, profile_id, trainer_id, status")
        .eq("id", planId)
        .maybeSingle(),
      admin
        .from("training_workout_templates")
        .select("title, description, duration_minutes, intensity, target_type, structure_json, test_type, method_label")
        .eq("id", templateId)
        .maybeSingle(),
    ]);
    if (!plan) throw new Error("Schema niet gevonden.");
    if (!template) throw new Error("Workout niet gevonden in de bibliotheek.");
    if (!access.has("training.manage_assignments") && !(await canCoach(admin, user.id, plan.profile_id))) {
      throw new Error("Geen trainer-toegang voor dit lid.");
    }

    const slug = String(template.title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 48);
    const { data: created, error } = await admin.from("training_workouts").insert({
      plan_id: plan.id,
      profile_id: plan.profile_id,
      trainer_id: plan.trainer_id ?? user.id,
      scheduled_at: `${date}T${time}:00+01:00`,
      title: template.title,
      description: template.description,
      duration_minutes: template.duration_minutes,
      intensity: template.intensity,
      target_type: template.target_type,
      structure_json: template.structure_json,
      // Een test uit de bibliotheek blijft een test: alleen met test_type vraagt
      // het schema achteraf om de uitslag en wordt de FTP ermee bijgewerkt.
      test_type: template.test_type ?? null,
      method_label: methodLabelOf(template.method_label),
      publish_status: "pending",
      // Zelfde vorm als de AI-flow, zodat intervals.icu de workout bij een
      // herpublicatie bijwerkt in plaats van dubbel neer te zetten.
      intervals_external_id: `zwb-${plan.id}-${date}-${slug}`,
    })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    // Een test verdringt de training van die dag; zie clearDayForTest().
    if (template.test_type) {
      await clearDayForTest(admin, {
        profileId: plan.profile_id,
        planId: plan.id,
        dayKey: date,
        keepWorkoutId: created.id as string,
      }).catch(() => 0);
    }

    // Loopt het schema al, dan hoort de nieuwe training meteen in intervals.icu,
    // net als een aangepaste. Tot 2026-10-26 bleef hij staan tot iemand
    // "Opnieuw publiceren" klikte. Een concept gaat pas mee bij publiceren.
    if (plan.status === "approved" || plan.status === "published") {
      await pushWorkoutToIntervals(admin, created.id as string).catch(() => null);
    }

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Workout invoegen faalde.",
    };
  }
}

/**
 * Vervangt de inhoud van een geplande workout door die van een bibliotheek-
 * workout. De datum, het schema en de koppeling met intervals.icu blijven staan;
 * alleen wat er getraind wordt verandert. Zo hoeft de trainer een verkeerd
 * uitgevallen training niet te verwijderen en opnieuw in te plannen.
 */
export async function replaceWorkoutFromTemplate(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    if (!access.has("training.create_plans")) throw new Error("Geen rechten om workouts te wijzigen.");
    const workoutId = mustString(formData.get("workout_id"), "Workout");
    const templateId = mustString(formData.get("template_id"), "Bibliotheek-workout");

    const admin = createAdminClient();
    const [{ data: workout }, { data: template }] = await Promise.all([
      admin
        .from("training_workouts")
        .select("id, profile_id, plan_id, scheduled_at, intervals_event_id")
        .eq("id", workoutId)
        .maybeSingle(),
      admin
        .from("training_workout_templates")
        .select("title, description, duration_minutes, intensity, target_type, structure_json, test_type, method_label")
        .eq("id", templateId)
        .maybeSingle(),
    ]);
    if (!workout) throw new Error("Workout niet gevonden.");
    if (!template) throw new Error("Workout niet gevonden in de bibliotheek.");
    if (!access.has("training.manage_assignments") && !(await canCoach(admin, user.id, workout.profile_id))) {
      throw new Error("Geen trainer-toegang voor dit lid.");
    }

    const { error } = await admin
      .from("training_workouts")
      .update({
        title: template.title,
        description: template.description,
        duration_minutes: template.duration_minutes,
        intensity: template.intensity,
        target_type: template.target_type,
        structure_json: template.structure_json,
        // Ook als hij leeg is: vervang je een test door een gewone training, dan
        // hoort de uitslagvraag mee te verdwijnen.
        test_type: template.test_type ?? null,
        // Ook leeg: een gewone workout uit de bibliotheek haalt het label weg.
        method_label: methodLabelOf(template.method_label),
        publish_status: "pending",
        publish_error: null,
      })
      .eq("id", workoutId);
    if (error) throw new Error(error.message);

    if (workout.intervals_event_id || (await planIsRunning(admin, workout.plan_id))) {
      await pushWorkoutToIntervals(admin, workoutId).catch(() => null);
    }

    // Wordt de workout een test, dan verdringt hij wat er nog meer op die dag stond.
    if (template.test_type) {
      await clearDayForTest(admin, {
        profileId: workout.profile_id,
        planId: workout.plan_id,
        dayKey: String(workout.scheduled_at).slice(0, 10),
        keepWorkoutId: workoutId,
      }).catch(() => 0);
    }

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Workout vervangen faalde.",
    };
  }
}

/** Eigen workout bewaren in de bibliotheek. De standaardset blijft ongemoeid. */
export async function saveWorkoutTemplate(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    if (!access.has("training.create_plans")) throw new Error("Geen rechten om workouts te maken.");
    const form = mustString(formData.get("form"), "Trainingsvorm");
    if (!TRAINING_FORM_SLUGS.includes(form as (typeof TRAINING_FORM_SLUGS)[number])) {
      throw new Error("Ongeldige trainingsvorm.");
    }
    const intensity = optionalString(formData.get("intensity")) ?? "endurance";
    assertWorkoutIntensity(intensity);
    const blocks = blocksFromForm(formData, intensity);
    if (blocks.length === 0) throw new Error("Voeg minstens één blok toe.");

    const admin = createAdminClient();
    const { error } = await admin.from("training_workout_templates").insert({
      form,
      title: mustString(formData.get("title"), "Titel"),
      description: optionalString(formData.get("description")),
      duration_minutes: blocks.reduce((total, block) => total + block.durationMinutes, 0),
      intensity,
      target_type: optionalString(formData.get("target_type")) ?? "power",
      structure_json: blocks,
      is_standard: false,
      created_by: user.id,
    });
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Workout bewaren faalde.",
    };
  }
}

export async function deleteWorkoutTemplate(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    if (!access.has("training.create_plans")) throw new Error("Geen rechten om workouts te maken.");
    const templateId = mustString(formData.get("template_id"), "Workout");

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("training_workout_templates")
      .delete()
      .eq("id", templateId)
      .eq("created_by", user.id)
      .eq("is_standard", false)
      .select("id");
    if (error) throw new Error(error.message);
    if ((data ?? []).length === 0) {
      throw new Error("Alleen je eigen workouts kun je verwijderen.");
    }

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Workout verwijderen faalde.",
    };
  }
}

/** Het lopende schema van een lid: een basisplan dat nog niet is afgelopen. */
/**
 * Beschikbaarheid voor een week opslaan: minuten per weekdag. Een lege
 * `week_start` is het standaardpatroon, dat geldt voor elke week waarvoor niets
 * apart is ingevuld.
 *
 * Veranderde er niets, dan laten we het schema met rust — anders zou elk
 * openen-en-opslaan een AI-generatie kosten.
 */
export async function saveWeekAvailability(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();

    const weekRaw = optionalString(formData.get("week_start"));
    const weekStart = weekRaw ? mondayKey(weekRaw) : null;

    const minutesByDay: MinutesByDay = {};
    for (const day of WEEKDAY_SLUGS) {
      minutesByDay[day] = clampMinutes(formData.get(`minutes_${day}`));
    }

    // "*": strength_days bestaat pas na 0385.
    const { data: existing } = await admin
      .from("training_availability")
      .select("*")
      .eq("profile_id", user.id)
      .filter("week_start", weekStart ? "eq" : "is", weekStart ?? null)
      .maybeSingle();

    // Het weekoverzicht heeft geen krachtvinkjes. Dan blijven de krachtdagen
    // staan: die van de rij zelf, of voor een nieuwe weekrij die van de standaard.
    let strengthDays = strengthDaysFromForm(formData);
    if (formData.get("strength_fields") !== "1") {
      if (existing) {
        strengthDays = normalizeStrengthDays(existing.strength_days);
      } else if (weekStart) {
        const { data: standard } = await admin
          .from("training_availability")
          .select("*")
          .eq("profile_id", user.id)
          .is("week_start", null)
          .maybeSingle();
        strengthDays = normalizeStrengthDays(standard?.strength_days);
      }
    }

    const note = optionalString(formData.get("note"));
    const unchanged =
      existing != null &&
      (existing.note ?? null) === note &&
      JSON.stringify(normalizeMinutesByDay(existing.minutes_by_day)) ===
        JSON.stringify(minutesByDay) &&
      JSON.stringify(normalizeStrengthDays(existing.strength_days)) === JSON.stringify(strengthDays);

    // Niets gewijzigd: ook niet schrijven. De touch-trigger zou updated_at
    // anders vooruitzetten, en daar leest de dagelijkse cron aan af of er nog een
    // herziening nodig is — een lid dat twee keer op Opslaan drukt zou zo elke
    // nacht een generatie kosten. Wel het schema passend maken: dat kost niets en
    // vangt een schema dat nog van vóór deze regel is.
    if (unchanged) {
      await fitScheduleToAvailability(admin, user.id).catch(() => null);
      revalidatePath("/zwbeter-worden", "layout");
      return { ok: true as const, generationId: null };
    }

    // De kolom alleen schrijven als hij er is (0385) of als er iets is
    // aangevinkt; anders faalt opslaan zolang de migratie nog niet is toegepast.
    const hasStrengthColumn = existing != null && "strength_days" in existing;
    const values = {
      profile_id: user.id,
      week_start: weekStart,
      minutes_by_day: minutesByDay,
      ...(hasStrengthColumn || strengthDays.length > 0 ? { strength_days: strengthDays } : {}),
      note,
      updated_by: user.id,
    };
    const result = existing
      ? await admin.from("training_availability").update(values).eq("id", existing.id)
      : await admin
          .from("training_availability")
          .insert({ ...values, created_by: user.id });
    if (result.error) throw new Error(result.error.message);

    // Meteen, niet pas na de herziening: een dag zonder tijd is direct vrij.
    await fitScheduleToAvailability(admin, user.id).catch(() => null);
    revalidatePath("/zwbeter-worden", "layout");

    const replan = await requestReplan(
      admin,
      user.id,
      weekStart
        ? `Beschikbaarheid gewijzigd voor de week van ${weekStart}.`
        : "Standaard beschikbaarheid gewijzigd.",
    );
    return {
      ok: true as const,
      generationId: replan.started ? replan.generationId : null,
      replanScheduled: !replan.started && replan.reason === "scheduled",
    };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Beschikbaarheid opslaan faalde.",
    };
  }
}

/**
 * Een week terugzetten naar de standaardweek: de eigen rij weghalen. Een
 * ingevulde week gaat altijd voor de standaard, en dat zag je niet: Stijn zette
 * zijn standaardvrijdag op 0, maar deze week had nog een eigen rij met vrijdag
 * erin.
 */
export async function resetWeekAvailability(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const weekStart = mondayKey(mustString(formData.get("week_start"), "Week"));

    const { data: removed, error } = await admin
      .from("training_availability")
      .delete()
      .eq("profile_id", user.id)
      .eq("week_start", weekStart)
      .select("id");
    if (error) throw new Error(error.message);
    if ((removed ?? []).length === 0) return { ok: true as const, generationId: null };

    await fitScheduleToAvailability(admin, user.id).catch(() => null);
    revalidatePath("/zwbeter-worden", "layout");
    const replan = await requestReplan(
      admin,
      user.id,
      `De week van ${weekStart} volgt weer de standaard beschikbaarheid.`,
    );
    return {
      ok: true as const,
      generationId: replan.started ? replan.generationId : null,
      replanScheduled: !replan.started && replan.reason === "scheduled",
    };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Terugzetten faalde.",
    };
  }
}

/**
 * De duur van een geplande training zelf aanpassen. De kern blijft staan;
 * inrijden, uitrijden en duurblokken schuiven mee (resizeBlocks()).
 *
 * De gekozen duur gaat mee in member_duration_minutes (0297): een herziening
 * mag de training vervangen, maar de nieuwe van die dag krijgt deze duur. Tot
 * november 2026 werd de training hier origin 'member', een eigen rit, en kon
 * geen herziening hem daarna nog bijstellen. Een test heeft een vast protocol
 * en een clubevent een vaste lengte; die blijven zoals ze zijn.
 */
export async function setWorkoutDuration(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const workoutId = mustString(formData.get("workout_id"), "Training");
    const minutes = Math.round(optionalNumber(formData.get("duration_minutes")) ?? 0);
    if (minutes < 15 || minutes > 480) throw new Error("Kies een duur tussen 15 en 480 minuten.");

    const { data: workout } = await admin
      .from("training_workouts")
      .select(
        "id, profile_id, title, origin, status, superseded_at, test_type, intensity, structure_json, intervals_event_id",
      )
      .eq("id", workoutId)
      .maybeSingle();
    if (!workout || workout.profile_id !== user.id) {
      throw new Error("Deze training hoort niet bij jou.");
    }
    if (workout.status !== "planned" || workout.superseded_at) {
      throw new Error("Alleen een geplande training kun je aanpassen.");
    }
    if (workout.origin === "event" || workout.test_type) {
      throw new Error("Van een clubevent of test ligt de duur vast.");
    }

    const intensity = workout.intensity as WorkoutIntensity;
    const blocks = resizeBlocks(normalizeWorkoutBlocks(workout.structure_json, intensity), minutes);
    await writeWorkoutDuration(
      admin,
      {
        id: workoutId,
        title: (workout.title as string | null) ?? null,
        intervals_event_id: (workout.intervals_event_id as string | null) ?? null,
      },
      minutes,
      blocks,
    );
    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Duur aanpassen faalde.",
    };
  }
}

/**
 * Soorten rit die een lid zelf kan inplannen, met hun standaardintensiteit.
 * Clubritten en wedstrijden lopen via de kalender (EventChoice), niet hier.
 */
const RIDE_KINDS: Record<string, { title: string; intensity: WorkoutIntensity }> = {
  rit: { title: "Eigen rit", intensity: "endurance" },
  eigen: { title: "Eigen training", intensity: "endurance" },
};

const RIDE_EFFORTS: Record<string, WorkoutIntensity> = {
  rustig: "recovery",
  duur: "endurance",
  tempo: "tempo",
  zwaar: "threshold",
};

/**
 * Een geplakte Zwift-link bij een eigen rit: wat het formulier vooraf invult.
 * Alleen lezen; het event komt niet in de clubkalender.
 */
export async function lookupOwnRideZwift(
  link: string,
): Promise<{ ok: true; prefill: OwnRideZwiftPrefill } | { ok: false; error: string }> {
  try {
    await currentUser();
    const eventId = parseZwiftEventUrl(link);
    if (!eventId) return { ok: false, error: "Geen Zwift-eventlink." };
    const result = await fetchZwiftPublicEvent(eventId);
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, prefill: ownRidePrefillFromZwift(result.event) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Zwift-event ophalen faalde.",
    };
  }
}

/**
 * Het gekozen event in de spiegel van de Zwift-kalender zetten, zodat Vandaag
 * het als gekozen event toont (loadChosenZwiftEvents leest alleen de spiegel).
 * Best effort: de sync vult hem ook, en zonder rij blijft de link in het schema.
 * Een besloten event laat mapZwiftEventToRow bewust buiten de spiegel.
 */
async function mirrorZwiftEvent(
  admin: ReturnType<typeof createAdminClient>,
  raw: Parameters<typeof mapZwiftEventToRow>[0],
) {
  const row = mapZwiftEventToRow(raw);
  if (!row) return;
  const now = new Date().toISOString();
  await admin
    .from("zwift_events")
    .upsert({ ...row, last_seen_at: now, updated_at: now }, { onConflict: "event_id" });
}

/**
 * Een eigen rit of eigen training in het eigen schema zetten: een vast moment
 * waar de planner omheen werkt. Zonder bibliotheekworkout is het een vrij blok
 * zonder structuur — een afspraak, geen voorgeschreven training. Met een
 * template_id komt de workout uit de standaardbibliotheek, met zijn blokken;
 * is hij korter dan de gekozen duur, dan vult een duurblok de rest
 * (extend-workout.ts). Die vulling rekent de server zelf uit.
 *
 * Gaat via de service-role omdat RLS leden geen writes op training_workouts
 * toestaat; de eigendomscheck staat daarom hier.
 */
export async function planOwnRide(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();

    const date = mustString(formData.get("date"), "Datum");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Ongeldige datum.");
    const time = optionalString(formData.get("time")) ?? "09:00";

    const kind = RIDE_KINDS[optionalString(formData.get("kind")) ?? "rit"];
    if (!kind) throw new Error("Ongeldig soort rit.");
    const note = optionalString(formData.get("note"));
    const templateId = optionalString(formData.get("template_id"));
    // Een Zwift-link hoort alleen bij een eigen rit, niet bij een eigen training.
    const zwiftLink = kind === RIDE_KINDS.rit ? optionalString(formData.get("zwift_link")) : null;
    const zwiftEventId = zwiftLink ? parseZwiftEventUrl(zwiftLink) : null;
    if (zwiftLink && !zwiftEventId) throw new Error("Geen Zwift-eventlink.");
    // Alleen een event dat Zwift kent: anders wijst de link in het schema nergens heen.
    const zwiftEvent = zwiftEventId ? await fetchZwiftPublicEvent(zwiftEventId) : null;
    if (zwiftEvent && !zwiftEvent.ok) throw new Error(zwiftEvent.error);
    const durationMinutes = Math.round(optionalNumber(formData.get("duration_minutes")) ?? 0);

    const plan = await activeBasePlan(admin, user.id);
    if (!plan) {
      throw new Error("Je hebt nog geen lopend schema om een rit in te plannen.");
    }

    let workout: {
      title: string;
      description: string | null;
      duration_minutes: number;
      intensity: string;
      target_type: string;
      structure_json: unknown;
      method_label: string | null;
    };
    if (templateId && kind === RIDE_KINDS.eigen) {
      const { data } = await ownWorkoutTemplates(
        admin,
        "form, title, description, duration_minutes, intensity, target_type, structure_json, method_label",
      )
        .eq("id", templateId)
        .maybeSingle();
      const template = data as unknown as Record<string, unknown> | null;
      if (!template) throw new Error("Workout niet gevonden in de bibliotheek.");
      const templateMinutes = Number(template.duration_minutes);
      const intensity = String(template.intensity) as WorkoutIntensity;
      // Geen of een ongeldige duur: de workout houdt zijn eigen lengte.
      const extra =
        durationMinutes >= 15 && durationMinutes <= 480
          ? extraEnduranceMinutes(String(template.form), templateMinutes, durationMinutes)
          : 0;
      workout = {
        title: extra > 0 ? `${String(template.title)} + duur` : String(template.title),
        description: note ?? (template.description as string | null),
        duration_minutes: templateMinutes + extra,
        intensity,
        target_type: String(template.target_type),
        structure_json:
          extra > 0
            ? extendWithEndurance(normalizeWorkoutBlocks(template.structure_json, intensity), extra)
            : template.structure_json,
        method_label: methodLabelOf(template.method_label as string | null),
      };
    } else {
      if (durationMinutes < 15 || durationMinutes > 480) {
        throw new Error("Kies een duur tussen 15 en 480 minuten.");
      }
      const effort = RIDE_EFFORTS[optionalString(formData.get("effort")) ?? ""] ?? kind.intensity;
      const title = optionalString(formData.get("title"))?.slice(0, 120) ?? kind.title;
      workout = {
        title,
        description: note,
        duration_minutes: durationMinutes,
        intensity: effort,
        target_type: "free",
        structure_json: normalizeWorkoutBlocks(
          [{ label: title, durationMinutes, target: "", notes: note ?? "", intensity: effort }],
          effort,
        ),
        method_label: null,
      };
    }

    const title = workout.title;
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 48);
    const { data: created, error } = await admin
      .from("training_workouts")
      .insert({
        ...workout,
        plan_id: plan.id,
        profile_id: user.id,
        trainer_id: plan.trainer_id,
        scheduled_at: `${date}T${time}:00+01:00`,
        origin: "member",
        publish_status: "pending",
        intervals_external_id: `zwb-${plan.id}-${date}-${slug}`,
        zwift_event_id: zwiftEventId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    // Zelfde reden als bij een clubevent: dit blok hangt aan het lopende
    // basisplan, en de herziening hierna publiceert een nieuw afgeleid plan.
    // Zonder deze push blijft de rit op 'pending' en haalt hij intervals.icu
    // nooit.
    await pushWorkoutToIntervals(admin, created.id).catch(() => null);
    if (zwiftEvent?.ok && zwiftEvent.raw) {
      await mirrorZwiftEvent(admin, zwiftEvent.raw).catch(() => null);
    }

    revalidatePath("/zwbeter-worden", "layout");
    const replan = await requestReplan(admin, user.id, `${title} ingepland op ${date}.`);
    return {
      ok: true as const,
      generationId: replan.started ? replan.generationId : null,
      replanScheduled: !replan.started && replan.reason === "scheduled",
    };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Rit inplannen faalde.",
    };
  }
}

/**
 * Een warming-up uit de bibliotheek bij een geplande race zetten. origin
 * 'member', zodat hij een herziening overleeft, en meteen naar intervals.icu.
 * Zonder herziening: een warming-up verandert niets aan de rest van de week.
 */
export async function planRaceWarmup(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const raceId = mustString(formData.get("race_workout_id"), "Race");
    const templateId = mustString(formData.get("template_id"), "Warming-up");

    const [{ data: race }, { data: template }] = await Promise.all([
      admin
        .from("training_workouts")
        .select("id, plan_id, profile_id, trainer_id, scheduled_at, intensity, status, superseded_at")
        .eq("id", raceId)
        .maybeSingle(),
      admin
        .from("training_workout_templates")
        .select("title, description, duration_minutes, intensity, target_type, structure_json")
        .eq("id", templateId)
        .eq("form", "warmup")
        .eq("is_standard", true)
        .maybeSingle(),
    ]);
    if (!race || race.profile_id !== user.id) throw new Error("Deze race hoort niet bij jou.");
    if (!isUpcomingRace(race, amsterdamDayKey(new Date()))) {
      throw new Error("Een warming-up kan alleen bij een geplande race.");
    }
    if (!template) throw new Error("Warming-up niet gevonden.");

    // Eén warming-up per race: een nieuwe keuze vervangt de vorige.
    await removeRaceWarmup(admin, user.id, race.id);

    const { data: created, error } = await admin
      .from("training_workouts")
      .insert({
        plan_id: race.plan_id,
        profile_id: user.id,
        trainer_id: race.trainer_id,
        scheduled_at: warmupStart(race.scheduled_at, template.duration_minutes),
        title: template.title,
        description: template.description,
        duration_minutes: template.duration_minutes,
        intensity: template.intensity,
        target_type: template.target_type,
        structure_json: template.structure_json,
        origin: "member",
        publish_status: "pending",
        intervals_external_id: raceWarmupExternalId(race.id),
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    await pushWorkoutToIntervals(admin, created.id).catch(() => null);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Warming-up klaarzetten faalde.",
    };
  }
}

/**
 * Een FTP-test inplannen. Dezelfde vorm als een eigen rit — origin 'member', dus
 * een afspraak die elke herziening overleeft — maar met een vast protocol en een
 * test_type, zodat we er later de uitslag bij kunnen vragen.
 *
 * Dit is trainerswerk: wánneer je test hoort bij de opbouw van het schema, niet
 * bij de dag zelf. Het lid vult na afloop alleen de uitslag in.
 */
export async function planFtpTest(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    const admin = createAdminClient();
    const athleteId = mustString(formData.get("athlete_id"), "Lid");

    if (
      !access.has("training.manage_assignments") &&
      !(await canCoach(admin, user.id, athleteId))
    ) {
      throw new Error("Geen trainer-toegang voor dit lid.");
    }

    const date = mustString(formData.get("date"), "Datum");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Ongeldige datum.");
    const testType = asFtpTestType(formData.get("test_type"));
    if (!testType) throw new Error("Kies een testvorm.");

    const plan = await activeBasePlan(admin, athleteId);
    if (!plan) {
      throw new Error("Dit lid heeft geen lopend schema om een test in te plannen.");
    }

    // Twee tests naast elkaar leveren twee uitslagen voor dezelfde FTP op, en de
    // tweede zou de eerste stilletjes overschrijven.
    const { data: existing } = await admin
      .from("training_workouts")
      .select("scheduled_at")
      .eq("profile_id", athleteId)
      .not("test_type", "is", null)
      .eq("status", "planned")
      .is("superseded_at", null)
      .gte("scheduled_at", `${amsterdamDayKey()}T00:00:00`)
      .limit(1)
      .maybeSingle();
    if (existing) {
      throw new Error(
        `Er staat al een FTP-test gepland op ${String(existing.scheduled_at).slice(0, 10)}.`,
      );
    }

    const workoutId = await insertFtpTestWorkout(admin, {
      planId: plan.id,
      profileId: athleteId,
      trainerId: plan.trainer_id ?? user.id,
      date,
      type: testType,
    });

    // De training die al op die dag stond gaat er meteen af, niet pas bij de
    // herziening hieronder: die kan worden overgeslagen of blijven hangen.
    await clearDayForTest(admin, {
      profileId: athleteId,
      planId: plan.id,
      dayKey: date,
      keepWorkoutId: workoutId,
    }).catch(() => 0);

    // Zelfde reden als bij een eigen rit: zonder deze push blijft het blok op
    // 'pending' staan en haalt het intervals.icu nooit.
    await pushWorkoutToIntervals(admin, workoutId).catch(() => null);

    revalidatePath("/zwbeter-worden", "layout");
    const replan = await requestReplan(
      admin,
      athleteId,
      `${FTP_TEST_LABELS[testType]} ingepland op ${date}.`,
    );
    return {
      ok: true as const,
      generationId: replan.started ? replan.generationId : null,
      replanScheduled: !replan.started && replan.reason === "scheduled",
    };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "FTP-test inplannen faalde.",
    };
  }
}

/**
 * Wat de test volgens intervals.icu heeft opgeleverd: de beste minuut van die
 * dag bij een ramptest, de beste twintig minuten bij de 20-minutentest. Dat
 * vult het invulveld voor; het lid kan het overschrijven. Zonder koppeling, of
 * zonder vermogen op die dag, komt er niets terug en vult het lid zelf in.
 */
export async function suggestFtpTestResult(input: {
  testedOn: string;
  testType: string;
}): Promise<{ watts: number | null }> {
  try {
    const { user } = await currentUser();
    const testType = asFtpTestType(input.testType);
    if (!testType || !/^\d{4}-\d{2}-\d{2}$/.test(input.testedOn)) return { watts: null };

    const admin = createAdminClient();
    const { data: conn } = await admin
      .from("intervals_connections")
      .select("api_key, athlete_id")
      .eq("profile_id", user.id)
      .maybeSingle();
    if (!conn?.api_key || !conn.athlete_id) return { watts: null };

    const points = await fetchIntervalsDayPowerCurve(conn.api_key, conn.athlete_id, input.testedOn);
    const watts = wattsAtDuration(points, FTP_TEST_RESULT_SECONDS[testType]);
    return { watts: watts && watts > 0 ? Math.round(watts) : null };
  } catch {
    return { watts: null };
  }
}

/**
 * De uitslag van een test vastleggen. Dit is de stap waar het om draait: de
 * meting gaat de historie in én wordt de nieuwe FTP van het profiel, waarna een
 * herziening de wattages van de resterende weken op dat getal zet.
 *
 * Zonder workout_id is het een losse test, buiten het schema om gereden.
 */
export async function saveFtpTestResult(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();

    const testType = asFtpTestType(formData.get("test_type"));
    if (!testType) throw new Error("Kies een testvorm.");
    const testedOn = mustString(formData.get("tested_on"), "Datum");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(testedOn)) throw new Error("Ongeldige datum.");
    if (testedOn > amsterdamDayKey()) {
      throw new Error("Een test in de toekomst kun je nog niet invullen.");
    }
    const resultWatts = optionalNumber(formData.get("result_watts"));
    if (resultWatts == null || resultWatts < 50 || resultWatts > 999) {
      throw new Error("Vul een vermogen tussen 50 en 999 watt in.");
    }

    const workoutId = optionalString(formData.get("workout_id"));
    if (workoutId) {
      const { data: workout } = await admin
        .from("training_workouts")
        .select("id, profile_id, test_type")
        .eq("id", workoutId)
        .maybeSingle();
      if (!workout || workout.profile_id !== user.id || !workout.test_type) {
        throw new Error("Deze test hoort niet bij jou.");
      }
    }

    const { ftpWatts, previousFtpWatts } = await recordFtpTest(admin, {
      profileId: user.id,
      workoutId,
      testedOn,
      testType,
      resultWatts,
      note: optionalString(formData.get("note")),
      actorId: user.id,
    });

    if (workoutId) {
      await admin
        .from("training_workouts")
        .update({ status: "completed" })
        .eq("id", workoutId)
        .eq("profile_id", user.id);
    }

    revalidatePath("/zwbeter-worden", "layout");
    revalidatePath("/profiel");
    const replan = await requestReplan(
      admin,
      user.id,
      `FTP bijgewerkt naar ${ftpWatts} W na een ${FTP_TEST_LABELS[testType].toLowerCase()}.`,
    );
    // De CP die intervals.icu op de hele curve heeft gefit; de eFTP staat
    // alleen in intervals.icu zelf en komt op Vermogen erbij.
    const { data: sportSettings } = await admin
      .from("profile_sport_settings")
      .select("cp_watts")
      .eq("profile_id", user.id)
      .maybeSingle();
    const check = ftpCheck({
      ftpWatts,
      testedOn,
      todayKey: amsterdamDayKey(),
      cpWatts: sportSettings?.cp_watts == null ? null : Number(sportSettings.cp_watts),
      eftpWatts: null,
    });
    return {
      ok: true as const,
      ftpWatts,
      previousFtpWatts,
      sameAsBefore: ftpChange(ftpWatts, previousFtpWatts)?.same ?? false,
      deviationPct: check ? Math.round(check.deviation * 100) : null,
      generationId: replan.started ? replan.generationId : null,
      replanScheduled: !replan.started && replan.reason === "scheduled",
    };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Uitslag opslaan faalde.",
    };
  }
}

/**
 * Een uitslag corrigeren. Het vermogen wordt met de hand ingetypt, dus een
 * verkeerd getal komt voor — en het werkt door in de FTP waar elk wattage in het
 * schema aan hangt. Zonder correctie zou het lid alleen een nieuwe test kunnen
 * doen om er vanaf te komen.
 */
export async function correctFtpTestResult(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();

    const testId = mustString(formData.get("test_id"), "Test");
    const testType = asFtpTestType(formData.get("test_type"));
    if (!testType) throw new Error("Kies een testvorm.");
    const testedOn = mustString(formData.get("tested_on"), "Datum");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(testedOn)) throw new Error("Ongeldige datum.");
    const resultWatts = optionalNumber(formData.get("result_watts"));
    if (resultWatts == null || resultWatts < 50 || resultWatts > 999) {
      throw new Error("Vul een vermogen tussen 50 en 999 watt in.");
    }

    const change = await updateFtpTest(admin, {
      testId,
      profileId: user.id,
      testedOn,
      testType,
      resultWatts,
    });

    revalidatePath("/zwbeter-worden", "layout");
    revalidatePath("/profiel");
    return { ...change, ok: true as const, ...(await replanAfterFtpChange(admin, user.id, change)) };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Uitslag aanpassen faalde.",
    };
  }
}

/** Een uitslag die er helemaal niet had moeten staan weghalen. */
export async function removeFtpTestResult(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const testId = mustString(formData.get("test_id"), "Test");

    const change = await deleteFtpTest(admin, { testId, profileId: user.id });

    revalidatePath("/zwbeter-worden", "layout");
    revalidatePath("/profiel");
    return { ...change, ok: true as const, ...(await replanAfterFtpChange(admin, user.id, change)) };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Uitslag verwijderen faalde.",
    };
  }
}

/**
 * Alleen herzien als de FTP van het profiel daadwerkelijk is verschoven: een
 * correctie in de datum van een oude test verandert geen enkel wattage, en een
 * generatie kost geld.
 */
async function replanAfterFtpChange(
  admin: ReturnType<typeof createAdminClient>,
  profileId: string,
  change: { profileChanged: boolean; profileFtpWatts: number | null },
) {
  if (!change.profileChanged) return { generationId: null, replanScheduled: false };
  const replan = await requestReplan(
    admin,
    profileId,
    `FTP gecorrigeerd naar ${change.profileFtpWatts} W.`,
  );
  return {
    generationId: replan.started ? replan.generationId : null,
    replanScheduled: !replan.started && replan.reason === "scheduled",
  };
}

/**
 * Meedoen aan een clubevent: je antwoord vastleggen én het event als vast blok
 * in je schema zetten. Daarna past een herziening de week eromheen aan, zodat er
 * geen zware sessie vlak voor of na komt te staan.
 *
 * Alleen een 'ja' zet iets in het schema. Voorheen kreeg de planner elk event
 * mee en plande hij sessies voor ritten waar het lid niet heen ging.
 */
export async function acceptClubEvent(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const eventId = mustString(formData.get("event_id"), "Event");

    const { data: event } = await admin
      .from("events")
      .select("id, title")
      .eq("id", eventId)
      .maybeSingle();
    if (!event) throw new Error("Event niet gevonden.");

    const { error: rsvpError } = await admin.from("event_rsvps").upsert(
      { event_id: eventId, profile_id: user.id, status: "yes", updated_at: new Date().toISOString() },
      { onConflict: "event_id,profile_id" },
    );
    if (rsvpError) throw new Error(rsvpError.message);

    const { inserted, pushed } = await syncEventWorkout(admin, user.id, eventId, "yes");

    revalidatePath("/zwbeter-worden", "layout");
    revalidatePath("/kalender");
    if (!inserted) {
      // Stond al in je schema. Was hij alleen nog niet doorgezet, dan is dat nu
      // alsnog gebeurd en hoeft het schema er niet omheen herzien te worden.
      return {
        ok: true as const,
        generationId: null,
        message: pushed
          ? "Doorgezet naar intervals.icu."
          : "Je aanmelding is genoteerd.",
      };
    }

    const replan = await requestReplan(admin, user.id, `${event.title} toegezegd; schema eromheen.`);
    return {
      ok: true as const,
      generationId: replan.started ? replan.generationId : null,
      replanScheduled: !replan.started && replan.reason === "scheduled",
      message: pushed
        ? "In je schema gezet en doorgezet naar intervals.icu."
        : "In je schema gezet.",
    };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Aanmelden faalde.",
    };
  }
}

/** Niet meedoen: antwoord vastleggen en het blok weer uit het schema halen. */
export async function declineClubEvent(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const eventId = mustString(formData.get("event_id"), "Event");

    const { error: rsvpError } = await admin.from("event_rsvps").upsert(
      { event_id: eventId, profile_id: user.id, status: "no", updated_at: new Date().toISOString() },
      { onConflict: "event_id,profile_id" },
    );
    if (rsvpError) throw new Error(rsvpError.message);

    const { removed } = await syncEventWorkout(admin, user.id, eventId, "no");

    revalidatePath("/zwbeter-worden", "layout");
    revalidatePath("/kalender");

    // Stond het event in je schema, dan valt er nu een dag vrij. Zonder
    // herziening blijft dat een gat: de planner had die dag om het event heen
    // gepland en niemand vult hem opnieuw in.
    if (!removed) return { ok: true as const, generationId: null };

    const { data: event } = await admin
      .from("events")
      .select("title")
      .eq("id", eventId)
      .maybeSingle();
    const replan = await requestReplan(
      admin,
      user.id,
      `${event?.title ?? "Clubevent"} afgezegd; die dag opnieuw ingevuld.`,
    );
    return {
      ok: true as const,
      generationId: replan.started ? replan.generationId : null,
      replanScheduled: !replan.started && replan.reason === "scheduled",
    };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Afmelden faalde.",
    };
  }
}

/**
 * Een geplande training uit je eigen schema halen.
 *
 * Een eigen rit verdwijnt helemaal en het schema wordt eromheen herzien. Een
 * voorgestelde training (AI, trainer, test) wordt 'skipped', net als een
 * rustdag: zichtbaar blijft wat er stond, en insertPlanWorkouts() vult die dag
 * bij een volgende herziening niet opnieuw. Daar hoort geen herziening bij; die
 * kost een generatie en zou de training alleen ergens anders neerzetten.
 *
 * Tot september 2026 kon alleen een eigen rit weg. Een toegezegd clubevent zeg
 * je nog steeds af bij de events, zodat je antwoord en je schema gelijk lopen.
 */
export async function removePlannedWorkout(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const workoutId = mustString(formData.get("workout_id"), "Training");

    const { data: workout } = await admin
      .from("training_workouts")
      .select(
        "id, profile_id, origin, status, superseded_at, intervals_event_id, intervals_external_id, scheduled_at",
      )
      .eq("id", workoutId)
      .maybeSingle();
    if (!workout || workout.profile_id !== user.id) {
      throw new Error("Deze training hoort niet bij jou.");
    }
    if (workout.origin === "event") {
      throw new Error("Een clubevent zeg je af bij de events.");
    }
    if (workout.status !== "planned" || workout.superseded_at) {
      throw new Error("Alleen een geplande training kun je verwijderen.");
    }

    if (workout.intervals_event_id) {
      const { data: conn } = await admin
        .from("intervals_connections")
        .select("api_key, athlete_id")
        .eq("profile_id", user.id)
        .maybeSingle();
      if (conn?.api_key && conn.athlete_id) {
        await deleteIntervalsWorkoutEvent(
          conn.api_key,
          conn.athlete_id,
          workout.intervals_event_id,
        ).catch(() => null);
      }
    }

    if (workout.origin !== "member") {
      const { error } = await admin
        .from("training_workouts")
        .update({ status: "skipped", intervals_event_id: null, publish_status: "pending" })
        .eq("id", workoutId);
      if (error) throw new Error(error.message);
      revalidatePath("/zwbeter-worden", "layout");
      return { ok: true as const, generationId: null };
    }

    const { error } = await admin.from("training_workouts").delete().eq("id", workoutId);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    // Een warming-up hoorde bij een race; de week verandert er niet door.
    if (warmupRaceId(workout)) return { ok: true as const, generationId: null };
    const replan = await requestReplan(
      admin,
      user.id,
      `Ingeplande rit van ${String(workout.scheduled_at).slice(0, 10)} vervallen.`,
    );
    return {
      ok: true as const,
      generationId: replan.started ? replan.generationId : null,
      replanScheduled: !replan.started && replan.reason === "scheduled",
    };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Training verwijderen faalde.",
    };
  }
}

/**
 * Een voorstel uit de dagelijkse bijstelling toepassen: goedkeuren en meteen
 * publiceren, zodat het lid er één handeling aan heeft.
 */
export async function applyAdaptationProposal(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    const admin = createAdminClient();
    const planId = mustString(formData.get("plan_id"), "Voorstel");

    const { data: plan } = await admin
      .from("training_plans")
      .select("id, profile_id, parent_plan_id, status")
      .eq("id", planId)
      .maybeSingle();
    if (!plan) throw new Error("Voorstel niet gevonden.");
    if (!plan.parent_plan_id) throw new Error("Dit is geen voorstel.");
    // Een renner mag zijn eigen afgeleide plan beheren, ook zonder trainersrol.
    if (
      plan.profile_id !== user.id &&
      !access.has("training.manage_assignments") &&
      !(await canCoach(admin, user.id, plan.profile_id))
    ) {
      throw new Error("Geen toegang tot dit voorstel.");
    }

    const { connected, failed } = await pushPlanWorkoutsToIntervals(
      admin,
      planId,
      plan.profile_id,
    );
    if (!connected) throw new Error("Koppel eerst intervals.icu.");
    if (failed > 0) throw new Error("Niet alle workouts konden worden doorgezet.");

    const now = new Date().toISOString();
    const { error } = await admin
      .from("training_plans")
      .update({
        status: "published",
        approved_by: user.id,
        approved_at: now,
        published_by: user.id,
        published_at: now,
      })
      .eq("id", planId);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Voorstel toepassen faalde.",
    };
  }
}

/** Voorstel wegklikken: het schema blijft zoals het was. */
export async function dismissAdaptationProposal(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    const admin = createAdminClient();
    const planId = mustString(formData.get("plan_id"), "Voorstel");

    const { data: plan } = await admin
      .from("training_plans")
      .select("id, profile_id, parent_plan_id")
      .eq("id", planId)
      .maybeSingle();
    if (!plan) throw new Error("Voorstel niet gevonden.");
    if (!plan.parent_plan_id) throw new Error("Dit is geen voorstel.");
    if (
      plan.profile_id !== user.id &&
      !access.has("training.manage_assignments") &&
      !(await canCoach(admin, user.id, plan.profile_id))
    ) {
      throw new Error("Geen toegang tot dit voorstel.");
    }

    const { error } = await admin
      .from("training_plans")
      .update({ status: "archived" })
      .eq("id", planId);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Voorstel wegklikken faalde.",
    };
  }
}

/**
 * Het lid hangt een rit aan een andere training, aan een training die als gemist
 * staat, of aan geen enkele training. Zie relinkRide.
 */
export async function relinkRideAction(formData: FormData) {
  try {
    const { user } = await currentUser();
    const activityId = mustString(formData.get("activity_id"), "Rit");
    const workoutId = mustString(formData.get("workout_id"), "Training");
    const admin = createAdminClient();
    const result = await relinkRide(admin, {
      profileId: user.id,
      activityId,
      toWorkoutId: workoutId === NO_WORKOUT ? null : workoutId,
    });
    if (!result.ok) throw new Error(result.error);
    revalidatePath("/zwbeter-worden", "layout");
    // Nog niet bevestigd: meteen naar het bevestigscherm voor RPE en gevoel.
    return {
      ok: true as const,
      reviewWorkoutId: result.workoutId && result.needsReview ? result.workoutId : null,
    };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Koppelen faalde.",
    };
  }
}

/**
 * Het lid zet een rit bij een andere rit van dezelfde dag, of haalt hem er weer
 * af (`parent_id` leeg). Zie joinRide en splitRide.
 */
export async function joinRideAction(formData: FormData) {
  try {
    const { user } = await currentUser();
    const activityId = mustString(formData.get("activity_id"), "Rit");
    const parentId = optionalString(formData.get("parent_id"));
    const admin = createAdminClient();
    const result = parentId
      ? await joinRide(admin, { profileId: user.id, activityId, parentId })
      : await splitRide(admin, { profileId: user.id, activityId });
    if (!result.ok) throw new Error(result.error);
    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Samenvoegen faalde.",
    };
  }
}

/**
 * RPE bij een rit zonder training. Leeg wist hem. Hangt de rit aan een training,
 * dan hoort de RPE in de rapportage en niet hier.
 */
export async function saveRideRpeAction(formData: FormData) {
  try {
    const { user } = await currentUser();
    const activityId = mustString(formData.get("activity_id"), "Rit");
    const rpe = clampRpe(optionalNumber(formData.get("athlete_rpe")));
    const admin = createAdminClient();
    const { error } = await writeRideRpe(admin, user.id, activityId, rpe);
    if (error) throw new Error(error);
    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Opslaan faalde.",
    };
  }
}

/**
 * Het lid bevestigt een afgeronde workout: RPE, gevoel en opmerking erbij, en
 * daarna gaat het naar de trainer. athlete_confirmed_at is het signaal waarop de
 * beoordelingsrij van de trainer filtert.
 */
export async function confirmWorkoutReview(formData: FormData) {
  try {
    const { user } = await currentUser();
    const workoutId = mustString(formData.get("workout_id"), "Workout");
    const admin = createAdminClient();
    const { data: workout } = await admin
      .from("training_workouts")
      .select("id, profile_id, trainer_id, title, intervals_event_id")
      .eq("id", workoutId)
      .single();
    if (!workout) throw new Error("Workout niet gevonden.");
    if (workout.profile_id !== user.id) {
      throw new Error("Alleen de renner kan deze training bevestigen.");
    }

    const rpe = optionalNumber(formData.get("athlete_rpe"));
    const feel = optionalFeel(formData.get("athlete_feel"));
    const athleteReport = optionalString(formData.get("athlete_report"));
    const athleteRpe = rpe ? Math.max(1, Math.min(10, Math.round(rpe))) : null;
    const confirmedAt = new Date().toISOString();

    // Het lid zegt dat de rit een andere training was, bijvoorbeeld die van
    // gisteren, of helemaal geen training. Dan verhuist de rit met wat het lid
    // invulde naar die training, of wordt hij losgekoppeld.
    const riddenWorkoutId = optionalString(formData.get("ridden_workout_id"));
    let reviewed: { trainerId: string | null; title: string; metricsJson: unknown; workoutId: string };
    if (riddenWorkoutId && riddenWorkoutId !== workoutId) {
      const { data: current } = await admin
        .from("training_workout_reports")
        .select("paired_activity_id")
        .eq("workout_id", workoutId)
        .eq("profile_id", user.id)
        .maybeSingle();
      if (!current?.paired_activity_id) throw new Error("Er hangt geen rit aan deze training.");
      const moved = await relinkRide(admin, {
        profileId: user.id,
        activityId: String(current.paired_activity_id),
        toWorkoutId: riddenWorkoutId === NO_WORKOUT ? null : riddenWorkoutId,
        review: { rpe: athleteRpe, feel, report: athleteReport, confirmedAt },
      });
      if (!moved.ok) throw new Error(moved.error);
      if (!moved.workoutId) {
        revalidatePath("/zwbeter-worden", "layout");
        return { ok: true as const };
      }
      reviewed = {
        trainerId: moved.trainerId,
        title: moved.title ?? workout.title,
        metricsJson: moved.metricsJson,
        workoutId: moved.workoutId,
      };
    } else {
      const { data: report, error } = await admin
        .from("training_workout_reports")
        .update({
          athlete_rpe: athleteRpe,
          athlete_feel: feel,
          athlete_report: athleteReport,
          athlete_confirmed_at: confirmedAt,
          updated_by: user.id,
        })
        .eq("workout_id", workoutId)
        .eq("profile_id", user.id)
        .select("metrics_json")
        .maybeSingle();
      if (error) throw new Error(error.message);
      // Geen rij geraakt is geen succes: dan is er niets bevestigd.
      if (!report) throw new Error("Rapportage niet gevonden.");
      reviewed = {
        trainerId: workout.trainer_id,
        title: workout.title,
        metricsJson: report.metrics_json,
        workoutId,
      };
    }

    if (reviewed.trainerId && reviewed.trainerId !== user.id) {
      const { data: athlete } = await admin
        .from("profiles")
        .select("display_name")
        .eq("id", user.id)
        .maybeSingle();
      const name = athlete?.display_name ?? "Een lid";
      await sendNotificationToMembers(
        "on_workout_review",
        {
          // De kern in het bericht zelf: zo ziet de trainer op zijn
          // vergrendelscherm al of er iets aan de hand is.
          title: `${name} · ${reviewed.title}`,
          body: reviewNotificationBody(reviewed.metricsJson, rpe, feel),
          url: `/zwbeter-worden/trainer?athlete=${user.id}`,
          tag: `workout-reviewed-${reviewed.workoutId}`,
        },
        { profileIds: [reviewed.trainerId] },
      ).catch(() => null);
    }

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Bevestigen faalde.",
    };
  }
}

/**
 * De trainer sluit de lus: feedback erbij en goedkeuren, of markeren dat het
 * schema wordt aangepast. Daarmee verdwijnt de workout uit de beoordelingsrij.
 */
export async function reviewWorkoutAsTrainer(formData: FormData) {
  try {
    const { user, access } = await currentUser();
    if (!access.has("training.create_plans")) throw new Error("Geen rechten om te beoordelen.");
    const workoutId = mustString(formData.get("workout_id"), "Workout");
    const status = optionalString(formData.get("trainer_status")) ?? "approved";
    if (!["approved", "adjusted"].includes(status)) throw new Error("Ongeldige status.");

    const admin = createAdminClient();
    const { data: workout } = await admin
      .from("training_workouts")
      .select("id, profile_id, trainer_id, title, intervals_event_id")
      .eq("id", workoutId)
      .single();
    if (!workout) throw new Error("Workout niet gevonden.");
    if (!access.has("training.manage_assignments") && !(await canCoach(admin, user.id, workout.profile_id))) {
      throw new Error("Geen trainer-toegang voor dit lid.");
    }

    const feedback = optionalString(formData.get("trainer_feedback"));
    const { error } = await admin.from("training_workout_reports").upsert(
      {
        workout_id: workoutId,
        profile_id: workout.profile_id,
        trainer_id: user.id,
        trainer_feedback: feedback,
        trainer_reviewed_at: new Date().toISOString(),
        trainer_status: status,
        intervals_event_id: workout.intervals_event_id,
        created_by: user.id,
        updated_by: user.id,
      },
      { onConflict: "workout_id,profile_id" },
    );
    if (error) throw new Error(error.message);

    // Alleen berichten als er ook iets te lezen valt; een stille goedkeuring
    // hoeft geen pushbericht.
    if (feedback) {
      await sendNotificationToMembers(
        "on_workout_review",
        {
          title: "Feedback van je trainer",
          body: `Je trainer reageerde op ${workout.title}.`,
          url: "/zwbeter-worden/schema",
          tag: `workout-feedback-${workoutId}`,
        },
        { profileIds: [workout.profile_id] },
      ).catch(() => null);
    }

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Beoordelen faalde.",
    };
  }
}

/**
 * Het lid kiest een Zwift-event bij een geplande training, of klikt de
 * voorstellen weg.
 *
 * Kiezen is een notitie, geen herplanning: de duur van de training blijft staan
 * en er gaat niets naar intervals.icu. Wie het event korter of langer wil hebben
 * dan wat er gepland stond, past de duur aan met de bestaande schuifknop. Een
 * voorstel dat het schema zelf gaat verbouwen is een ander soort beslissing, en
 * die hoort niet achter een knop met twee regels tekst.
 */
async function ownedPlannedWorkout(workoutId: string) {
  const { user, access } = await currentUser();
  const admin = createAdminClient();

  const { data: workout } = await admin
    .from("training_workouts")
    .select("id, profile_id, status, superseded_at")
    .eq("id", workoutId)
    .maybeSingle();
  if (!workout) throw new Error("Training niet gevonden.");
  if (workout.superseded_at) throw new Error("Deze training is vervangen.");
  if (workout.status !== "planned") throw new Error("Deze training staat niet meer gepland.");
  if (
    workout.profile_id !== user.id &&
    !access.has("training.manage_assignments") &&
    !(await canCoach(admin, user.id, workout.profile_id))
  ) {
    throw new Error("Geen toegang tot deze training.");
  }

  return { admin, workoutId: workout.id as string };
}

export async function chooseZwiftEvent(formData: FormData) {
  try {
    const { admin, workoutId } = await ownedPlannedWorkout(
      mustString(formData.get("workout_id"), "Training"),
    );
    const eventId = Number(mustString(formData.get("event_id"), "Event"));
    if (!Number.isSafeInteger(eventId) || eventId <= 0) throw new Error("Ongeldig event.");

    const { error } = await admin
      .from("training_workouts")
      .update({ zwift_event_id: eventId })
      .eq("id", workoutId);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Event kiezen faalde.",
    };
  }
}

/** Terug naar de voorstellen: de keuze intrekken is geen nieuwe beslissing. */
export async function clearZwiftEvent(formData: FormData) {
  try {
    const { admin, workoutId } = await ownedPlannedWorkout(
      mustString(formData.get("workout_id"), "Training"),
    );

    const { error } = await admin
      .from("training_workouts")
      .update({ zwift_event_id: null, zwift_suggestions_dismissed_at: null })
      .eq("id", workoutId);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Keuze intrekken faalde.",
    };
  }
}

export async function dismissZwiftSuggestions(formData: FormData) {
  try {
    const { admin, workoutId } = await ownedPlannedWorkout(
      mustString(formData.get("workout_id"), "Training"),
    );

    const { error } = await admin
      .from("training_workouts")
      .update({ zwift_suggestions_dismissed_at: new Date().toISOString() })
      .eq("id", workoutId);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Voorstellen wegklikken faalde.",
    };
  }
}

/**
 * Een rondje laten maken bij een geplande buitentraining.
 *
 * Waarom dit een knop is en niet iets dat vanzelf gebeurt zoals bij de
 * Zwift-voorstellen: elk voorstel kost een call naar een externe routeplanner.
 * Dat mag niet bij elke keer dat iemand zijn schema opent -- niet voor onze
 * laadtijd, en niet voor de gratis dienst die we gebruiken. Het lid vraagt
 * erom, en daarna staat het er.
 */
export async function generateOutdoorRoutesAction(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const workoutId = mustString(formData.get("workout_id"), "Training");

    const { data: workout } = await admin
      .from("training_workouts")
      .select("id, profile_id, scheduled_at, duration_minutes, intensity, status, superseded_at")
      .eq("id", workoutId)
      .maybeSingle();
    if (!workout) throw new Error("Training niet gevonden.");
    if (workout.superseded_at || workout.status !== "planned") {
      throw new Error("Deze training staat niet meer gepland.");
    }
    // Strenger dan de andere trainingsacties, en met opzet: een rondje vertrekt
    // van het vertrekpunt van het lid. Dat is de meest privacygevoelige gegevens
    // die dit platform bewaart, en geen trainer of beheerder hoort ermee te
    // kunnen rekenen -- ook niet indirect. Zie migratie 0173.
    if (workout.profile_id !== user.id) {
      throw new Error("Alleen het lid zelf kan hier een rondje laten maken.");
    }

    const startPoints = await loadStartPoints(admin, workout.profile_id);
    if (startPoints.length === 0) {
      throw new Error("Zet eerst een vertrekpunt op je profiel.");
    }
    const requested = optionalString(formData.get("start_point_id"));
    const startPoint =
      startPoints.find((point) => point.id === requested) ?? startPoints[0];

    const { data: profile } = await admin
      .from("profiles")
      .select("ftp_watts, weight_kg")
      .eq("id", workout.profile_id)
      .maybeSingle();

    const result = await generateOutdoorRoutes(admin, {
      workoutId: workout.id,
      profileId: workout.profile_id,
      startPoint,
      session: {
        scheduledAt: workout.scheduled_at,
        durationMinutes: workout.duration_minutes,
        intensity: workout.intensity as WorkoutIntensity,
      },
      athlete: {
        ftpWatts: profile?.ftp_watts == null ? null : Number(profile.ftp_watts),
        weightKg: profile?.weight_kg == null ? null : Number(profile.weight_kg),
      },
    });
    if (!result.ok) throw new Error(result.error);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const, message: `${result.saved} route(s) voorgesteld.` };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Routes voorstellen faalde.",
    };
  }
}

/** Het lid kiest één van de voorgestelde rondjes. */
export async function chooseOutdoorRoute(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const routeId = mustString(formData.get("route_id"), "Route");

    const { data: route } = await admin
      .from("outdoor_route_suggestions")
      .select("id, workout_id, profile_id")
      .eq("id", routeId)
      .maybeSingle();
    if (!route) throw new Error("Route niet gevonden.");
    if (route.profile_id !== user.id) throw new Error("Geen toegang tot deze route.");

    // Eén gekozen rondje per training: eerst alles loslaten, dan deze zetten.
    await admin
      .from("outdoor_route_suggestions")
      .update({ chosen_at: null })
      .eq("workout_id", route.workout_id);
    const { error } = await admin
      .from("outdoor_route_suggestions")
      .update({ chosen_at: new Date().toISOString() })
      .eq("id", routeId);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Route kiezen faalde.",
    };
  }
}

/**
 * Wat er na een gewijzigde voorkeur met het schema gebeurt, in leesbare taal.
 * Zonder lopend schema valt er niets te herzien; dan is opslaan het hele verhaal.
 */
async function replanForPreferences(admin: ReturnType<typeof createAdminClient>, profileId: string) {
  const replan = await requestReplan(admin, profileId, "Persoonlijke voorkeuren gewijzigd.");
  if (replan.started) return replanResultMessage("started");
  return replan.reason === "no_plan" ? null : replanResultMessage(replan.reason);
}

/**
 * Een persoonlijke voorkeur vastleggen (0230). Het lid voor zichzelf, of een
 * aangewezen trainer voor zijn renner; `profile_id` zegt over wie het gaat.
 */
export async function addTrainingPreference(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const profileId = optionalString(formData.get("profile_id")) ?? user.id;

    const role = await preferenceRoleFor(admin, user.id, profileId);
    if (!role) throw new Error("Geen toegang tot dit lid.");

    const saved = await addPreference(admin, {
      profileId,
      authorId: user.id,
      authorRole: role,
      body: mustString(formData.get("body"), "Voorkeur"),
    });
    if (!saved.ok) throw new Error(saved.error);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const, note: await replanForPreferences(admin, profileId) };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Voorkeur opslaan faalde.",
    };
  }
}

export async function removeTrainingPreference(formData: FormData) {
  try {
    const { user } = await currentUser();
    const admin = createAdminClient();
    const id = mustString(formData.get("preference_id"), "Voorkeur");

    const { data: row } = await admin
      .from("training_preferences")
      .select("id, profile_id, author_id")
      .eq("id", id)
      .maybeSingle();
    if (!row) throw new Error("Voorkeur niet gevonden.");
    const preference = { profileId: row.profile_id as string, authorId: row.author_id as string | null };
    if (!canRemovePreference(user.id, preference)) throw new Error("Deze voorkeur kun jij niet weghalen.");

    const { error } = await admin.from("training_preferences").delete().eq("id", id);
    if (error) throw new Error(error.message);

    revalidatePath("/zwbeter-worden", "layout");
    return { ok: true as const, note: await replanForPreferences(admin, preference.profileId) };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Voorkeur weghalen faalde.",
    };
  }
}
