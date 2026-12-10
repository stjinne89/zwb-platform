"use client";

// Een rit of training die het lid zelf vastlegt. Clubritten en wedstrijden
// lopen via de kalender (EventChoice). Een eigen training kan een workout uit
// de bibliotheek zijn: eerst duur, dan intensiteit, dan een workout die erbij
// past (extend-workout.ts vult een korte intervaltraining aan met duur).
// Anders is het een vrij blok zonder structuur. Het schema plant er daarna
// omheen. Een eigen rit kan een geplakte Zwift-link krijgen: dan vult het
// formulier naam, start, duur en zwaarte in (own-ride-zwift.ts), en blijft het
// event in het eigen schema, buiten de clubkalender.

import Link from "next/link";
import { useCallback, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { EvidenceBadge } from "@/components/evidence-badge";
import { MethodLabelBadge } from "@/components/method-label-badge";
import { Button } from "@/components/ui/button";
import {
  extendWithEndurance,
  extraEnduranceMinutes,
  ownWorkoutShortlist,
} from "@/lib/training/extend-workout";
import { TRAINING_FORMS } from "@/lib/training/training-forms";
import { INTENSITY_LABELS, type WorkoutIntensity } from "@/lib/training/workouts";
import type { OwnWorkoutOption } from "@/lib/training/own-workouts";
import { lookupOwnRideZwift, planOwnRide } from "../_actions";
import { AdjustTodayLink } from "./adjust-today-link";
import { useAiDraftPoll } from "./use-ai-draft-poll";
import { WorkoutBlocks } from "./workout-blocks";

const FIELD =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring";

const KINDS = [
  { value: "rit", label: "Eigen rit" },
  { value: "eigen", label: "Eigen training" },
] as const;

const EFFORTS = [
  { value: "rustig", label: "Rustig" },
  { value: "duur", label: "Duur" },
  { value: "tempo", label: "Tempo" },
  { value: "zwaar", label: "Zwaar" },
] as const;

/** Zwaarte van een vrij blok bij een eigen training zonder gekozen workout. */
function effortFor(intensity: WorkoutIntensity) {
  if (intensity === "recovery") return "rustig";
  if (intensity === "endurance") return "duur";
  if (intensity === "tempo") return "tempo";
  return "zwaar";
}

const MIN_MINUTES = 15;
const MAX_MINUTES = 480;

function minutesLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} uur`;
  return `${hours}u ${String(rest).padStart(2, "0")}`;
}

export function PlanRideForm({
  todayKey,
  workouts,
  ftpWatts,
}: {
  todayKey: string;
  /** Bibliotheekworkouts voor een eigen training (own-workouts.ts). */
  workouts: OwnWorkoutOption[];
  ftpWatts?: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<string>("rit");
  const [templateId, setTemplateId] = useState("");
  const [effort, setEffort] = useState<string>("duur");
  const [formSlug, setFormSlug] = useState("duur");
  const [duration, setDuration] = useState(90);
  const [date, setDate] = useState(todayKey);
  const [time, setTime] = useState("09:00");
  const [zwiftLink, setZwiftLink] = useState("");
  const [zwiftEvent, setZwiftEvent] = useState<{ title: string; url: string } | null>(null);
  const [zwiftError, setZwiftError] = useState<string | null>(null);
  const [zwiftLooking, setZwiftLooking] = useState(false);
  const [lookedUp, setLookedUp] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  // Een rit voor vandaag: de rest van vandaag volgt pas na de herziening van
  // vannacht, "Pas vandaag aan" kan het meteen.
  const [touchesToday, setTouchesToday] = useState(false);

  const onCompleted = useCallback(() => {
    setResult("Ingepland. Je schema is eromheen bijgewerkt.");
  }, []);
  const poll = useAiDraftPoll({
    onCompleted,
    failureMessage: "Bijwerken van je schema is mislukt.",
  });

  const busy = saving || poll.pending || zwiftLooking;
  const withZwift = kind === "rit";

  async function lookupZwift(link: string) {
    const trimmed = link.trim();
    if (trimmed === lookedUp) return;
    setLookedUp(trimmed);
    setZwiftError(null);
    setZwiftEvent(null);
    if (!trimmed) return;
    setZwiftLooking(true);
    try {
      const outcome = await lookupOwnRideZwift(trimmed);
      if (!outcome.ok) {
        setZwiftError(outcome.error);
        return;
      }
      const { prefill } = outcome;
      setZwiftEvent({ title: prefill.title, url: prefill.externalUrl });
      if (prefill.date) setDate(prefill.date);
      if (prefill.time) setTime(prefill.time);
      if (prefill.durationMinutes) setDuration(prefill.durationMinutes);
      if (prefill.effort) setEffort(prefill.effort);
    } catch {
      setZwiftError("Zwift-event ophalen faalde.");
    } finally {
      setZwiftLooking(false);
    }
  }
  const formChoices = TRAINING_FORMS.filter((form) =>
    workouts.some((option) => option.form === form.slug),
  );
  // Zonder bibliotheek blijft een eigen training een vrij blok met Zwaarte.
  const byForm = kind === "eigen" && formChoices.length > 0;
  const activeForm = formChoices.find((form) => form.slug === formSlug) ?? formChoices[0];
  const shortlist = byForm ? ownWorkoutShortlist(workouts, activeForm.slug, duration) : [];
  const workout = shortlist.find((option) => option.id === templateId) ?? null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    poll.setError(null);
    setResult(null);
    setTouchesToday(false);

    const formData = new FormData(event.currentTarget);
    formData.set("kind", kind);
    formData.set("effort", byForm ? effortFor(activeForm.intensity) : effort);
    formData.set("duration_minutes", String(duration));
    if (workout) formData.set("template_id", workout.id);
    if (withZwift && zwiftLink.trim()) {
      formData.set("zwift_link", zwiftLink.trim());
      if (zwiftEvent) formData.set("title", zwiftEvent.title);
    }

    setSaving(true);
    try {
      const outcome = await planOwnRide(formData);
      if (!outcome.ok) {
        poll.setError(outcome.error);
        return;
      }
      setOpen(false);
      setZwiftLink("");
      setZwiftEvent(null);
      setLookedUp("");
      if (outcome.generationId) {
        setResult("Ingepland. Je schema wordt eromheen bijgewerkt…");
        poll.watch(outcome.generationId);
      } else {
        setResult(
          outcome.replanScheduled
            ? "Ingepland. Je schema wordt er vannacht omheen bijgewerkt."
            : "Ingepland.",
        );
        setTouchesToday(Boolean(outcome.replanScheduled) && date === todayKey);
      }
    } catch {
      poll.setError("Rit inplannen is mislukt.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <CalendarPlus className="size-5 text-primary" />
          Rit inplannen
        </h2>
        <Button type="button" size="sm" onClick={() => setOpen(true)} disabled={busy}>
          {busy ? "Bezig…" : "Inplannen"}
        </Button>
        {poll.error && <p className="w-full text-sm text-destructive">{poll.error}</p>}
        {result && (
          <p className="w-full text-sm text-primary">
            {result}
            {touchesToday ? (
              <>
                {" "}
                <AdjustTodayLink />
              </>
            ) : null}
          </p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="flex items-center gap-2 font-semibold">
        <CalendarPlus className="size-5 text-primary" />
        Rit inplannen
      </h2>

      <div>
        <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Soort
        </span>
        <div className="flex flex-wrap gap-1.5">
          {KINDS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setKind(option.value)}
              className={`rounded-md border px-3 py-1.5 text-sm transition ${
                kind === option.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:border-primary/40"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {withZwift ? (
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Zwift-link (optioneel)
          </span>
          <input
            type="text"
            inputMode="url"
            value={zwiftLink}
            placeholder="https://www.zwift.com/events/view/…"
            onChange={(event) => setZwiftLink(event.target.value)}
            onPaste={(event) => {
              const pasted = event.clipboardData.getData("text");
              if (pasted) void lookupZwift(pasted);
            }}
            onBlur={() => void lookupZwift(zwiftLink)}
            className={FIELD}
          />
          {zwiftLooking ? (
            <span className="mt-1 block text-xs text-muted-foreground">Ophalen…</span>
          ) : zwiftError ? (
            <span className="mt-1 block text-xs text-destructive">{zwiftError}</span>
          ) : zwiftEvent ? (
            <a
              href={zwiftEvent.url}
              target="_blank"
              rel="noreferrer"
              className="mt-1 block truncate text-xs text-primary hover:underline"
            >
              {zwiftEvent.title}
            </a>
          ) : null}
        </label>
      ) : null}

      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Duur
          </span>
          <span className="text-sm tabular-nums">{minutesLabel(duration)}</span>
        </div>
        <input
          type="range"
          min={MIN_MINUTES}
          max={MAX_MINUTES}
          step={5}
          value={duration}
          onChange={(event) => setDuration(Number(event.target.value))}
          className="h-2 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary"
        />
      </div>

      {byForm ? (
        <>
          <div>
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Intensiteit
            </span>
            <div className="flex flex-wrap gap-1.5">
              {formChoices.map((form) => (
                <button
                  key={form.slug}
                  type="button"
                  onClick={() => {
                    setFormSlug(form.slug);
                    setTemplateId("");
                  }}
                  className={`rounded-md border px-3 py-1.5 text-sm transition ${
                    activeForm.slug === form.slug
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background hover:border-primary/40"
                  }`}
                >
                  {form.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Workout
            </span>
            {/* Zelfde weergave als de workout-bibliotheek bij de trainer. */}
            <ul className="max-h-[28rem] divide-y overflow-y-auto rounded-md border bg-background/60">
              {shortlist.map((option) => {
                const chosen = option.id === templateId;
                const extra = extraEnduranceMinutes(option.form, option.durationMinutes, duration);
                return (
                  <li key={option.id} className={`p-3 ${chosen ? "bg-primary/10" : ""}`}>
                    <div className="grid gap-2 lg:grid-cols-[1fr_auto] lg:items-center">
                      <div className="min-w-0">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium">{option.title}</p>
                          {option.support ? (
                            <Link
                              href={`/zwbeter-worden/kennis/${option.support.slug}`}
                              title={option.support.title}
                              className="rounded-full transition hover:opacity-80"
                            >
                              <EvidenceBadge evidence={option.support.evidence} />
                            </Link>
                          ) : null}
                          <MethodLabelBadge label={option.methodLabel} />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {extra > 0
                            ? `${option.durationMinutes} + ${extra} min duur`
                            : `${option.durationMinutes} min`}
                          {" · "}
                          {INTENSITY_LABELS[option.intensity] ?? option.intensity}
                          {option.description ? ` · ${option.description}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-pressed={chosen}
                        onClick={() => setTemplateId(chosen ? "" : option.id)}
                        className={`justify-self-start rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                          chosen
                            ? "border-primary bg-primary text-primary-foreground"
                            : "hover:bg-accent"
                        }`}
                      >
                        {chosen ? "Gekozen" : "Kies"}
                      </button>
                    </div>
                    <WorkoutBlocks
                      blocks={extendWithEndurance(option.blocks, extra)}
                      ftpWatts={ftpWatts}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      ) : (
        <div>
          <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Zwaarte
          </span>
          <div className="flex flex-wrap gap-1.5">
            {EFFORTS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setEffort(option.value)}
                className={`rounded-md border px-3 py-1.5 text-sm transition ${
                  effort === option.value
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background hover:border-primary/40"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Datum
          </span>
          <input
            name="date"
            type="date"
            required
            value={date}
            min={todayKey}
            onChange={(event) => setDate(event.target.value)}
            className={FIELD}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Starttijd
          </span>
          <input
            name="time"
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            className={FIELD}
          />
        </label>
      </div>

      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Notitie (optioneel)
        </span>
        <input name="note" placeholder="bv. rondje met de buren" className={FIELD} />
      </label>

      {poll.error && <p className="text-sm text-destructive">{poll.error}</p>}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? "Bezig…" : "Zet in mijn schema"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setOpen(false);
            poll.setError(null);
          }}
          disabled={busy}
        >
          Annuleer
        </Button>
      </div>
    </form>
  );
}
