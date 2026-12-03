// Schema-tab: het lopende schema bijwerken, workouts uit de bibliotheek
// invoegen en de schema's van de renner beheren.

import { EmptyState } from "@/components/app-ui";
import { PowerWeight } from "@/components/power-unit";
import { StravaAttribution } from "@/components/strava-brand";
import { adaptationLabel, groupByRoot } from "@/lib/training/plan-tree";
import {
  detectIntensityFromLoad,
  normalizeWorkoutBlocks,
  type WorkoutIntensity,
} from "@/lib/training/workouts";
import { methodLabelOf } from "@/lib/training/method-label";
import { PlanActions } from "../../_components/plan-actions";
import { PlanUpdateForm } from "../../_components/plan-update-form";
import {
  COMPLETED_WINDOW_DAYS,
  CompletedWorkouts,
  recentCompleted,
  workoutOutcome,
} from "../../_components/completed-workouts";
import { CollapsibleCard, PlanBadge } from "../../_components/ui";
import {
  byWorkout,
  dateValue,
  formAction,
  formatDayMonth,
  paramString,
  timeValue,
  unsentByPlan,
} from "../../_components/format";
import type {
  GoalRow,
  PlanRow,
  SearchParamsProp,
  WorkoutReportRow,
  WorkoutRow,
} from "../../_components/types";
import { updateTrainingPlan } from "../../_actions";
import {
  activePlan,
  loadFtpTestState,
  loadScheduleRides,
  planUpdateDefaults,
  SCHEDULE_RIDE_DAYS,
  todayKeyAmsterdam,
} from "../../_data";
import { DeleteTrainingPlanButton } from "../_components/delete-training-plan-button";
import {
  TrainerWorkoutCalendar,
  type CalendarEditWorkout,
  type CalendarReport,
  type CalendarRide,
  type CalendarTemplate,
} from "../_components/calendar-editor";
import {
  WorkoutLibraryPanel,
  type WorkoutTemplateRow,
} from "../_components/workout-library-panel";
import { FtpTestPlanner } from "../_components/ftp-test-planner";
import { loadAthlete, trainerContext } from "../_data";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function TrainerPlansPage({ searchParams }: SearchParamsProp) {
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

  const [athlete, { data: planRows }, { data: goalRows }, { data: templateRows }] =
    await Promise.all([
      loadAthlete(viewer, athleteId),
      viewer.supabase
        .from("training_plans")
        .select("*")
        .eq("profile_id", athleteId)
        .order("created_at", { ascending: false }),
      viewer.supabase
        .from("training_goals")
        .select("*")
        .eq("profile_id", athleteId)
        .order("created_at", { ascending: false }),
      viewer.supabase
        .from("training_workout_templates")
        .select("id, form, title, description, duration_minutes, intensity, is_standard, created_by, method_label, structure_json")
        .order("form")
        .order("duration_minutes"),
    ]);

  const plans = (planRows ?? []) as PlanRow[];
  const goals = (goalRows ?? []) as GoalRow[];

  // Per schema de hele reeks workouts: nu er maar één renner per pagina wordt
  // geladen hoeft het beheerscherm niet meer op de laatste weken te knippen.
  const [{ data: workoutRows }, { data: reportRows }] = await Promise.all([
    plans.length
      ? viewer.supabase
          .from("training_workouts")
          .select("*")
          .is("superseded_at", null)
          .in(
            "plan_id",
            plans.map((plan) => plan.id),
          )
          .order("scheduled_at", { ascending: true })
      : Promise.resolve({ data: [] }),
    viewer.supabase
      .from("training_workout_reports")
      .select("*")
      .eq("profile_id", athleteId)
      .order("updated_at", { ascending: false }),
  ]);

  // Aanpassingen zijn afgeleide plannen; ze horen in het schema waar ze op
  // ingrijpen, niet als losse kaart ernaast. Zelfde groepering als bij het lid.
  const families = groupByRoot(plans);
  const reportsByWorkout = byWorkout((reportRows ?? []) as WorkoutReportRow[]);

  // Het schema dat "bijwerken" aanpast (loopt nu), en het schema dat standaard
  // openklapt: het gevraagde (vanaf een net gemaakt concept), anders het eerste
  // niet-gearchiveerde.
  const runningPlan = activePlan(plans);
  const updateDefaults = planUpdateDefaults(runningPlan, goals);
  const requestedPlan = paramString(((await searchParams) ?? {}).plan);
  const openPlan =
    families.find((family) => family.root.id === requestedPlan)?.root ??
    families.find((family) => family.root.status !== "archived")?.root;
  const canPublish = viewer.access.has("training.publish_plans");

  // Ook de ritten waar geen training tegenover stond: een extra rit, of een
  // training die het lid op een andere dag reed en nog niet koppelde.
  const [ftpTestState, scheduleRides] = await Promise.all([
    loadFtpTestState(viewer, athleteId),
    loadScheduleRides(
      viewer,
      (workoutRows ?? []) as WorkoutRow[],
      (reportRows ?? []) as WorkoutReportRow[],
      athlete?.ftp_watts == null ? null : Number(athlete.ftp_watts),
      SCHEDULE_RIDE_DAYS,
      athleteId,
    ).catch(() => null),
  ]);
  const calendarRides: CalendarRide[] = (scheduleRides?.unplanned ?? []).map((ride) => ({
    id: `rit-${ride.id}`,
    dateKey: ride.dateKey,
    title: ride.name,
    durationMinutes: ride.metrics.movingMinutes,
    intensity: detectIntensityFromLoad(ride.metrics.tss, ride.metrics.movingMinutes),
    source: "rit",
    skipped: false,
    ride: {
      stravaId: ride.id,
      distanceKm: ride.distanceKm,
      metrics: ride.metrics,
      rpe: scheduleRides?.rpe.get(String(ride.id)) ?? null,
    },
  }));
  const templates = (templateRows ?? []) as WorkoutTemplateRow[];
  const todayKey = todayKeyAmsterdam();
  const unsent = unsentByPlan((workoutRows ?? []) as WorkoutRow[], todayKey);
  // Een concept hoort bovenaan, met wat het doet: hoeveel trainingen, vanaf
  // wanneer, en welk schema het vervangt. Daarvoor stond het onderaan de pagina,
  // onder vijf andere kaarten.
  const conceptIds = new Set(
    plans.filter((plan) => plan.status === "draft" || plan.status === "review").map((plan) => plan.id),
  );
  const concepts = families
    .map((family) => family.root)
    .filter((plan) => conceptIds.has(plan.id) && plan.end_date >= todayKey)
    .map((plan) => {
      const planWorkouts = ((workoutRows ?? []) as WorkoutRow[]).filter(
        (workout) => workout.plan_id === plan.id && workout.status === "planned",
      );
      return {
        plan,
        count: planWorkouts.length,
        firstDay: planWorkouts[0] ? dateValue(planWorkouts[0].scheduled_at) : plan.start_date,
      };
    });
  const calendarWorkouts: CalendarEditWorkout[] = ((workoutRows ?? []) as WorkoutRow[]).map(
    (workout) => ({
      id: workout.id,
      dateKey: dateValue(workout.scheduled_at),
      time: timeValue(workout.scheduled_at),
      title: workout.title,
      description: workout.description,
      durationMinutes: workout.duration_minutes,
      intensity: workout.intensity,
      targetType: workout.target_type,
      blocks: normalizeWorkoutBlocks(
        workout.structure_json,
        workout.intensity as WorkoutIntensity,
      ),
      skipped: workout.status === "skipped",
      outcome: workoutOutcome(workout, reportsByWorkout.get(workout.id), todayKey),
      publishStatus: workout.publish_status,
      concept: conceptIds.has(workout.plan_id),
      testType: workout.test_type ?? null,
      methodLabel: methodLabelOf(workout.method_label),
    }),
  );
  const calendarTemplates: CalendarTemplate[] = templates.map((template) => ({
    id: template.id,
    title: template.title,
    durationMinutes: template.duration_minutes,
    intensity: template.intensity,
    methodLabel: methodLabelOf(template.method_label),
  }));
  const calendarReports: CalendarReport[] = ((reportRows ?? []) as WorkoutReportRow[]).map(
    (row) => ({
      workoutId: row.workout_id,
      rpe: row.athlete_rpe,
      feel: row.athlete_feel,
      report: row.athlete_report,
      trainerFeedback: row.trainer_feedback,
      // Een losgelaten rapportage heeft metrics_json {}; dat is geen momentopname.
      metrics: row.metrics_json?.plannedTitle ? row.metrics_json : null,
    }),
  );

  return (
    // W/kg en % FTP op deze pagina rekenen met het gewicht en de FTP van het lid,
    // niet van de trainer.
    <PowerWeight
      weightKg={athlete?.weight_kg == null ? null : Number(athlete.weight_kg)}
      ftpWatts={athlete?.ftp_watts == null ? null : Number(athlete.ftp_watts)}
    >
      <div className="space-y-4">
        {concepts.map(({ plan, count, firstDay }) => (
          <section key={plan.id} className="rounded-lg border border-primary/40 bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-semibold">Nieuw concept: {plan.title}</h2>
                <p className="text-sm text-muted-foreground">
                  {count === 1 ? "1 training" : `${count} trainingen`} - vanaf{" "}
                  {formatDayMonth(firstDay, false)}
                  {runningPlan && runningPlan.id !== plan.id
                    ? ` - vervangt ${runningPlan.title}`
                    : ""}
                </p>
              </div>
              <PlanBadge status={plan.status} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <PlanActions
                planId={plan.id}
                status={plan.status}
                mayApprove
                mayPublish={canPublish}
              />
              <DeleteTrainingPlanButton planId={plan.id} title={plan.title} />
            </div>
          </section>
        ))}

        {updateDefaults ? <PlanUpdateForm defaults={updateDefaults} /> : null}

        <FtpTestPlanner
          athleteId={athleteId}
          todayKey={todayKeyAmsterdam()}
          hasPlan={Boolean(runningPlan)}
          upcoming={ftpTestState.upcoming}
          awaitingResult={ftpTestState.awaitingResult}
          lastTest={ftpTestState.lastTest}
        />

        <WorkoutLibraryPanel
          templates={templates}
          planId={runningPlan?.id ?? null}
          defaultDate={todayKeyAmsterdam()}
          viewerId={viewer.user.id}
          ftpWatts={athlete?.ftp_watts}
        />

        <CollapsibleCard
          title="Workouts per maand"
          subtitle="Klik een training om hem aan te passen of te vervangen"
          defaultOpen
        >
          <TrainerWorkoutCalendar
            workouts={calendarWorkouts}
            templates={calendarTemplates}
            reports={calendarReports}
            rides={calendarRides}
            todayKey={todayKeyAmsterdam()}
            ftpWatts={athlete?.ftp_watts}
          />
          {calendarRides.length > 0 ? <StravaAttribution className="px-4 pb-4" /> : null}
        </CollapsibleCard>

        <CollapsibleCard
          title="Afgewerkt en gemist"
          subtitle={`Laatste ${COMPLETED_WINDOW_DAYS} dagen, gepland naast gereden`}
          defaultOpen
        >
          <CompletedWorkouts
            items={recentCompleted(
              (workoutRows ?? []) as WorkoutRow[],
              reportsByWorkout,
              todayKeyAmsterdam(),
            )}
            feelingLabel="Gevoel lid"
            ftpWatts={athlete?.ftp_watts}
          />
        </CollapsibleCard>

        <section className="space-y-3">
          <h2 className="font-semibold">Schema&apos;s maken en beheren</h2>
          {families.length === 0 ? (
            <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
              Nog geen schema&apos;s voor dit lid.
            </p>
          ) : (
            families.map(({ root: plan, derived }) => (
              <CollapsibleCard
                key={plan.id}
                id={`schema-${plan.id}`}
                title={plan.title}
                subtitle={`${formatDayMonth(plan.start_date, false)} - ${formatDayMonth(plan.end_date, false)}`}
                defaultOpen={plan.id === openPlan?.id}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b p-4">
                  <form
                    action={formAction(updateTrainingPlan)}
                    className="grid flex-1 gap-2 lg:grid-cols-[1fr_130px_130px_auto]"
                  >
                    <input type="hidden" name="plan_id" value={plan.id} />
                    <label className="text-xs text-muted-foreground">
                      Schema
                      <input
                        name="title"
                        defaultValue={plan.title}
                        className="mt-1 w-full rounded-md border bg-background px-2 py-1 text-sm"
                      />
                    </label>
                    <label className="text-xs text-muted-foreground">
                      Start
                      <input
                        name="start_date"
                        type="date"
                        defaultValue={plan.start_date}
                        className="mt-1 w-full rounded-md border bg-background px-2 py-1 text-sm"
                      />
                    </label>
                    <label className="text-xs text-muted-foreground">
                      Eind
                      <input
                        name="end_date"
                        type="date"
                        defaultValue={plan.end_date}
                        className="mt-1 w-full rounded-md border bg-background px-2 py-1 text-sm"
                      />
                    </label>
                    <button className="self-end rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent">
                      Schema opslaan
                    </button>
                    <label className="lg:col-span-4 text-xs text-muted-foreground">
                      Samenvatting
                      <textarea
                        name="summary"
                        rows={3}
                        defaultValue={plan.summary ?? ""}
                        className="mt-1 w-full rounded-md border bg-background px-2 py-1 text-sm"
                      />
                    </label>
                    {plan.adaptation_reason ? (
                      <p className="lg:col-span-4 text-xs text-muted-foreground">
                        {plan.adaptation_reason}
                      </p>
                    ) : null}
                  </form>
                  <PlanBadge status={plan.status} />
                </div>
                <div className="flex flex-wrap items-center gap-2 border-b p-3">
                  <PlanActions
                    planId={plan.id}
                    status={plan.status}
                    mayApprove
                    mayPublish={canPublish}
                    unsent={unsent.get(plan.id) ?? 0}
                  />
                  <DeleteTrainingPlanButton planId={plan.id} title={plan.title} />
                </div>
                {derived.length > 0 ? (
                  <div className="border-b bg-muted/30 p-3">
                    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Aanpassingen op dit schema
                    </p>
                    <ul className="space-y-2">
                      {derived.map((adaptation) => (
                        <li
                          key={adaptation.id}
                          className="flex flex-wrap items-center gap-2 rounded-md border bg-background p-2"
                        >
                          <span className="text-xs font-medium">
                            {adaptationLabel(adaptation.adaptation_kind)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {formatDayMonth(adaptation.adapt_from_date ?? adaptation.created_at, false)}
                            {adaptation.adaptation_reason ? ` - ${adaptation.adaptation_reason}` : ""}
                          </span>
                          <PlanBadge status={adaptation.status} />
                          <div className="ml-auto flex flex-wrap items-center gap-2">
                            <PlanActions
                              planId={adaptation.id}
                              status={adaptation.status}
                              mayApprove
                              mayPublish={canPublish}
                              unsent={unsent.get(adaptation.id) ?? 0}
                            />
                            <DeleteTrainingPlanButton
                              planId={adaptation.id}
                              title={adaptation.title}
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CollapsibleCard>
            ))
          )}
        </section>
      </div>
    </PowerWeight>
  );
}
