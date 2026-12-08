import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BackLink, EmptyState, SectionHeader } from "@/components/app-ui";
import { Button } from "@/components/ui/button";
import { ResponsiveTable, type ResponsiveColumn } from "@/components/ui/responsive-table";
import { createClient } from "@/lib/supabase/server";
import { getRequestAccess, getRequestUser } from "@/lib/auth/request";
import { loadRaceBriefing, type BriefingView, type OwnBriefingRider } from "@/lib/race-briefing/load";
import { loadLadderBriefing } from "@/lib/club-ladder/event-briefing";
import { FORMAT_LABELS } from "@/lib/race-briefing/rules";
import { cleanRiderName, ROLE_LABELS } from "@/lib/race-briefing/field";
import { climbSeconds } from "@/lib/race-briefing/route";
import { climbLabel, durationLabel, km } from "@/lib/race-briefing/tips";
import { cn } from "@/lib/utils";
import { History } from "../_components/zrl-expected-tables";
import { ZwiftRouteSection } from "../_components/zwift-route-section";
import { BikeAdviceList, type BikeAdviceRow } from "../_components/bike-advice-list";
import { saveRaceBriefing } from "./_actions";
import { RaceSheet } from "./_components/race-sheet";
import { ShareableSheet } from "./_components/share-sheet";
import { SheetEditor } from "./_components/sheet-editor";
import { PacingSheetPaper } from "./_components/pacing-sheet";
import { hasOwnPlan, loadPacingSheet } from "@/lib/pacing/session";
import { buildPacingSheet } from "@/lib/pacing/sheet";
import type { ClubEventRow } from "@/lib/training/events";
import { EventRidePlan } from "../../../zwbeter-worden/_components/ride-plan-view";
import {
  loadEventRidePlan,
  requireViewer,
  todayKeyAmsterdam,
  type EventRidePlan as EventRidePlanData,
} from "../../../zwbeter-worden/voeding/_data";

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ briefje?: string }> };

export const dynamic = "force-dynamic";
// Na het antwoord ververst de pagina de ZRS van de groep bij Zwift (één profiel
// tegelijk, ±20 s); zie lib/race-briefing/metrics.ts.
export const maxDuration = 30;

export const metadata: Metadata = { title: "Racebriefing" };

const FIELD =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring";

const dateLabel = new Intl.DateTimeFormat("nl-NL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Amsterdam",
});

const nl1 = new Intl.NumberFormat("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nl2 = new Intl.NumberFormat("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wkg = (value: number | null | undefined) => (value == null ? "—" : nl2.format(value));
const pct = (gradient: number) => `${nl1.format(gradient * 100)} %`;

/** Plan en rollen voor het racebriefje; alleen voor wie het team beheert. */
function PlanForm({ view }: { view: BriefingView }) {
  if (!view.canEdit) return null;
  // Bij een ploegentijdrit komen de beurten uit de TTT Planner.
  const inPen = view.format === "ttt" ? [] : view.own.filter((r) => r.inPen);
  return (
    <section className="space-y-3">
      <SectionHeader title={view.format === "ttt" ? "Plan" : "Plan en rollen"} />
      <form action={saveRaceBriefing} className="space-y-3 rounded-lg border bg-card p-3">
        <input type="hidden" name="event_id" value={view.event.id} />
        <label htmlFor="briefing-plan" className="sr-only">
          Plan
        </label>
        <textarea id="briefing-plan" name="plan" rows={5} maxLength={4000} defaultValue={view.plan?.text ?? ""} placeholder="Plan" className={FIELD} />
        {inPen.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {inPen.map((r) => (
              <label key={r.zwiftId} className="text-sm">
                <span className="mb-1 block font-medium">{cleanRiderName(r.name)}</span>
                <input
                  id={`briefing-role-${r.zwiftId}`}
                  name={`role_${r.zwiftId}`}
                  maxLength={60}
                  defaultValue={r.captainRole ?? ""}
                  placeholder={ROLE_LABELS[r.role]}
                  className={FIELD}
                />
              </label>
            ))}
          </div>
        )}
        <Button type="submit" size="sm">
          Opslaan
        </Button>
      </form>
    </section>
  );
}

function RouteKeyPointsTable({ view }: { view: BriefingView }) {
  if (!view.route) return null;
  const { keyPoints } = view.route;
  const category = view.division?.category ?? null;
  const rows = keyPoints.climbs.map((climb) => {
    const descent = keyPoints.descentsIntoClimbs.find((d) => d.climb === climb)?.descent ?? null;
    const finale = keyPoints.finale.kind === "climb" && keyPoints.finale.climb === climb;
    return { climb, descent, finale };
  });
  if (rows.length === 0) return null;
  const columns: Array<ResponsiveColumn<(typeof rows)[number]>> = [
    { key: "km", header: "Km", cell: (r) => `${nl1.format(r.climb.startKm)}–${nl1.format(r.climb.endKm)}`, secondary: true },
    { key: "name", header: "Klim", cell: (r) => <span className="font-medium">{climbLabel(r.climb)}</span>, primary: true },
    { key: "gain", header: "Hoogte", cell: (r) => `${r.climb.gainM} m`, align: "right" },
    { key: "grade", header: "Gem. / steilst", cell: (r) => `${pct(r.climb.avgGradient)} / ${pct(r.climb.maxGradient)}`, align: "right" },
    { key: "time", header: "Kop", cell: (r) => durationLabel(climbSeconds(r.climb, category)), align: "right" },
    {
      key: "note",
      header: "",
      cell: (r) =>
        r.descent ? `na ${r.descent.dropM} m afdalen` : r.finale && keyPoints.finale.kind === "climb" ? `finale, nog ${km(keyPoints.finale.runInKm)}` : "",
    },
  ];
  return <ResponsiveTable columns={columns} rows={rows} rowKey={(r) => String(r.climb.startKm)} />;
}

function Bikes({ view }: { view: BriefingView }) {
  if (!view.bikes) return null;
  const { advice, wkg: riderWkg, own, hasGarage } = view.bikes;
  const reference = advice.best.some((row) => row.frame === advice.current.frame && row.wheels === advice.current.wheels);
  const rows: BikeAdviceRow[] = reference ? advice.best : [...advice.best, advice.current];
  if (own) rows.push({ ...own, label: "Jij", showStage: true });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">
          Snelste fiets{" "}
          <span className="font-normal text-muted-foreground">
            · stage {advice.stage ?? 0} · {nl1.format(riderWkg)} W/kg
          </span>
        </p>
        <Link href="/mijn-garage/zwift" className="text-sm underline underline-offset-2">
          {hasGarage ? "Mijn garage" : "Garage invullen"}
        </Link>
      </div>
      <BikeAdviceList rows={rows} baseSeconds={advice.best[0].seconds} />
    </div>
  );
}

/** "2e · 380 W · 45 s"; zonder plan of zonder beurt een streepje. */
function pullLabel(rider: OwnBriefingRider): string {
  const pull = rider.pull;
  if (!pull) return "—";
  if (pull.seconds === 0) return `${pull.order}e · geen beurten`;
  return [`${pull.order}e`, pull.watts != null ? `${pull.watts} W` : null, pull.seconds != null ? `${pull.seconds} s` : null].filter(Boolean).join(" · ");
}

function OwnTable({ view }: { view: BriefingView }) {
  const velo = view.zwiftRacing;
  const ttt = view.format === "ttt";
  const columns: Array<ResponsiveColumn<OwnBriefingRider>> = [
    {
      key: "name",
      header: "Renner",
      primary: true,
      cell: (r) => (
        <span className="font-medium">
          {r.name}
          {!r.inPen && <span className="ml-2 text-xs font-normal text-muted-foreground">niet in de groep</span>}
        </span>
      ),
    },
    ttt
      ? { key: "pull", header: "Beurt", cell: (r) => <span className="tabular-nums">{pullLabel(r)}</span> }
      : { key: "role", header: "Rol", cell: (r) => r.captainRole ?? <span className="text-muted-foreground">{ROLE_LABELS[r.role]}</span> },
    ...(ttt
      ? [{ key: "m20", header: "20 min", cell: (r: OwnBriefingRider) => wkg(r.metrics?.power?.m20), align: "right" as const }]
      : [{ key: "expected", header: "Verwacht", cell: (r: OwnBriefingRider) => r.expectedPlace ?? "—", align: "right" as const }]),
    { key: "zrs", header: "ZRS", cell: (r) => r.metrics?.racingScore ?? "—", align: "right" },
    ...(velo ? [{ key: "velo", header: "vELO", cell: (r: OwnBriefingRider) => (r.velo ? Math.round(r.velo) : "—"), align: "right" as const }] : []),
    {
      key: "zftp",
      header: "zFTP / zMAP",
      cell: (r) => (
        <span className={cn(r.limits.status === "near" && "text-amber-600", r.limits.status === "over" && "font-semibold text-destructive")}>
          {wkg(r.zftpWkg)} / {wkg(r.zmapWkg)}
        </span>
      ),
      align: "right",
    },
    { key: "history", header: view.historyLabels.join(" · ") || "Eerder", cell: (r) => <History labels={view.historyLabels} places={r.history} />, align: "right" },
  ];
  return <ResponsiveTable columns={columns} rows={view.own} rowKey={(r) => String(r.zwiftId)} minWidth={640} />;
}

/** "racebriefje-bdev-2026-10-20.png" */
function sheetFileName(view: BriefingView): string {
  const team = (view.event.teamName ?? "team").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const day = new Date(view.event.startAt).toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  return `racebriefje-${team}-${day}.png`;
}

/** Ploeg of Mijn plan; alleen wie een pacingplan voor deze race heeft, ziet de keuze. */
function SheetTabs({ eventId, mine }: { eventId: string; mine: boolean }) {
  const chip = "rounded-full border px-3 py-1 text-xs";
  return (
    <nav aria-label="Racebriefje" className="flex gap-2">
      <Link
        href={`/events/${eventId}/briefing`}
        aria-current={mine ? undefined : "page"}
        className={cn(chip, mine ? "hover:bg-secondary" : "bg-foreground text-background")}
      >
        Ploeg
      </Link>
      <Link
        href={`/events/${eventId}/briefing?briefje=plan`}
        aria-current={mine ? "page" : undefined}
        className={cn(chip, mine ? "bg-foreground text-background" : "hover:bg-secondary")}
      >
        Mijn plan
      </Link>
    </nav>
  );
}

/** "racebriefje-stijn-2026-12-08.png" */
function ownSheetFileName(view: BriefingView, name: string): string {
  const who = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mijn";
  const day = new Date(view.event.startAt).toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  return `racebriefje-${who}-${day}.png`;
}

/** Wat je voor deze race klaarzet (ritvoeding, stap 2b); onder een uur niets. */
async function loadBriefingRidePlan(
  supabase: Awaited<ReturnType<typeof createClient>>,
  eventId: string,
): Promise<EventRidePlanData | null> {
  try {
    const { data } = await supabase
      .from("events")
      .select(
        "id, title, type, start_at, end_at, distance_km, elevation_m, gpx_path, zwift_route_id, laps, duration_minutes, zwift_event_type, zwift_tags, zwift_workout, parent_event_id",
      )
      .eq("id", eventId)
      .maybeSingle();
    return data ? await loadEventRidePlan(await requireViewer(), data as ClubEventRow, todayKeyAmsterdam()) : null;
  } catch {
    return null;
  }
}

export default async function RaceBriefingPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const wantsOwn = (await searchParams).briefje === "plan";
  const user = await getRequestUser();
  if (!user) redirect("/login");
  const [access, supabase] = await Promise.all([getRequestAccess(), createClient()]);
  const { data: kind } = await supabase.from("events").select("type").eq("id", id).maybeSingle();
  const outcome =
    kind?.type === "ladder"
      ? await loadLadderBriefing(id, user, access, supabase)
      : await loadRaceBriefing(id, user, access, supabase);
  if (outcome.status === "not-found") notFound();
  const { view } = outcome;
  // Het eigen pacingplan als briefje: de keuze alleen met een plan, het plan zelf
  // pas als de tab openstaat.
  const ownPlan = await hasOwnPlan(view.event.id, user.id);
  const showOwn = ownPlan && wantsOwn;
  const [ownSheet, viewer] = showOwn
    ? await Promise.all([
        loadPacingSheet(view.event.id),
        supabase.from("profiles").select("display_name, zwift_id").eq("id", user.id).maybeSingle(),
      ])
    : [null, null];
  const ownActive = showOwn && ownSheet !== null;
  const viewerRow = (viewer?.data ?? null) as { display_name?: string | null; zwift_id?: string | null } | null;
  const viewerName = viewerRow?.display_name ?? "Ik";
  const me = view.own.find((rider) => viewerRow?.zwift_id && rider.zwiftId === Number(viewerRow.zwift_id)) ?? null;
  // Wat je voor deze race klaarzet (ritvoeding, stap 2b); onder een uur niets.
  const eventRidePlan = await loadBriefingRidePlan(supabase, view.event.id);
  const loaded = view.route?.loaded ?? null;
  const ladder = view.ladder;
  const meta = ladder
    ? [
        "Club Ladder",
        `tegen ${ladder.opponent}`,
        ladder.challenger === true ? "wij dagen uit" : ladder.challenger === false ? "zij dagen uit" : null,
        ladder.routeLabel?.toLowerCase(),
      ].filter(Boolean)
    : [
        FORMAT_LABELS[view.format],
        view.division?.label,
        view.subgroupLabel ? `groep ${view.subgroupLabel}` : null,
        view.field.length ? `${view.field.length} renners` : null,
      ].filter(Boolean);

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <BackLink href={`/events/${view.event.id}`} label="Race" />
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Racebriefing {view.event.teamName}</h1>
            <p className="text-sm text-muted-foreground">
              {dateLabel.format(new Date(view.event.startAt))} · {meta.join(" · ")}
            </p>
          </div>
          {view.kind === "zrl" && view.event.zwiftEventId && (
            <Link href={`/live/zrl/${view.event.id}`} className="text-sm underline">
              Live stand
            </Link>
          )}
        </div>
      </div>

      {ownPlan && <SheetTabs eventId={view.event.id} mine={ownActive} />}

      {ownActive && ownSheet ? (
        <div className="space-y-2">
          <ShareableSheet fileName={ownSheetFileName(view, viewerName)} title="Mijn racebriefje">
            <PacingSheetPaper
              view={view}
              sheet={buildPacingSheet(ownSheet.plan, ownSheet.weightKg)}
              riderName={viewerName}
              me={me}
              stale={ownSheet.staleness.stale ? ownSheet.staleness.messages : []}
            />
          </ShareableSheet>
          <Link href={`/events/${view.event.id}/pacing`} className="text-sm underline underline-offset-2">
            {ownSheet.staleness.stale ? "Plan bijwerken" : "Pacingplan"}
          </Link>
        </div>
      ) : (
        <ShareableSheet fileName={sheetFileName(view)} title={`Racebriefje ${view.event.teamName ?? ""}`.trim()}>
          <RaceSheet view={view} />
        </ShareableSheet>
      )}

      {!ownActive && view.canEdit && (
        <SheetEditor
          eventId={view.event.id}
          defaults={view.sheetDefaults}
          current={view.sheet}
          watchTitle={view.format === "ttt" && !view.ladder ? "Ploegen" : undefined}
        />
      )}

      {eventRidePlan && (
        <EventRidePlan
          eventId={view.event.id}
          plan={eventRidePlan.plan}
          loadFrom={eventRidePlan.loadFrom}
          loadDay={eventRidePlan.loadDay}
          planner={eventRidePlan.planner}
          saved={eventRidePlan.saved}
        />
      )}

      {view.format === "ttt" && (
        <Link href={`/teams/ttt-planner?event=${view.event.id}&team=${view.event.teamId}`} className="text-sm underline">
          TTT Planner
        </Link>
      )}

      <PlanForm view={view} />

      {loaded && (
        <section className="space-y-3">
          <ZwiftRouteSection
            routeName={loaded.routeName}
            world={loaded.world}
            laps={null}
            totalKm={loaded.route.totalKm}
            leadInKm={loaded.route.leadInKm}
            segments={loaded.route.segments}
            accents={loaded.route.accents}
            shape={null}
          />
          <RouteKeyPointsTable view={view} />
          <Bikes view={view} />
        </section>
      )}

      {view.kind !== "ladder" && (
        <section className="space-y-3">
          <SectionHeader title="Onze ploeg" />
          {view.own.length > 0 ? <OwnTable view={view} /> : <EmptyState>Nog geen renners van ons in de groep of de opstelling.</EmptyState>}
        </section>
      )}
    </div>
  );
}
