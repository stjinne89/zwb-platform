import { redirect } from "next/navigation";
import { zwiftEventUrl } from "@/lib/events/external-scan";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRequestUser } from "@/lib/auth/request";
import Link from "next/link";
import { CalendarDays, Download, ExternalLink } from "lucide-react";
import { EmptyState } from "@/components/app-ui";
import { StravaAttribution } from "@/components/strava-brand";
import { intervalsWeekUrl } from "@/lib/intervals/links";
import {
  detectIntensityFromLoad,
  estimateTrainingLoad,
  normalizeWorkoutBlocks,
  plannedWorkoutIntensity,
  type WorkoutIntensity,
} from "@/lib/training/workouts";
import { currentPlanOf, groupByRoot } from "@/lib/training/plan-tree";
import { zrlUpcomingSpecificityWarning } from "@/lib/training/specificity";
import { toTrainingLoadPoints } from "@/lib/training/load-points";
import { weekStats } from "@/lib/training/week-stats";
import { mondayOf } from "@/lib/training/ride-metrics";
import { settleOwnReplans } from "@/lib/training/replan";
import { hiddenFromMember } from "@/lib/training/member-hidden-plans";
import { AdaptationProposal } from "../_components/adaptation-proposal";
import { AvailabilityForm } from "../_components/availability-form";
import { workoutOutcome } from "../_components/completed-workouts";
import { EventChoice } from "../_components/event-choice";
import { FtpTestCard } from "../_components/ftp-test-card";
import { RemoveWorkoutButton } from "../_components/remove-workout-button";
import { RaceWarmupControl } from "../_components/race-warmup-control";
import {
  isUpcomingRace,
  loadWarmupOptions,
  raceWarmupView,
  warmupRaceId,
} from "@/lib/training/race-warmup";
import { WorkoutDurationControl } from "../_components/workout-duration-control";
import { PlanCheckCard } from "../_components/plan-check-card";
import { PlanActions } from "../_components/plan-actions";
import { PlanRideForm } from "../_components/plan-ride-form";
import { CollapsibleCard, PlanBadge } from "../_components/ui";
import {
  WorkoutBlocks,
  WorkoutTitle,
  intervalsWorkoutUrl,
} from "../_components/workout-blocks";
import {
  MemberWorkoutCalendar,
  type MemberCalendarItem,
} from "../_components/member-calendar";
import {
  byWorkout,
  formatDayMonth,
  paramString,
  planActionKind,
  publishStatusLabel,
  unsentByPlan,
} from "../_components/format";
import { PlanUpdateForm } from "../_components/plan-update-form";
import { ZrlContextNotice } from "../_components/zrl-context-notice";
import type { GoalRow, SearchParamsProp, WorkoutReportRow } from "../_components/types";
import {
  activePlan,
  externalIntervalsEvents,
  loadAvailabilityOptions,
  loadConnection,
  loadFtpTestState,
  loadIgnoredStreak,
  loadIntervalsSnapshot,
  loadMemberWorkouts,
  loadPlanFamilies,
  loadProfile,
  loadScheduleEventChoices,
  loadScheduleRides,
  loadZrlTeamMembership,
  SCHEDULE_RIDE_DAYS,
  planUpdateDefaults,
  requireViewer,
  rideLinkFor,
  todayKeyAmsterdam,
  upcomingIntervalsEvents,
} from "../_data";
import { calendarMarkers } from "@/lib/protocols";
import { shiftDays } from "@/lib/training/season";
import { manualRideWindow } from "@/lib/training/completion";
import { loadOwnWorkoutOptions } from "@/lib/training/own-workouts";
import { loadActiveRuns } from "../_protocol-data";
import { loadRidePlans, ridePlanApplies } from "../voeding/_data";
import { RidePlanView } from "../_components/ride-plan-view";
import type { RidePlan } from "@/lib/nutrition/ride-plan";
import { ClubShortName } from "@/components/club-texts-provider";
import { getClub } from "@/lib/club";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export default async function ZwbeterWordenSchemaPage({ searchParams }: SearchParamsProp) {
  const clubTexts = (await getClub()).texts;
  const params = (await searchParams) ?? {};
  // Maand is de ingang: daar zie je in één blik je week én kun je een training
  // aanklikken. De lijst blijft als alternatief bestaan.
  const workoutView = paramString(params.view) === "lijst" ? "lijst" : "maand";
  // Elke databasevraag is een oversteek (functies in Ohio, database in Ierland), en
  // deze pagina deed er ruim twintig na elkaar (gemeten 2026-10-01: 3,0-3,3 s in
  // deze functie). Daarom vertrekt elke stap zodra zijn invoer er is, in plaats van
  // te wachten op een hele ronde waar hij niets van nodig heeft.
  const [supabase, user] = await Promise.all([createClient(), getRequestUser()]);
  if (!user) redirect("/login");
  const identity = { supabase, user };
  // Eerst afmaken wat is blijven hangen, zodat de lijst hieronder het bijgewerkte
  // schema toont. Zie settleOwnReplans(). Alles wat het schema leest, wacht hierop.
  const [viewer, profile, conn] = await Promise.all([
    requireViewer(),
    loadProfile(identity),
    loadConnection(identity),
    settleOwnReplans(createAdminClient(), user.id).catch(() => null),
  ]);

  // De CTL-wijziging in de weekregel: alleen in de maandweergave, en even ver
  // terug als de ritten. Loopt parallel met de events, dus geen extra wachttijd.
  const snapshotPromise = loadIntervalsSnapshot(viewer, conn, {
    eventDays: 14,
    wellnessDays: workoutView === "maand" ? SCHEDULE_RIDE_DAYS : 0,
  });
  const plansPromise = loadPlanFamilies(viewer);
  const protocolRunsPromise = loadActiveRuns(viewer.supabase, viewer.user.id);
  // Promise.resolve: een query van Supabase start bij elke `then`, en deze wordt
  // op twee plekken afgewacht.
  const reportsPromise = Promise.resolve(
    viewer.supabase
      .from("training_workout_reports")
      .select("*")
      .eq("profile_id", viewer.user.id)
      .order("updated_at", { ascending: false }),
  );
  const memberWorkoutsPromise = snapshotPromise.then((loaded) =>
    loadMemberWorkouts(viewer, loaded.events),
  );
  // Ritten waar geen training voor stond: een extra herstelrondje, een groepsrit,
  // of de tweede helft van een rit die onderweg in tweeën is geknipt. Zonder
  // deze regel verdween die belasting uit het schema terwijl hij in de benen
  // wel degelijk meetelde.
  const scheduleRidesPromise = Promise.all([memberWorkoutsPromise, reportsPromise]).then(
    ([workouts, { data }]) =>
      loadScheduleRides(
        viewer,
        workouts,
        (data ?? []) as WorkoutReportRow[],
        profile?.ftp_watts == null ? null : Number(profile.ftp_watts),
      ),
  );
  const eventChoicesPromise = plansPromise.then((loaded) =>
    loadScheduleEventChoices(viewer, activePlan(loaded)),
  );
  // Wat je voor een komende rit klaarzet (ritvoeding, stap 2a). De maandweergave
  // haalt het plan pas op als het lid een training openklapt (WorkoutRidePlan):
  // alle plannen vooruit meesturen maakte de pagina 986 KB en kostte ~2 s
  // renderen. De lijst toont acht trainingen met hun plan, dus alleen die. Een
  // fout in de voedingsdata mag het schema niet breken.
  const ridePlansPromise =
    workoutView === "lijst"
      ? memberWorkoutsPromise
          .then((workouts) =>
            loadRidePlans(viewer, upcomingListWorkouts(workouts, todayKeyAmsterdam()), todayKeyAmsterdam()),
          )
          .catch(() => new Map<string, RidePlan>())
      : Promise.resolve(new Map<string, RidePlan>());

  const [
    snapshot,
    plans,
    { data: reportRows },
    { data: goalRows },
    availabilityOptions,
    ftpTestState,
    ignoredStreak,
    zrlTeamMember,
    warmupOptions,
    ownWorkoutOptions,
    memberWorkouts,
    { unplanned: extraRides, byId: ridesById, deleted: deletedRides, rpe: rideRpe, loads: rideLoads },
    eventChoices,
    ridePlans,
  ] = await Promise.all([
    snapshotPromise,
    plansPromise,
    reportsPromise,
    viewer.supabase
      .from("training_goals")
      .select("*")
      .eq("profile_id", viewer.user.id)
      .order("created_at", { ascending: false }),
    loadAvailabilityOptions(viewer),
    loadFtpTestState(viewer),
    loadIgnoredStreak(viewer),
    loadZrlTeamMembership(viewer),
    loadWarmupOptions(createAdminClient()).catch(() => []),
    loadOwnWorkoutOptions(createAdminClient()).catch(() => []),
    memberWorkoutsPromise,
    scheduleRidesPromise,
    eventChoicesPromise,
    ridePlansPromise,
  ]);
  const todayKey = todayKeyAmsterdam();
  const protocolMarkers = calendarMarkers(
    await protocolRunsPromise,
    shiftDays(todayKey, -60),
    shiftDays(todayKey, 180),
  );
  const reports = (reportRows ?? []) as WorkoutReportRow[];
  const reportsByWorkout = byWorkout(reports);

  // Een aanpassing is een afgeleid plan, maar hoort in het schema waar hij op
  // ingrijpt. Vandaar de groepering per familie in plaats van per plan.
  const families = groupByRoot(plans);

  // Alleen wat het lid buiten ZWB om heeft gepland; onze eigen gepubliceerde
  // workouts staan al in de lijst hierboven.
  const otherEvents = externalIntervalsEvents(snapshot.events, memberWorkouts);
  const upcomingEvents = upcomingIntervalsEvents(otherEvents, 5);
  const upcomingWorkouts = upcomingListWorkouts(memberWorkouts, todayKey);

  const unsent = unsentByPlan(memberWorkouts, todayKey);
  const canSelfManagePlans = viewer.access.has("training.create_plans");
  const canSelfPublishPlans = viewer.access.has("training.publish_plans");
  const runningPlan = activePlan(plans);
  const runningGoal = runningPlan?.goal_id
    ? ((goalRows ?? []) as GoalRow[]).find((goal) => goal.id === runningPlan.goal_id) ?? null
    : null;
  const zrlMessages: string[] = [];
  if (zrlTeamMember && runningPlan && runningGoal?.goal_type !== "zrl") {
    zrlMessages.push(
      "Je rijdt in een ZRL-team, maar je lopende schema is niet aan een ZRL-doel gekoppeld. Daardoor stuurt de planner niet bewust op ZRL-prikkels.",
    );
  }
  if (runningGoal?.goal_type === "zrl") {
    const zrlEvents = eventChoices.filter((event) => event.type === "zrl");
    if (zrlEvents.length === 0) {
      zrlMessages.push("Er staan geen ZRL-races binnen de looptijd van dit schema.");
    } else if (
      !zrlEvents.some((event) => event.rsvp === "yes" || event.inSchedule || event.weekReserved)
    ) {
      zrlMessages.push("Geef bij de ZRL-races aan welke je rijdt, zodat ze als kwaliteitsprikkel meetellen.");
    }
    const specificityWarning = zrlUpcomingSpecificityWarning(
      runningGoal.goal_type,
      memberWorkouts,
      todayKey,
    );
    if (specificityWarning) zrlMessages.push(specificityWarning);
  }
  // Bijwerken is voor wie zijn eigen schema beheert; heeft het lid een trainer,
  // dan doet die het vanuit de trainer-pagina.
  const updateDefaults = canSelfManagePlans
    ? planUpdateDefaults(activePlan(plans), (goalRows ?? []) as GoalRow[])
    : null;

  // Maandweergave toont de hele maand, dus ook wat al geweest is. Elke
  // ZWB-workout draagt zijn eigen detail mee, zodat een klik meteen laat zien
  // hoe de training eruitziet of hoe hij ging.
  const calendarItems: MemberCalendarItem[] = [
    ...memberWorkouts.map((workout) => {
      const report = reportsByWorkout.get(workout.id);
      const published = workout.publish_status === "published" && workout.intervals_event_id;
      const outcome = workoutOutcome(workout, report, todayKey);
      const pairedId = report?.paired_activity_id ? String(report.paired_activity_id) : null;
      const pairedRide = pairedId ? ridesById.get(pairedId) : undefined;
      const planned = plannedWorkoutIntensity(workout, profile?.ftp_watts ?? null);
      // Gereden maar zonder bestand: de rit zelf invoeren, meteen aan deze training.
      const enterRide = manualRideWindow(workout, Boolean(pairedId), todayKey);
      // In Strava verwijderd: dan kan het lid de training nog wel loslaten.
      const rideLink = pairedRide
        ? rideLinkFor(
            { activityId: pairedId!, ...pairedRide },
            workout.id,
            memberWorkouts,
            reports,
            deletedRides,
          )
        : pairedId && deletedRides.has(pairedId)
          ? { activityId: pairedId, workoutId: workout.id, rideLabel: "Verwijderde rit", options: [] }
          : undefined;
      return {
        id: workout.id,
        dateKey: String(workout.scheduled_at).slice(0, 10),
        title: workout.title,
        durationMinutes: workout.duration_minutes,
        intensity: planned.intensity,
        intensityLabel: planned.label,
        source: "zwb" as const,
        skipped: workout.status === "skipped",
        missed: outcome === "gemist",
        methodLabel: workout.method_label ?? null,
        rideLink,
        detail: {
          outcome,
          description: workout.description,
          blocks: normalizeWorkoutBlocks(
            workout.structure_json,
            workout.intensity as WorkoutIntensity,
          ),
          intervalsUrl: workout.intervals_event_id
            ? intervalsWorkoutUrl(conn?.athlete_id, workout)
            : null,
          fitUrl: published ? `/api/training/workouts/${workout.id}/fit` : null,
          eventUrl: workout.event_id ? `/events/${workout.event_id}` : null,
          zwiftUrl: workout.zwift_event_id ? zwiftEventUrl(workout.zwift_event_id) : null,
          rpe: report?.athlete_rpe ?? null,
          feel: report?.athlete_feel ?? null,
          report: report?.athlete_report ?? null,
          trainerFeedback: report?.trainer_feedback ?? null,
          // Een losgelaten rapportage heeft metrics_json {}; dat is geen momentopname.
          metrics: report?.metrics_json?.plannedTitle ? report.metrics_json : null,
          removable:
            workout.status === "planned" &&
            workout.origin !== "event" &&
            String(workout.scheduled_at).slice(0, 10) >= todayKey,
          resizable:
            workout.status === "planned" &&
            workout.origin !== "event" &&
            !workout.test_type &&
            !warmupRaceId(workout) &&
            String(workout.scheduled_at).slice(0, 10) >= todayKey,
          warmup: isUpcomingRace(workout, todayKey)
            ? raceWarmupView(workout, memberWorkouts, warmupOptions)
            : null,
          ridePlan: ridePlanApplies(workout, todayKey),
          enterRide,
        },
      };
    }),
    ...otherEvents.map((event) => ({
      id: `intervals-${event.id}`,
      dateKey: String(event.start_date_local).slice(0, 10),
      title: event.name ?? "Workout",
      durationMinutes: event.moving_time ? Math.round(event.moving_time / 60) : null,
      intensity: null,
      source: "intervals" as const,
      skipped: false,
    })),
    ...extraRides.map((ride) => ({
      id: `rit-${ride.id}`,
      dateKey: ride.dateKey,
      title: ride.name,
      durationMinutes: ride.metrics.movingMinutes,
      // De zone volgt uit de gereden belasting; zonder vermogensmeter blijft hij
      // leeg en kleurt de kalender de rit neutraal.
      intensity: detectIntensityFromLoad(ride.metrics.tss, ride.metrics.movingMinutes),
      source: "rit" as const,
      skipped: false,
      rideLink: rideLinkFor(
        {
          activityId: String(ride.id),
          dateKey: ride.dateKey,
          name: ride.name,
          manual: ridesById.get(String(ride.id))?.manual,
          duplicate: ridesById.get(String(ride.id))?.duplicate,
        },
        null,
        memberWorkouts,
        reports,
        deletedRides,
        ridesById,
      ),
      ride: {
        stravaId: ride.id,
        distanceKm: ride.distanceKm,
        metrics: ride.metrics,
        rpe: rideRpe.get(String(ride.id)) ?? null,
      },
    })),
  ];

  // Gereden tegenover gepland per week, voor de regel onder elke week. Een
  // overgeslagen training telt niet als gepland.
  const ftpWatts = profile?.ftp_watts == null ? null : Number(profile.ftp_watts);
  const calendarWeekStats =
    workoutView === "maand"
      ? weekStats({
          rides: rideLoads,
          planned: [
            ...memberWorkouts
              .filter((workout) => workout.status !== "skipped")
              .map((workout) => ({
                dateKey: String(workout.scheduled_at).slice(0, 10),
                minutes: workout.duration_minutes,
                load: estimateTrainingLoad(
                  normalizeWorkoutBlocks(workout.structure_json, workout.intensity as WorkoutIntensity),
                  ftpWatts,
                ),
              })),
            ...otherEvents.map((event) => ({
              dateKey: String(event.start_date_local).slice(0, 10),
              minutes: event.moving_time ? Math.round(event.moving_time / 60) : null,
              load: null,
            })),
          ],
          ctlPoints: toTrainingLoadPoints(snapshot.wellness),
          from: shiftDays(mondayOf(shiftDays(todayKey, -SCHEDULE_RIDE_DAYS)), 7),
        })
      : undefined;

  return (
    <div className="space-y-4">
      {conn?.athlete_id ? (
        <a
          href={intervalsWeekUrl(conn.athlete_id, todayKey)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between gap-3 rounded-lg border bg-card p-4 transition hover:border-primary/40"
        >
          <h2 className="font-semibold">Bekijk schema in intervals.icu</h2>
          <ExternalLink className="size-5 shrink-0 text-muted-foreground" />
        </a>
      ) : null}

      <ZrlContextNotice messages={zrlMessages} />

      <CollapsibleCard
        title="Mijn trainingen"
        subtitle={`Uit ${clubTexts.shortName}-schema's, intervals.icu en je gereden ritten`}
        defaultOpen
      >
        <div className="flex justify-end border-b p-2">
          <div className="flex rounded-md border bg-background p-0.5 text-xs">
            {(
              [
                { value: "lijst", label: "Lijst" },
                { value: "maand", label: "Maand" },
              ] as const
            ).map((option) => (
              <Link
                key={option.value}
                href={`/zwbeter-worden/schema?view=${option.value}`}
                scroll={false}
                className={`rounded px-2 py-1 font-medium ${
                  workoutView === option.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {option.label}
              </Link>
            ))}
          </div>
        </div>
        {workoutView === "maand" ? (
          <MemberWorkoutCalendar
            items={calendarItems}
            todayKey={todayKey}
            ftpWatts={profile?.ftp_watts}
            markers={protocolMarkers}
            weekStats={calendarWeekStats}
          />
        ) : upcomingEvents.length === 0 && upcomingWorkouts.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">Geen geplande workouts.</p>
        ) : (
          <ul className="divide-y">
            {upcomingWorkouts.map((workout) => (
              <li key={workout.id} className="p-4">
                <div className="grid gap-2 sm:grid-cols-[120px_1fr_auto] sm:items-center">
                  <span className="text-sm text-muted-foreground">
                    {formatDayMonth(workout.scheduled_at)}
                  </span>
                  <div className="min-w-0">
                    <WorkoutTitle workout={workout} athleteId={conn?.athlete_id} />
                    <p className="text-xs text-muted-foreground">
                      <ClubShortName />-schema - {workout.duration_minutes} min -{" "}
                      {plannedWorkoutIntensity(workout, profile?.ftp_watts ?? null).label}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {workout.status === "skipped"
                      ? "Rustdag"
                      : publishStatusLabel(workout.publish_status)}
                  </span>
                </div>
                <WorkoutBlocks
                  blocks={normalizeWorkoutBlocks(
                    workout.structure_json,
                    workout.intensity as WorkoutIntensity,
                  )}
                  ftpWatts={profile?.ftp_watts}
                />
                {workout.publish_status === "published" && workout.intervals_event_id ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {workout.event_id ? <EventLink eventId={workout.event_id} /> : null}
                    <a
                      href={`/api/training/workouts/${workout.id}/fit`}
                      className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent"
                    >
                      <Download className="size-3" />
                      Download FIT
                    </a>
                  </div>
                ) : workout.origin === "member" ? null : (
                  <>
                    {workout.event_id ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <EventLink eventId={workout.event_id} />
                      </div>
                    ) : null}
                    <p className="mt-2 text-xs text-muted-foreground">FIT nog niet beschikbaar.</p>
                  </>
                )}
                {workout.status === "planned" && workout.origin !== "event" ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!workout.test_type && !warmupRaceId(workout) ? (
                      <WorkoutDurationControl
                        workoutId={workout.id}
                        minutes={workout.duration_minutes}
                      />
                    ) : null}
                    <RemoveWorkoutButton workoutId={workout.id} title={workout.title} />
                  </div>
                ) : null}
                {isUpcomingRace(workout, todayKey) ? (
                  <div className="mt-2">
                    <RaceWarmupControl
                      raceWorkoutId={workout.id}
                      warmup={raceWarmupView(workout, memberWorkouts, warmupOptions)}
                    />
                  </div>
                ) : null}
                {ridePlans.has(workout.id) ? (
                  <div className="mt-3">
                    <RidePlanView plan={ridePlans.get(workout.id)!} />
                  </div>
                ) : null}
              </li>
            ))}
            {upcomingEvents.map((event) => (
              <li
                key={String(event.id)}
                className="grid gap-2 p-4 sm:grid-cols-[120px_1fr_auto] sm:items-center"
              >
                <span className="text-sm text-muted-foreground">
                  {formatDayMonth(event.start_date_local)}
                </span>
                <p className="truncate font-medium">{event.name ?? "Workout"}</p>
                <span className="text-sm tabular-nums text-muted-foreground">
                  {event.icu_training_load ? `${Math.round(event.icu_training_load)} TSS` : "-"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CollapsibleCard>

      {/* Vier ongereden trainingen op rij: dan herzien we niet meer vanzelf en
          vragen we het gewoon. Zie plan-check-card.tsx. */}
      {ignoredStreak ? <PlanCheckCard missedCount={ignoredStreak} /> : null}

      <AvailabilityForm options={availabilityOptions} />

      <EventChoice events={eventChoices} />

      {runningPlan ? (
        <PlanRideForm
          todayKey={todayKey}
          workouts={ownWorkoutOptions}
          ftpWatts={profile?.ftp_watts == null ? null : Number(profile.ftp_watts)}
        />
      ) : null}

      {/* Inplannen doet de trainer; hier vult het lid zijn uitslag in, ook van
          een test die buiten het schema om is gereden. */}
      <FtpTestCard
        todayKey={todayKey}
        upcoming={ftpTestState.upcoming}
        awaitingResult={ftpTestState.awaitingResult}
        lastTest={ftpTestState.lastTest}
      />


      {updateDefaults ? <PlanUpdateForm defaults={updateDefaults} /> : null}

      <CollapsibleCard title={`Mijn ${clubTexts.shortName}-schema's`} defaultOpen>
        {families.length === 0 ? (
          <EmptyState>Geen <ClubShortName />-trainingsschema&apos;s.</EmptyState>
        ) : (
          <div className="divide-y">
            {families.map(({ root, derived }) => {
              // Openstaande bijstellingen tonen we als voorstel binnen het
              // schema; de overige aanpassingen zitten al in de workoutlijst.
              const proposals = derived.filter(
                (plan) => plan.status === "draft" && plan.adaptation_kind === "daily",
              );
              // De omschrijving van het schema zoals het nu loopt. Het basisplan
              // draagt nog de tekst van de eerste generatie, met uitgangspunten
              // die sindsdien zijn bijgesteld.
              const current = currentPlanOf({ root, derived });
              return (
                <article key={root.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                    <div>
                      <h3 className="font-semibold">{root.title}</h3>
                      <p className="text-sm text-muted-foreground">
                        {formatDayMonth(root.start_date, false)} -{" "}
                        {formatDayMonth(root.end_date, false)}
                      </p>
                      {/* De trainingen van dit concept staan nog niet in de
                          kalender hierboven; zie member-hidden-plans.ts. */}
                      {hiddenFromMember(root) ? (
                        <p className="mt-1 text-sm">Je trainer maakt een nieuw schema.</p>
                      ) : null}
                    </div>
                    <PlanBadge status={root.status} />
                  </div>
                  {proposals.map((proposal) => (
                    <AdaptationProposal key={proposal.id} proposal={proposal} />
                  ))}
                  {planActionKind({
                    status: root.status,
                    mayApprove: canSelfManagePlans,
                    mayPublish: canSelfPublishPlans,
                    unsent: unsent.get(root.id) ?? 0,
                  }) ? (
                    <div className="border-y p-3">
                      <PlanActions
                        planId={root.id}
                        status={root.status}
                        mayApprove={canSelfManagePlans}
                        mayPublish={canSelfPublishPlans}
                        unsent={unsent.get(root.id) ?? 0}
                      />
                    </div>
                  ) : null}
                  {current.summary && (
                    <p className="px-4 pb-3 text-sm text-muted-foreground whitespace-pre-line">
                      {current.summary}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </CollapsibleCard>

      {/* De kalender toont nu ritdata uit Strava; de brand guidelines vragen het
          merk op elk scherm waar die data staat. */}
      {extraRides.length > 0 ? <StravaAttribution /> : null}
    </div>
  );
}

/** De trainingen die de lijstweergave toont: de eerstvolgende acht. */
function upcomingListWorkouts<T extends { scheduled_at: string }>(workouts: T[], todayKey: string): T[] {
  return workouts.filter((workout) => String(workout.scheduled_at).slice(0, 10) >= todayKey).slice(0, 8);
}

function EventLink({ eventId }: { eventId: string }) {
  return (
    <Link
      href={`/events/${eventId}`}
      className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent"
    >
      <CalendarDays className="size-3" />
      Naar het event
    </Link>
  );
}
