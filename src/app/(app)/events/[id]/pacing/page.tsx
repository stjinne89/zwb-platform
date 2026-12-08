import { notFound, redirect } from "next/navigation";
import { BackLink, PageHeader } from "@/components/app-ui";
import { CP_SOURCE_LABELS } from "@/lib/pacing/cp";
import { loadPacingPage } from "@/lib/pacing/session";
import {
  FORMAT_LABELS,
  POWERUP_LABELS,
  wheelTestFrame,
  type BikeKind,
  type BikePart,
} from "@/lib/pacing/zwift-setup";
import { RideSetupForm, type FrameOption } from "./_components/ride-setup";
import { PacingEditor } from "./_components/pacing-editor";
import { PacingBikeAdvice } from "./_components/bike-advice";
import { RouteShape } from "../_components/route-shape";
import { GenerateButton } from "./_components/generate-button";
import {
  AdoptButton,
  RecomputeButton,
  ShareToggle,
  TargetDayToggle,
  TargetTimeForm,
} from "./_components/plan-controls";
import { TARGET_DAY_PCT } from "@/lib/pacing/target-day";
import { getRequestAccess } from "@/lib/auth/request";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { assessPacingTarget } from "@/lib/pacing/target-assessment";
import { goalTargetForEvent } from "@/lib/training/goal-forecast";
import { VERDICT_LABELS } from "@/lib/training/goal-target-time";
import { TargetAssessmentRows, VerdictBadge } from "@/components/target-assessment";

export const dynamic = "force-dynamic";

function hhmm(seconds: number) {
  const total = Math.round(seconds / 60);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return hours > 0 ? `${hours}u ${String(minutes).padStart(2, "0")}m` : `${minutes} min`;
}

export default async function PacingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fietsen?: string }>;
}) {
  const { id } = await params;
  const garageOnly = (await searchParams).fietsen === "garage";

  const access = await getRequestAccess();
  if (!access.user) redirect("/login");

  const result = await loadPacingPage(id, { garageOnly });
  if (!result.ok) {
    // Een event dat niet bestaat is een 404; alle andere redenen (geen route,
    // profiel nog niet opgehaald) zijn een normale toestand met uitleg.
    if (result.error === "Event bestaat niet.") notFound();
    return (
      <div className="space-y-4">
        <BackLink href={`/events/${id}`} label="Event" />
        <PageHeader title="Pacingplan" />
        <section className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          {result.error}
        </section>
      </div>
    );
  }

  const { event, loaded, rider, plan, staleness, sharedPlans, similarRides, zwift, ride, bikeAdvice, garage } =
    result.data;
  const summary = plan.summary;
  // Hoe ver het lid van de doeltijd af zit, en of er al een trainingsdoel met
  // doeltijd aan dit event hangt.
  const assessment = assessPacingTarget(result.data);
  const goalTarget = await goalTargetForEvent(
    await createClient(),
    result.data.userId,
    id,
  ).catch(() => null);
  const bikes = zwift ? bikeOptions(zwift.parts) : null;

  return (
    <div className="space-y-6">
      <BackLink href={`/events/${id}`} label="Event" />

      <PageHeader
        title="Pacingplan"
        actions={
          <GenerateButton eventId={id} targetSeconds={summary?.targetTime?.seconds ?? null} />
        }
      />

      <section className="rounded-lg border bg-card p-4">
        <h2 className="font-semibold">{event.title}</h2>
        {(event.type === "zrl" || event.type === "ladder") && event.team_id && (
          <Link
            href={`/events/${id}/briefing?briefje=plan`}
            className="float-right text-sm underline underline-offset-2"
          >
            Racebriefje
          </Link>
        )}
        <p className="text-sm text-muted-foreground">
          {loaded.routeName ?? "Eigen route"}
          {loaded.world ? ` · ${loaded.world}` : ""}
          {` · ${loaded.route.totalKm.toFixed(1)} km`}
          {loaded.route.accents.length > 0
            ? ` · ${loaded.route.accents.length} accent(en)`
            : ""}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Gerekend met CP {rider.targetDay?.baseCpWatts ?? rider.model.cpWatts} W en W′{" "}
          {Math.round((rider.targetDay?.baseWPrimeJoules ?? rider.model.wPrimeJoules) / 100) / 10} kJ op{" "}
          {rider.model.weightKg} kg
          {rider.model.weightEstimated ? (
            <>
              {" ("}
              <Link
                href="/profiel?weergave=bewerken"
                className="text-foreground underline underline-offset-2"
              >
                gewicht ontbreekt
              </Link>
              {")"}
            </>
          ) : null}
          {" — "}
          {CP_SOURCE_LABELS[rider.model.source]}
          {rider.model.wPrimeSource === "intervals" && rider.model.source !== "intervals"
            ? ", W′ uit intervals.icu"
            : ""}
          {rider.targetDay ? `, doeldag +${rider.targetDay.pct} %` : ""}
          {rider.durability
            ? `. Na een berg werk zakt je drempel volgens je vermoeidheidscurves met ${Math.round(rider.durability.maxFadePct)}%.`
            : "."}
        </p>
        <div className="mt-3">
          <TargetDayToggle eventId={id} on={rider.targetDay != null} pct={TARGET_DAY_PCT} />
        </div>
        {loaded.route.leadInApproximated && (
          <p className="mt-1 text-xs text-muted-foreground">
            De lead-in is als gelijkmatige helling benaderd.
          </p>
        )}
      </section>

      {zwift && ride && bikes && (
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <div>
            <h2 className="font-semibold">Opzet</h2>
            <p className="text-sm text-muted-foreground">
              {[
                FORMAT_LABELS[ride.physics.format],
                zwift.constraints.drafting ? "met slipstream" : "zonder slipstream",
                ride.physics.powerups.length > 0
                  ? ride.physics.powerups.map((id) => POWERUP_LABELS[id]).join(", ")
                  : "geen powerups",
              ].join(" · ")}
            </p>
          </div>
          <RideSetupForm
            key={JSON.stringify(ride.setup)}
            eventId={id}
            setup={ride.setup}
            frames={bikes.frames}
            wheels={bikes.wheels}
            ttBikesAllowed={zwift.constraints.ttBikesAllowed}
            forcedWheels={zwift.constraints.forcedWheels}
            upgradesDisabled={zwift.constraints.upgradesDisabled}
            garageStages={garage?.frames ?? null}
          />
          {bikeAdvice && bikeAdvice.best.length > 0 && (
            <PacingBikeAdvice
              eventId={id}
              setup={ride.setup}
              advice={bikeAdvice}
              garage={garage ? (garageOnly ? "alleen" : "alle") : null}
            />
          )}
        </section>
      )}

      {staleness.stale && (
        <section className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-4">
          <p className="font-medium">Dit plan is verouderd</p>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {staleness.messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <RecomputeButton eventId={id} />
            <GenerateButton eventId={id} targetSeconds={summary?.targetTime?.seconds ?? null} />
          </div>
        </section>
      )}

      {summary?.strategy && (
        <section className="rounded-lg border bg-card p-4">
          <p>{summary.strategy}</p>
          {summary.risks && summary.risks.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
              {summary.risks.map((risk) => (
                <li key={risk}>{risk}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {summary?.notes && summary.notes.length > 0 && (
        <section className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          <ul className="space-y-0.5">
            {summary.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      )}

      {loaded.shape && (
        <section className="rounded-lg border bg-card p-4">
          <RouteShape shape={loaded.shape} name={loaded.routeName} />
        </section>
      )}

      <PacingEditor
        eventId={id}
        route={loaded.route}
        model={rider.model}
        initialSegments={plan.segments}
        initialNotes={plan.notes}
        durability={rider.durability}
        ride={ride?.physics ?? null}
      />

      <section className="space-y-3 rounded-lg border bg-card p-4">
        <TargetTimeForm
          eventId={id}
          current={summary?.targetTime ?? null}
          manual={plan.source === "manual"}
        />
        {summary?.targetTime ? (
          <div className="space-y-1 text-sm text-muted-foreground">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Doel {hhmm(summary.targetTime.seconds)}, plan {hhmm(summary.totalSeconds)}
                {summary.targetTime.reachable
                  ? ""
                  : ` · snelste haalbare ${hhmm(summary.targetTime.fastestSeconds)}`}
              </span>
              {assessment ? <VerdictBadge verdict={assessment.verdict} /> : null}
            </p>
            {assessment ? (
              <dl className="grid gap-1">
                <TargetAssessmentRows
                  cpWatts={assessment.cpWatts}
                  requiredCpWatts={assessment.requiredCpWatts}
                  requiredGainPct={assessment.requiredGainPct}
                  realisticGainPct={assessment.realisticGainPct}
                  secondsPerCpPct={assessment.secondsPerCpPct}
                  secondsPerKg={assessment.secondsPerKg}
                  untilLabel="tot het event"
                />
              </dl>
            ) : null}
          </div>
        ) : null}
        {goalTarget ? (
          <p className="text-sm text-muted-foreground">
            <Link href="/zwbeter-worden/doelen" className="text-foreground underline-offset-2 hover:underline">
              Trainingsdoel
            </Link>
            {`: doeltijd ${hhmm(goalTarget.targetSeconds)}`}
            {goalTarget.latest
              ? ` · prognose ${hhmm(goalTarget.latest.predicted_seconds)} · ${VERDICT_LABELS[goalTarget.latest.verdict].toLowerCase()}`
              : ""}
          </p>
        ) : null}
        <ShareToggle eventId={id} shared={plan.shared} />
      </section>

      {similarRides.length > 0 && (
        <section className="rounded-lg border bg-card">
          <h2 className="border-b p-4 font-semibold">Hier lijkt het op</h2>
          <ul className="divide-y">
            {similarRides.map((scored) => (
              <li key={scored.ride.id} className="p-4">
                <p className="font-medium">{scored.ride.name}</p>
                <p className="text-sm text-muted-foreground">
                  {new Date(scored.ride.date).toLocaleDateString("nl-NL", {
                    dateStyle: "medium",
                    timeZone: "Europe/Amsterdam",
                  })}
                  {` · ${scored.ride.distanceKm.toFixed(0)} km · ${Math.round(scored.ride.elevationM)} hm · ${hhmm(scored.ride.movingSeconds)}`}
                  {scored.wattsUsed ? ` · ${Math.round(scored.wattsUsed)} W` : ""}
                </p>
                {scored.reasons.length > 0 && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {scored.reasons.join(" · ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {sharedPlans.length > 0 && (
        <section className="rounded-lg border bg-card">
          <h2 className="border-b p-4 font-semibold">Plannen van clubgenoten</h2>
          <ul className="divide-y">
            {sharedPlans.map((shared) => (
              <li
                key={shared.planId}
                className="flex flex-wrap items-center justify-between gap-2 p-4"
              >
                <div className="min-w-0">
                  <p className="font-medium">{shared.ownerName}</p>
                  <p className="text-sm text-muted-foreground">
                    {shared.summary
                      ? `${hhmm(shared.summary.totalSeconds)} · ${shared.summary.avgWkg.toFixed(2)} w/kg gem. · ${shared.segments.length} stukken`
                      : `${shared.segments.length} stukken`}
                    {shared.stale ? " · verouderd" : ""}
                  </p>
                  {shared.setup && (
                    <p className="text-sm text-muted-foreground">
                      {FORMAT_LABELS[shared.setup.format]} · {shared.setup.frame ?? "Zwift Carbon"}
                      {shared.setup.stage > 0 ? ` (stage ${shared.setup.stage})` : ""}
                      {shared.setup.wheels ? ` · ${shared.setup.wheels}` : ""}
                    </p>
                  )}
                </div>
                <AdoptButton
                  eventId={id}
                  planId={shared.planId}
                  ownerName={shared.ownerName}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Frames met hun upgradeniveaus en wielen per fietstype, voor de keuzelijsten. */
function bikeOptions(parts: BikePart[]): {
  frames: FrameOption[];
  wheels: Partial<Record<BikeKind, string[]>>;
} {
  const frames = new Map<string, FrameOption>();
  for (const part of parts) {
    if (part.part !== "frame") continue;
    const entry = frames.get(part.name) ?? {
      name: part.name,
      kind: part.kind,
      stages: [],
      fixedWheels: part.fixedWheels === true,
    };
    entry.stages.push(part.stage);
    frames.set(part.name, entry);
  }
  const wheels: Partial<Record<BikeKind, string[]>> = {};
  for (const kind of ["road", "tt", "gravel"] as BikeKind[]) {
    const testFrame = wheelTestFrame(kind);
    wheels[kind] = parts
      .filter((part) => part.part === "wheel" && part.testFrame === testFrame)
      .map((part) => part.name)
      .sort((a, b) => a.localeCompare(b));
  }
  return {
    frames: [...frames.values()].sort((a, b) => a.name.localeCompare(b.name)),
    wheels,
  };
}

