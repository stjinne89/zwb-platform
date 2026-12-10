"use client";

// Maandweergave voor de trainer: dezelfde kalender als het lid ziet, maar de
// blokjes zijn aanklikbaar. Onder de kalender staat dan de gekozen training,
// die de trainer daar meteen kan bijstellen of in zijn geheel kan vervangen
// door een workout uit de bibliotheek.
//
// Is de training geweest, dan staat bovenaan hoe het ging: dezelfde blokken en
// cijfers als in de beoordeling en als het lid in zijn eigen kalender ziet. Het
// bewerkformulier klapt dan in; na de rit kijk je, aanpassen is de uitzondering.

import { useState } from "react";
import type { WorkoutMetricsSnapshot } from "@/lib/training/completion";
import { METHOD_LABEL_TEXT, type MethodLabel } from "@/lib/training/method-label";
import { MethodLabelBadge } from "@/components/method-label-badge";
import {
  INTENSITY_LABELS,
  plannedWorkoutIntensity,
  WORKOUT_INTENSITIES,
  type WorkoutBlock,
} from "@/lib/training/workouts";
import { replaceWorkoutFromTemplate, saveTrainerFeedback, updateWorkout } from "../../_actions";
import { BlockEditor } from "../../_components/block-editor";
import { FEEL_LABELS, formAction, publishStatusLabel } from "../../_components/format";
import {
  WorkoutCalendar,
  type CalendarWorkout,
} from "../../_components/workout-calendar";
import { OutcomePill, RideDetail, type MemberCalendarItem } from "../../_components/member-calendar";
import { useRevealOnSelect } from "../../_components/use-reveal-on-select";
import type { WorkoutOutcome } from "../../_components/completed-workouts";
import { WorkoutBlocks } from "../../_components/workout-blocks";
import { WorkoutMetricsPanel } from "../../_components/workout-metrics-panel";

/** Een gereden rit zonder training, zoals het lid hem in zijn kalender ziet. */
export type CalendarRide = MemberCalendarItem & { ride: NonNullable<MemberCalendarItem["ride"]> };

export type CalendarEditWorkout = {
  id: string;
  dateKey: string;
  /** "09:00", zoals het datum/tijd-veld van het bewerkformulier hem wil. */
  time: string;
  title: string;
  description: string | null;
  durationMinutes: number;
  intensity: string;
  targetType: string;
  blocks: WorkoutBlock[];
  skipped: boolean;
  /** Zelfde betekenis als in de kalender van het lid; zie workoutOutcome(). */
  outcome: WorkoutOutcome;
  publishStatus: string;
  /** Uit een schema dat nog concept is. */
  concept?: boolean;
  /** Een FTP-test houdt zijn eigen intensiteit; zie plannedWorkoutIntensity(). */
  testType?: string | null;
  methodLabel?: MethodLabel | null;
};

export type CalendarTemplate = {
  id: string;
  title: string;
  durationMinutes: number;
  intensity: string;
  methodLabel?: MethodLabel | null;
};

/** Wat het lid over deze training invulde, plus de feedback die er al staat. */
export type CalendarReport = {
  workoutId: string;
  rpe: number | null;
  feel: string | null;
  report: string | null;
  trainerFeedback: string | null;
  /** De momentopname bij het afronden; null zonder rit of na loslaten. */
  metrics: WorkoutMetricsSnapshot | null;
};

const FIELD = "mt-1 w-full rounded-md border bg-background px-2 py-1 text-sm";

function intensityName(intensity: string) {
  return INTENSITY_LABELS[intensity as keyof typeof INTENSITY_LABELS] ?? intensity;
}

/**
 * Eén training onder de kalender: het bewerkformulier (zelfde velden als in de
 * schemalijst), wat het lid meldde, en bij een training die
 * geweest is de cijfers.
 */
export function WorkoutEditor({
  workout,
  templates,
  report,
  ftpWatts,
}: {
  workout: CalendarEditWorkout;
  templates: CalendarTemplate[];
  report?: CalendarReport;
  ftpWatts?: number | null;
}) {
  const editForm = (
    <form
      // key op de workout: anders houdt React de ingevulde waarden vast als de
      // trainer een andere training in de kalender aanklikt.
      key={workout.id}
      action={formAction(updateWorkout)}
      className="space-y-3"
    >
      <input type="hidden" name="workout_id" value={workout.id} />
      <input type="hidden" name="target_type" value={workout.targetType} />

      <div className="grid gap-2 lg:grid-cols-[140px_100px_1fr_90px_140px]">
        <label className="text-xs text-muted-foreground">
          Datum
          <input name="date" type="date" defaultValue={workout.dateKey} className={FIELD} />
        </label>
        <label className="text-xs text-muted-foreground">
          Tijd
          <input name="time" type="time" defaultValue={workout.time} className={FIELD} />
        </label>
        <label className="text-xs text-muted-foreground">
          Titel
          <input name="title" defaultValue={workout.title} className={FIELD} />
        </label>
        <label className="text-xs text-muted-foreground">
          Minuten
          <input
            name="duration_minutes"
            type="number"
            min="1"
            max="480"
            defaultValue={workout.durationMinutes}
            className={FIELD}
          />
        </label>
        <label className="text-xs text-muted-foreground">
          Intensiteit
          <select name="intensity" defaultValue={workout.intensity} className={FIELD}>
            {WORKOUT_INTENSITIES.map((value) => (
              <option key={value} value={value}>
                {INTENSITY_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block text-xs text-muted-foreground">
        Instructie
        <textarea
          name="description"
          rows={2}
          defaultValue={workout.description ?? ""}
          className={FIELD}
        />
      </label>

      <BlockEditor
        blocks={workout.blocks}
        fallbackIntensity={workout.intensity}
        ftpWatts={ftpWatts}
      />

      <button className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-accent">
        Opslaan
      </button>
    </form>
  );
  const reportSection = (
    <div className="space-y-2 border-t pt-3">
      {report && (report.rpe != null || report.feel || report.report) ? (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Het lid meldde</p>
          <p className="text-sm">
            {[
              report.rpe != null ? `RPE ${report.rpe}` : null,
              report.feel ? (FEEL_LABELS[report.feel] ?? report.feel) : null,
            ]
              .filter(Boolean)
              .join(" · ") || "-"}
          </p>
          {report.report ? (
            <p className="rounded-md bg-muted/40 p-2 text-sm whitespace-pre-line">
              {report.report}
            </p>
          ) : null}
        </div>
      ) : null}

      <form key={`feedback-${workout.id}`} action={formAction(saveTrainerFeedback)} className="space-y-2">
        <input type="hidden" name="workout_id" value={workout.id} />
        <label className="block text-xs text-muted-foreground">
          Feedback voor het lid
          <textarea
            name="trainer_feedback"
            rows={2}
            defaultValue={report?.trainerFeedback ?? ""}
            className={FIELD}
          />
        </label>
        <button className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent">
          Feedback opslaan
        </button>
      </form>
    </div>
  );
  const replaceForm =
    templates.length > 0 ? (
      <form
        key={`replace-${workout.id}`}
        action={formAction(replaceWorkoutFromTemplate)}
        className="flex flex-wrap items-end gap-2 border-t pt-3"
      >
        <input type="hidden" name="workout_id" value={workout.id} />
        <label className="min-w-0 flex-1 text-xs text-muted-foreground">
          Vervang door bibliotheek-workout
          <select name="template_id" className={FIELD} defaultValue="">
            <option value="" disabled>
              Kies een workout
            </option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.title} - {template.durationMinutes} min - {intensityName(template.intensity)}
                {template.methodLabel ? ` - ${METHOD_LABEL_TEXT[template.methodLabel]}` : ""}
              </option>
            ))}
          </select>
        </label>
        <button className="rounded-md border px-3 py-2 text-sm font-medium hover:bg-accent">
          Vervangen
        </button>
      </form>
    ) : null;

  // Nog te rijden: aanpassen staat voorop.
  if (workout.outcome === "gepland") {
    return (
      <div className="mt-4 space-y-4 rounded-md border bg-background/60 p-4">
        {editForm}
        {reportSection}
        {replaceForm}
      </div>
    );
  }

  // Geweest: eerst hoe het ging, zoals in de beoordeling.
  return (
    <div className="mt-4 space-y-4 rounded-md border bg-background/60 p-4">
      <WorkoutBlocks blocks={workout.blocks} ftpWatts={ftpWatts} variant="compact" />
      {report?.metrics ? (
        <WorkoutMetricsPanel
          metrics={report.metrics}
          description={workout.description}
          blocks={workout.blocks}
          ftpWatts={ftpWatts}
          rpe={report.rpe}
        />
      ) : null}
      {reportSection}
      <details key={`aanpassen-${workout.id}`} className="rounded-md border p-3">
        <summary className="cursor-pointer text-sm font-medium">Training aanpassen</summary>
        <div className="mt-3 space-y-4">
          {editForm}
          {replaceForm}
        </div>
      </details>
    </div>
  );
}

export function TrainerWorkoutCalendar({
  workouts,
  templates,
  reports = [],
  rides = [],
  todayKey,
  ftpWatts,
}: {
  workouts: CalendarEditWorkout[];
  templates: CalendarTemplate[];
  reports?: CalendarReport[];
  /** Ritten waar geen training tegenover stond; alleen te bekijken. */
  rides?: CalendarRide[];
  todayKey: string;
  /** Voor de vermogensbanden in de blokkenbalk. */
  ftpWatts?: number | null;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = workouts.find((workout) => workout.id === selectedId) ?? null;
  const selectedRide = rides.find((ride) => ride.id === selectedId) ?? null;
  const detailRef = useRevealOnSelect<HTMLDivElement>(
    selected || selectedRide ? selectedId : null,
  );

  const planned = (workout: CalendarEditWorkout) =>
    plannedWorkoutIntensity(
      { intensity: workout.intensity, structure_json: workout.blocks, test_type: workout.testType },
      ftpWatts ?? null,
    );
  const cells: CalendarWorkout[] = workouts.map((workout) => {
    const { intensity, label } = planned(workout);
    return {
      id: workout.id,
      dateKey: workout.dateKey,
      title: workout.title,
      durationMinutes: workout.durationMinutes,
      intensity,
      intensityLabel: label,
      source: "zwb",
      skipped: workout.skipped,
      missed: workout.outcome === "gemist",
      concept: workout.concept,
      methodLabel: workout.methodLabel,
    };
  });
  for (const ride of rides) {
    cells.push({
      id: ride.id,
      dateKey: ride.dateKey,
      title: ride.title,
      durationMinutes: ride.durationMinutes,
      intensity: ride.intensity,
      source: "rit",
    });
  }

  return (
    <div>
      <WorkoutCalendar
        workouts={cells}
        todayKey={todayKey}
        onSelect={(id) => setSelectedId((current) => (current === id ? null : id))}
        selectedId={selectedId}
      />
      <div ref={detailRef} tabIndex={-1} className="scroll-mt-20 px-4 pb-4 outline-none">
        {selectedRide ? (
          <div className="mt-4 rounded-md border bg-background/60 p-4">
            <RideDetail item={selectedRide} readOnly />
          </div>
        ) : selected ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {selected.title}
                <MethodLabelBadge label={selected.methodLabel} />
                {selected.outcome === "gepland" ? null : (
                  <OutcomePill
                    outcome={selected.outcome}
                    metrics={reports.find((row) => row.workoutId === selected.id)?.metrics ?? null}
                  />
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {selected.dateKey} - {selected.durationMinutes} min -{" "}
                {planned(selected).label}
                {selected.concept
                  ? " - Concept"
                  : !selected.skipped && publishStatusLabel(selected.publishStatus)
                    ? ` - ${publishStatusLabel(selected.publishStatus)}`
                    : ""}
              </p>
            </div>
            <WorkoutEditor
              workout={selected}
              templates={templates}
              report={reports.find((row) => row.workoutId === selected.id)}
              ftpWatts={ftpWatts}
            />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Klik een training in de kalender om hem aan te passen.
          </p>
        )}
      </div>
    </div>
  );
}
