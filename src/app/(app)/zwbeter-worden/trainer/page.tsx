// Overzicht-tab: hoe staat de gekozen renner ervoor — belasting, herstel, wat er
// aankomt en wat er de afgelopen weken is gereden.

import { ftpCheck, loadFtpTests } from "@/lib/training/ftp-test";
import { FtpCheckNotice } from "../_components/ftp-check-notice";
import { MeetcheckCard } from "@/components/meetcheck/meetcheck-card";
import { loadMeetcheckSignals } from "@/lib/meetcheck/server";
import { loadSubjectiveRecovery } from "@/lib/training/subjective-recovery";
import { Calendar, Mountain } from "lucide-react";
import { EmptyState } from "@/components/app-ui";
import { PowerWeight } from "@/components/power-unit";
import { StravaAttribution, ViewOnStrava } from "@/components/strava-brand";
import { toTrainingLoadPoints } from "@/lib/training/load-points";
import { projectLoad } from "@/lib/training/load-projection";
import type { WellnessDevice } from "@/lib/training/wellness";
import { computeZwbStatus } from "@/lib/training/zwbeterworden";
import {
  estimateTrainingLoad,
  normalizeWorkoutBlocks,
  plannedWorkoutIntensity,
  type WorkoutIntensity,
} from "@/lib/training/workouts";
import { MetricCard } from "../_components/ui";
import { WorkoutTitle } from "../_components/workout-blocks";
import {
  formatDayMonth,
  formatHours,
  formatKm,
  formatMeters,
  loadSummary,
  toNum,
} from "../_components/format";
import type {
  PlanRow,
  SearchParamsProp,
  StravaActivityRow,
  WorkoutRow,
} from "../_components/types";
import { todayKeyAmsterdam, upcomingIntervalsEvents } from "../_data";
import { AthleteLoadPanel } from "./_components/athlete-load-panel";
import {
  loadAthlete,
  loadAthleteConnection,
  loadAthleteIntervals,
  trainerContext,
} from "./_data";
import { getClub } from "@/lib/club";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export default async function TrainerOverviewPage({ searchParams }: SearchParamsProp) {
  const clubTexts = (await getClub()).texts;
  const context = await trainerContext(searchParams);
  if (!context.ok) {
    return (
      <EmptyState>
        {context.reason === "no-permission"
          ? "Je hebt geen trainer-rechten."
          : "Geen toegewezen leden."}
      </EmptyState>
    );
  }
  const { viewer, athleteId } = context;

  const now = new Date();
  const since28 = new Date(now);
  since28.setDate(since28.getDate() - 28);
  const since21 = new Date(now);
  since21.setDate(since21.getDate() - 21);

  const [athlete, connection, { data: activityRows }, { data: workoutRows }, { data: planRows }, meetcheck] =
    await Promise.all([
      loadAthlete(viewer, athleteId),
      loadAthleteConnection(viewer, athleteId),
      viewer.supabase
        .from("strava_activities")
        .select(
          "id, profile_id, name, sport_type, start_date, distance_m, total_elevation_gain_m, kudos_count, moving_time_seconds, trainer",
        )
        .eq("profile_id", athleteId)
        .gte("start_date", since28.toISOString())
        .order("start_date", { ascending: false }),
      viewer.supabase
        .from("training_workouts")
        .select("*")
        .is("superseded_at", null)
        .eq("profile_id", athleteId)
        .gte("scheduled_at", since21.toISOString())
        .order("scheduled_at", { ascending: true }),
      viewer.supabase
        .from("training_plans")
        .select("*")
        .eq("profile_id", athleteId)
        .order("created_at", { ascending: false }),
      // Meetcheck (0381): de RLS laat de trainer alleen de signalen uit
      // trainingsdata zien, ook afgesloten, met de toelichting van het lid.
      loadMeetcheckSignals(viewer.supabase, athleteId, { openOnly: false }),
    ]);

  const [intervals, subjective, lastTests, { data: sportSettings }] = await Promise.all([
    loadAthleteIntervals(connection, {
      wellnessDays: 730,
      eventDays: 14,
      admin: viewer.admin,
    }),
    // Zonder klachtenlogboek: dat is privé, ook voor de trainer.
    loadSubjectiveRecovery(viewer.admin, athleteId, { includeSymptoms: false }).catch(() => null),
    loadFtpTests(viewer.admin, athleteId, 1).catch(() => []),
    viewer.admin
      .from("profile_sport_settings")
      .select("cp_watts")
      .eq("profile_id", athleteId)
      .maybeSingle(),
  ]);
  const status = computeZwbStatus(intervals.wellness, {
    wellnessOptIn: Boolean(connection?.wellness_opt_in),
    sex: athlete?.sex,
    wellnessDevice: (athlete?.wellness_device ?? null) as WellnessDevice | null,
    subjective,
  });

  const activities = (activityRows ?? []) as StravaActivityRow[];
  const workouts = (workoutRows ?? []) as WorkoutRow[];
  const plans = (planRows ?? []) as PlanRow[];
  const totals = loadSummary(activities);
  const nowMs = now.getTime();
  const upcomingWorkouts = workouts
    .filter((workout) => new Date(workout.scheduled_at).getTime() >= nowMs)
    .slice(0, 5);
  const upcomingEvents = upcomingIntervalsEvents(intervals.events, 5);

  // Verwachte CTL aan het eind van het schema dat nu loopt: vanaf de stand van
  // vandaag, met alleen de trainingen die nog open staan, en rustdagen als 0.
  const activePlan = plans.find((plan) => plan.status !== "archived");
  const athleteFtp = athlete?.ftp_watts == null ? null : Number(athlete.ftp_watts);
  const todayKey = todayKeyAmsterdam();
  const loadPoints = toTrainingLoadPoints(intervals.wellness);
  const todayPoint = loadPoints.find((point) => point.date === todayKey);
  const openPlanned = workouts
    .filter(
      (workout) =>
        workout.plan_id === activePlan?.id &&
        workout.status === "planned" &&
        workout.scheduled_at.slice(0, 10) >= todayKey,
    )
    .map((workout) => ({
      date: workout.scheduled_at.slice(0, 10),
      load: estimateTrainingLoad(
        normalizeWorkoutBlocks(workout.structure_json, workout.intensity as WorkoutIntensity),
        athleteFtp,
      ),
    }));
  const planEnd = openPlanned.reduce<string | null>(
    (last, item) => (last == null || item.date > last ? item.date : last),
    null,
  );
  const ctlProjection =
    planEnd && todayPoint
      ? (projectLoad({
          today: todayKey,
          ctl: todayPoint.ctl,
          atl: todayPoint.atl,
          planned: openPlanned,
          until: planEnd,
        })?.at(-1)?.ctl ?? null)
      : null;

  return (
    <PowerWeight
      weightKg={athlete?.weight_kg == null ? null : Number(athlete.weight_kg)}
      ftpWatts={athleteFtp}
    >
      <div className="space-y-4">
        <AthleteLoadPanel
          loadPoints={loadPoints}
          ctl={status.ctl}
          tsb={status.tsb}
          eftp={status.eftp}
          ctlProjection={ctlProjection}
          readiness={status.readiness}
          recovery={{
            optedIn: Boolean(connection?.wellness_opt_in),
            summary: status.recoverySummary,
          }}
          sex={athlete?.sex}
          todayKey={todayKey}
          fetchError={intervals.fetchError}
        />

        {lastTests[0] ? (
          <FtpCheckNotice
            check={ftpCheck({
              ftpWatts: lastTests[0].ftpWatts,
              testedOn: lastTests[0].testedOn,
              todayKey: todayKeyAmsterdam(),
              cpWatts: sportSettings?.cp_watts == null ? null : Number(sportSettings.cp_watts),
              eftpWatts: status.eftp,
            })}
            ftpWatts={lastTests[0].ftpWatts}
            own={false}
          />
        ) : null}

        <MeetcheckCard signals={meetcheck} own={false} />

        <div className="grid gap-3 sm:grid-cols-2">
          <MetricCard
            icon={Mountain}
            label="28 dagen"
            value={formatKm(totals.distance)}
            hint={`${formatHours(totals.time)} - ${formatMeters(totals.elevation)}`}
          />
          <MetricCard
            icon={Calendar}
            label="Komend"
            value={`${upcomingWorkouts.length + upcomingEvents.length}`}
            hint={`${clubTexts.shortName} + intervals.icu`}
          />
        </div>

        <section className="rounded-lg border bg-card">
          <div className="border-b p-4">
            <h2 className="font-semibold">Komende workouts</h2>
          </div>
          {upcomingWorkouts.length === 0 && upcomingEvents.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Geen komende workouts.</p>
          ) : (
            <ul className="divide-y">
              {upcomingWorkouts.map((workout) => (
                <li
                  key={workout.id}
                  className="grid gap-2 p-4 sm:grid-cols-[110px_1fr_auto] sm:items-center"
                >
                  <span className="text-xs text-muted-foreground">
                    {formatDayMonth(workout.scheduled_at)}
                  </span>
                  <WorkoutTitle
                    workout={workout}
                    athleteId={connection?.athlete_id}
                    className="truncate text-sm font-medium"
                  />
                  <span className="text-xs text-muted-foreground">
                    {workout.status === "skipped"
                      ? "Rustdag"
                      : `${workout.duration_minutes} min - ${plannedWorkoutIntensity(workout, athleteFtp).label}`}
                  </span>
                </li>
              ))}
              {upcomingEvents.map((event) => (
                <li
                  key={String(event.id)}
                  className="grid gap-2 p-4 sm:grid-cols-[110px_1fr_auto] sm:items-center"
                >
                  <span className="text-xs text-muted-foreground">
                    {formatDayMonth(event.start_date_local)}
                  </span>
                  <p className="truncate text-sm font-medium">{event.name ?? "Intervals workout"}</p>
                  <span className="text-xs text-muted-foreground">
                    {event.icu_training_load
                      ? `${Math.round(event.icu_training_load)} TSS`
                      : "intervals.icu"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border bg-card">
          <div className="border-b p-4">
            <h2 className="font-semibold">Afgelopen uitvoering</h2>
          </div>
          {activities.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Geen recente uitvoering.</p>
          ) : (
            <ul className="divide-y">
              {activities.slice(0, 5).map((activity) => (
                <li
                  key={activity.id}
                  className="grid gap-2 p-4 sm:grid-cols-[90px_1fr_auto] sm:items-center"
                >
                  <span className="text-xs text-muted-foreground">
                    {formatDayMonth(activity.start_date, false)}
                  </span>
                  <span className="block truncate text-sm font-medium">
                    {activity.name ?? "Rit"}
                  </span>
                  <span className="flex items-center gap-3 text-xs text-muted-foreground">
                    {formatKm(toNum(activity.distance_m))} - {formatHours(activity.moving_time_seconds)}
                    <ViewOnStrava activityId={activity.id} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="p-4 pt-0">
            <StravaAttribution className="mt-0" />
          </div>
        </section>
      </div>
    </PowerWeight>
  );
}
