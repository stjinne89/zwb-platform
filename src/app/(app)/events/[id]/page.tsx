import { Suspense } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ArrowUpRight, Pencil, Shuffle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { readPowerScope } from "@/lib/teams/power-scope-server";
import { refreshExternalLiveSessions } from "@/lib/live/external-refresh";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { WhatsAppGroupBlock } from "@/components/whatsapp-link";
import { WhatsAppShareLink } from "@/components/whatsapp-share-link";
import { eventLabel, eventTypeColor, eventTypeInk } from "@/lib/event-types";
import type { EventProgram } from "@/lib/events/programs";
import { ProgramBadges } from "../../kalender/_components/event-badge";
import { slugify } from "@/lib/slugify";
import { allTrkptFromGpx, firstTwoTrkptFromGpx, gpxBearing } from "@/lib/gpx";
import { fetchRouteForecast, fetchWindForecast, type RoutePointForecast } from "@/lib/weather";
import { sampleRoute, type SampledRoute } from "@/lib/route-sample";
import { enduranceWkg } from "@/lib/teams/power-profile";
import { RouteSection } from "./_components/route-section";
import { ZwiftRouteSection } from "./_components/zwift-route-section";
import { zwiftEventUrl } from "@/lib/events/external-scan";
import { loadPacingRoute, type LoadedRoute } from "@/lib/pacing/route-loader";
import { hasOwnRoute, withParentRoute } from "@/lib/events/route-source";
import {
  derivedZwiftLinks,
  frrTourLinks,
  ladderRaceLinks,
  mergeLinks,
  racepassFor,
  teamDiscordLink,
  type EventLinkRow,
  type RaceLink,
  type RacepassRow,
  type TeamDiscordRow,
} from "@/lib/events/race-links";
import { RaceInfoCard, RaceLinkChips } from "./_components/race-info-card";
import { RaceStreams } from "./_components/race-streams";
import { isTeamRace, raceTeamIds as teamAndParentIds } from "@/lib/events/team-races";
import { ZrlTeamRank } from "./_components/zrl-team-rank";
import { loadWtrlRanks } from "@/lib/teams/wtrl-ranks";
import type { WtrlTeamRank } from "@/lib/teams/zrl-standings";
import { LadderMatchupView } from "./_components/ladder-matchup";
import { loadLadderEventMatchup } from "@/lib/club-ladder/event-matchup";
import { loadLadderEventResult } from "@/lib/club-ladder/event-result-load";
import { LadderResultView } from "./_components/ladder-result";
import { LadderExpectedResultView } from "./_components/ladder-expected-result";
import { ZrlExpectedResultFallback, ZrlExpectedResultView, ZrlResultView } from "./_components/zrl-race-result";
import { zrlFieldOpen } from "@/lib/race-briefing/load";
import { keyDuration as ladderKeyDuration, ladderRiders, matchupWeights, projectLadder } from "@/lib/club-ladder/briefing";
import { ladderChallengerFromTitle } from "@/lib/club-ladder/fixture-events";
import { inLadderLiveWindow } from "@/lib/club-ladder/live";
import { loadTeamDraw } from "@/lib/team-draw/load";
import { DrawTeamsCard } from "./_components/draw-teams-card";
import { DrawForecastCard } from "./_components/draw-forecast-card";
import { loadDrawForecast } from "@/lib/youtube-live/preshow-load";
import { ZwiftRacingSignups } from "./_components/zwiftracing-signups";
import { loadZwiftRacingSignups, startsWithinSignupWindow } from "@/lib/zwiftracing/event-signups";
import { loadLadderEventRouteAdvice } from "@/lib/club-ladder/route-advice";
import { LadderRouteAdviceView } from "../../teams/club-ladder/_components/ladder-route-advice";
import { LadderSelection, type SelectionOption } from "./_components/ladder-selection";
import { loadLadderSelectionOptions, loadLadderSelections } from "@/lib/club-ladder/selection";
import { createAdminClient } from "@/lib/supabase/admin";
import { FrrStagePanel } from "./_components/frr-stage-panel";
import { SrcPanel } from "./_components/src-panel";
import { SrcSundayAvailability, type SrcSundayRider } from "./_components/src-sunday-availability";
import type { SrcGender } from "@/lib/src/feed";
import { setSrcAvailability } from "../../src/_actions";
import { srcMonthKey } from "@/lib/src/month";
import { subEventLabel } from "@/lib/events/sub-events";
import { zwifterBikesLinks } from "@/lib/events/zwifterbikes";
import { loadZrlTeamResults, type ZrlTeamResult } from "@/lib/zrl-live/team-result";
import { loadClubSplits } from "@/lib/zrl-live/club-splits-load";
import { ClubSplits } from "./_components/club-splits";
import { isPoiType, type EventPoi } from "./_components/poi";
import type { EventZone } from "./_components/zone";
import {
  climbsFromRanges,
  detectClimbs,
  labelClimbsWithCols,
  type ColLite,
  type ClimbRange,
} from "@/lib/gpx-climbs";
import {
  EventLiveTicker,
  type EventLivePosition,
  type EventLiveSession,
} from "./_components/event-live-ticker";
import { WindSummary } from "./_components/wind-summary";
import { RouteWeather } from "./_components/route-weather";
import { RsvpPicker } from "./_components/rsvp-buttons";
import { EventRidePlan } from "../../zwbeter-worden/_components/ride-plan-view";
import {
  loadEventFuelReview,
  loadEventRidePlan,
  requireViewer,
  todayKeyAmsterdam,
} from "../../zwbeter-worden/voeding/_data";
import { EventFuelReviewCard } from "../../zwbeter-worden/_components/event-fuel-review";
import { TeamAvailabilityButtons } from "../../teams/[id]/_components/team-availability-buttons";
import { ShareLiveButton } from "./_components/share-live-button";
import { RefreshResultsButton } from "./_components/refresh-results-button";
import { ManualResultForm } from "./_components/manual-result-form";
import { RemoveResultButton } from "./_components/remove-result-button";
import {
  EventReports,
  type EventReport,
} from "./_components/event-reports";
import { EventChat, type ChatMessage } from "./_components/event-chat";
import { EventPhotoUploader } from "./_components/photo-uploader";
import {
  EventPhotoGallery,
  type EventPhotoData,
} from "./_components/photo-gallery";
import { LiveTimingPanel } from "../../live/_components/live-timing-panel";
import {
  isChronoLiveTimingUrl,
  type LiveTimingOutcome,
} from "@/lib/event-results/scrape";
import { fetchExternalLiveTiming } from "@/lib/live/external-timing";
import { ResponsiveTable } from "@/components/ui/responsive-table";
import { BackLink } from "@/components/app-ui";
import { MemberLink } from "@/components/member-link";
import { getRequestAccess, getRequestUser } from "@/lib/auth/request";
import { zwiftDsConfigured } from "@/lib/events/zwift-club";
import { eventPowerups } from "@/lib/zwift/powerups";
import { inDsWindow } from "@/lib/ds/schedule";
import { tipsForEvent } from "@/lib/zwbieb/data";
import { TIP_COLUMNS, loadMembers, loadTopicCatalog, type TipRow } from "@/lib/zwbieb/queries";
import { topicLabels } from "@/lib/zwbieb/topics";
import { VanLeden } from "./_components/van-leden";
import { eventRouteSize, eventRouteSizeLabel } from "@/lib/events/route-size";
import { ClubShortName, MemberNoun } from "@/components/club-texts-provider";
import { getClub } from "@/lib/club";
import { fillClubText } from "@/lib/club-texts";

type RsvpStatus = "yes" | "maybe" | "no";
type TeamAvailabilityStatus = "available" | "maybe" | "unavailable";
const STALE_AFTER_MIN = 15;

function amsterdamDateKey(date: Date) {
  const parts = new Intl.DateTimeFormat("nl-NL", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function isAmsterdamToday(value: string) {
  return amsterdamDateKey(new Date(value)) === amsterdamDateKey(new Date());
}

function hasStarted(value: string) {
  return new Date(value).getTime() <= Date.now();
}

async function getActiveCutoffIso() {
  return new Date(Date.now() - STALE_AFTER_MIN * 60 * 1000).toISOString();
}

// Leesbare hostnaam (zonder "www.") voor bron-links naar de scrape-site.
function prettyHost(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

type SupabaseServer = Awaited<ReturnType<typeof createClient>>;
type CurvePoint = { seconds: number; watts: number; wattsPerKg?: number | null };

function numOrNull(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Het opgeslagen pacingplan van dit lid, vertaald naar w/kg per routesegment.
// Daarmee rekent het rit-weer de doorkomsttijden op het plan door in plaats van
// op één schuifregelaar. Alleen voor gpx-routes: die delen hetzelfde
// segmentraster (sampleRoute) met het pacingmodel.
async function readPlanWkg(
  eventId: string,
  userId: string,
  segmentEndKmList: number[],
): Promise<number[] | null> {
  try {
    const { readOwnPlan } = await import("@/lib/pacing/session");
    const { wkgBySegment } = await import("@/lib/pacing/plan");
    const plan = await readOwnPlan(eventId, userId);
    if (!plan?.segments?.length) return null;
    return wkgBySegment(plan.segments, segmentEndKmList);
  } catch {
    // Nooit blokkerend voor de eventpagina.
    return null;
  }
}

// Power-profiel van het lid voor de standaard duur-w/kg: rider_power_profiles
// (uit intervals.icu) met fallback op het handmatige profiel. FTP ontbreekt? Dan
// uit 20-min-vermogen (~95%). Mirrort de aanpak van /training/vermogen.
async function readRiderPower(supabase: SupabaseServer, userId: string) {
  let weightKg: number | null = null;
  let ftpWatts: number | null = null;
  let curvePoints: CurvePoint[] | null = null;

  let row = await supabase
    .from("rider_power_profiles")
    .select("weight_kg, ftp_watts, watts_20m, curve_points")
    .eq("profile_id", userId)
    .maybeSingle();
  if (row.error?.message.includes("curve_points")) {
    row = await supabase
      .from("rider_power_profiles")
      .select("weight_kg, ftp_watts, watts_20m")
      .eq("profile_id", userId)
      .maybeSingle();
  }
  const r = row.data as Record<string, unknown> | null;
  if (r) {
    weightKg = numOrNull(r.weight_kg);
    const w20 = numOrNull(r.watts_20m);
    ftpWatts = numOrNull(r.ftp_watts) ?? (w20 ? Math.round(w20 * 0.95) : null);
    if (Array.isArray(r.curve_points)) curvePoints = r.curve_points as CurvePoint[];
  }

  if (weightKg === null || ftpWatts === null) {
    const { data: prof } = await supabase
      .from("profiles")
      .select("weight_kg, ftp_watts")
      .eq("id", userId)
      .maybeSingle();
    const p = prof as Record<string, unknown> | null;
    if (p) {
      weightKg = weightKg ?? numOrNull(p.weight_kg);
      ftpWatts = ftpWatts ?? numOrNull(p.ftp_watts);
    }
  }

  return { weightKg, ftpWatts, curvePoints };
}

function LineupNames({
  riders,
  className,
}: {
  riders: Array<{ key: string; profileId: string | null; name: string; isMe: boolean }>;
  className?: string;
}) {
  return (
    <ul className={cn("flex flex-wrap gap-1.5 text-sm", className)}>
      {riders.map((rider) => (
        <li
          key={rider.key}
          className={cn(
            "rounded-full border px-2 py-0.5",
            rider.isMe && "border-primary/50 bg-primary/10 font-medium",
          )}
        >
          <MemberLink id={rider.profileId}>{rider.name}</MemberLink>
        </li>
      ))}
    </ul>
  );
}

export default async function EventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  /** ?stream=: de stream die de speler toont, vanaf de kalender (2026-11-20). */
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const club = await getClub();
  const clubTexts = club.texts;
  const { id } = await params;
  const supabase = await createClient();

  const user = await getRequestUser();

  const { data: event } = await supabase
    .from("events")
    .select(
      "id, type, kind, title, description, start_at, end_at, location, distance_km, elevation_m, start_lat, start_lon, gpx_path, zwift_event_id, zwift_route_id, laps, duration_minutes, external_url, live_timing_url, results_url, cover_image_path, last_results_scrape_at, results_scrape_error, created_by, team_id, parent_event_id, zwift_event_type, zwift_rules, zwift_tags",
    )
    .eq("id", id)
    .single();

  if (!event) notFound();

  // Wat je voor deze rit klaarzet (ritvoeding, stap 2b). Begint meteen en mag
  // de eventpagina nooit breken.
  const ridePlanPromise = user
    ? requireViewer()
        .then((viewer) => loadEventRidePlan(viewer, event, todayKeyAmsterdam()))
        .catch(() => null)
    : Promise.resolve(null);
  // Na de start: het plan naast je rit en wat je at (eventvoeding, stap 8).
  // Voor de start stopt de loader meteen, zonder query.
  const fuelReviewPromise =
    user
      ? requireViewer()
          .then((viewer) => loadEventFuelReview(viewer, event, todayKeyAmsterdam()))
          .catch(() => null)
      : Promise.resolve(null);

  // Hoofdevent en teamevents (migr. 0178): een teamevent toont de gedeelde
  // omschrijving van zijn hoofdevent, een hoofdevent de teams eronder.
  const [
    { data: parentEvent },
    { data: subEventRows },
    { data: myTeamRows },
    { data: programLinkRows },
  ] = await Promise.all([
      event.parent_event_id
        ? supabase
            .from("events")
            .select("id, title, description, gpx_path, zwift_route_id, laps")
            .eq("id", event.parent_event_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("events")
        .select("id, title, start_at, team_id, zwift_event_id, gpx_path, zwift_route_id, teams(name)")
        .eq("parent_event_id", id)
        .order("start_at")
        .order("title"),
      user
        ? supabase.from("team_members").select("team_id, role").eq("profile_id", user.id)
        : Promise.resolve({ data: null }),
      // Programma's (migr. 0226) van het event zelf en van zijn hoofdevent.
      supabase
        .from("event_program_links")
        .select("event_programs(id, slug, name)")
        .in("event_id", event.parent_event_id ? [id, event.parent_event_id] : [id]),
    ]);
  const programs = [
    ...new Map(
      (programLinkRows ?? [])
        .flatMap((row) => row.event_programs as unknown as EventProgram | EventProgram[] | null)
        .filter((program): program is EventProgram => Boolean(program))
        .map((program) => [program.id, program] as const),
    ).values(),
  ];
  const myTeamIds = new Set((myTeamRows ?? []).map((row) => row.team_id as string));
  // FRR-tour (migr. 0195, 0196): tour → etappes → tijdsloten, in plaats van
  // teams. Apart opgehaald, zodat een ontbrekende migratie niet elke eventpagina
  // breekt.
  const { data: frrLink } =
    event.type === "flamme_rouge"
      ? await supabase.from("events").select("frr_tour_id, frr_stage").eq("id", id).maybeSingle()
      : { data: null };
  const frrTourId = (frrLink?.frr_tour_id as string | null | undefined) ?? null;
  const isFrr = Boolean(frrTourId);
  // Sunday Race Club (migr. 0200): een zondag met de heren- en damesrace eronder.
  const isSrc = event.type === "src";
  const frrLevel: "tour" | "stage" | "slot" | null = !frrTourId
    ? null
    : event.zwift_event_id
      ? "slot"
      : frrLink?.frr_stage
        ? "stage"
        : "tour";
  const subEvents = ((subEventRows ?? []) as Array<{
    id: string;
    title: string;
    start_at: string;
    team_id: string | null;
    zwift_event_id: number | string | null;
    gpx_path: string | null;
    zwift_route_id: number | string | null;
    teams: { name: string } | { name: string }[] | null;
  }>)
    .map((row) => {
      const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
      return {
        id: row.id,
        startAt: row.start_at,
        name: isFrr || isSrc ? subEventLabel(row.title, event.title) : team?.name ?? row.title,
        teamId: row.team_id,
        zwiftEventId: row.zwift_event_id != null ? String(row.zwift_event_id) : null,
        isMine: Boolean(row.team_id && myTeamIds.has(row.team_id)),
        hasRoute: hasOwnRoute(row),
        // Zonder eigen route rijdt een teamrace die van zijn raceweek.
        zwiftLinks: [
          ...derivedZwiftLinks(row.zwift_event_id),
          ...zwifterBikesLinks(hasOwnRoute(row) ? row.zwift_route_id : event.zwift_route_id),
        ],
      };
    })
    .sort((a, b) => (isFrr || isSrc ? 0 : Number(b.isMine) - Number(a.isMine)));
  const isParentEvent = subEvents.length > 0;

  // De etappes met hun tijdsloten: op de tour alle etappes, op een etappe of
  // een slot alleen die etappe. Met de ZWB'ers die in Zwift zijn ingeschreven en
  // je eigen keuze.
  type FrrSlot = {
    id: string;
    label: string;
    startAt: string;
    zwb: Array<{ name: string; profileId: string | null }>;
    isMine: boolean;
  };
  type FrrStage = { id: string; label: string; title: string; startAt: string; slots: FrrSlot[] };
  let frrStages: FrrStage[] = [];
  if (frrLevel) {
    type Row = { id: string; title: string; start_at: string; parent_event_id?: string | null };
    const stageRows: Row[] =
      frrLevel === "tour"
        ? ((subEventRows ?? []) as Row[])
        : frrLevel === "stage"
          ? [event as Row]
          : parentEvent
            ? [{ id: parentEvent.id as string, title: String(parentEvent.title ?? ""), start_at: event.start_at }]
            : [];
    const stageIds = stageRows.map((row) => row.id);
    const { data: slotData } =
      stageIds.length > 0
        ? await supabase
            .from("events")
            .select("id, title, start_at, parent_event_id")
            .in("parent_event_id", stageIds)
            .order("start_at")
        : { data: [] };
    const slotRows = (slotData ?? []) as Row[];
    const slotIds = slotRows.map((row) => row.id);
    const [{ data: zwbEntrants }, { data: mySlotRsvps }] = await Promise.all([
      slotIds.length > 0
        ? supabase
            .from("frr_slot_entrants")
            .select("event_id, profile_id, name, profiles(display_name)")
            .in("event_id", slotIds)
            .not("profile_id", "is", null)
        : Promise.resolve({ data: [] }),
      user && slotIds.length > 0
        ? supabase
            .from("event_rsvps")
            .select("event_id")
            .eq("profile_id", user.id)
            .eq("status", "yes")
            .in("event_id", slotIds)
        : Promise.resolve({ data: [] }),
    ]);
    const mine = new Set((mySlotRsvps ?? []).map((row) => row.event_id as string));
    const zwbBySlot = new Map<string, Array<{ name: string; profileId: string | null }>>();
    for (const row of (zwbEntrants ?? []) as Array<{
      event_id: string;
      profile_id: string | null;
      name: string;
      profiles: { display_name: string } | { display_name: string }[] | null;
    }>) {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      if (user && row.profile_id === user.id) mine.add(row.event_id);
      zwbBySlot.set(row.event_id, [
        ...(zwbBySlot.get(row.event_id) ?? []),
        { name: profile?.display_name ?? row.name, profileId: row.profile_id },
      ]);
    }
    const tourTitle =
      frrLevel === "tour"
        ? event.title
        : frrLevel === "stage"
          ? String(parentEvent?.title ?? "")
          : "";
    frrStages = stageRows.map((stage) => ({
      id: stage.id,
      title: stage.title,
      label: tourTitle ? subEventLabel(stage.title, tourTitle) : stage.title,
      startAt: stage.start_at,
      slots: slotRows
        .filter((slot) => slot.parent_event_id === stage.id)
        .map((slot) => ({
          id: slot.id,
          label: subEventLabel(slot.title, stage.title),
          startAt: slot.start_at,
          zwb: (zwbBySlot.get(slot.id) ?? []).sort((a, b) => a.name.localeCompare(b.name, "nl")),
          isMine: mine.has(slot.id),
        })),
    }));
  }
  const frrSlots = frrStages.flatMap((stage) => stage.slots);
  // Het rivalenblok kijkt naar één etappe: op de tour de eerstvolgende (of de
  // laatste), met de etappe in het slotlabel.
  const watchStage =
    frrLevel === "tour"
      ? (frrStages.find((stage) =>
          stage.slots.some((slot) => new Date(slot.startAt).getTime() > Date.now() - 3 * 3600_000),
        ) ?? frrStages[frrStages.length - 1])
      : frrStages[0];
  const watchSlots = (watchStage?.slots ?? []).map((slot) => ({
    id: slot.id,
    label: frrLevel === "tour" ? `${watchStage!.label} · ${slot.label}` : slot.label,
  }));
  // Gereden ZRL-raceweek: de bevroren plaats van elk team in zijn divisie
  // (migr. 0188). Alleen lezen; de live stand schrijft hem weg.
  const teamResults =
    isParentEvent && event.type === "zrl"
      ? await loadZrlTeamResults(subEvents.map((sub) => sub.id))
      : new Map<string, ZrlTeamResult>();
  // Staat de WTRL-uitslag er (het WTRL-script, 0363), dan geldt die plaats en
  // leidt hij naar de uitslag op de teampagina. De live stand blijft zoals hij is.
  const wtrlRanks = isParentEvent && event.type === "zrl" ? await loadWtrlRanks(supabase, subEvents) : new Map<string, WtrlTeamRank>();
  const raceDateKey = amsterdamDateKey(new Date(event.start_at));
  const sharedDescription = String(parentEvent?.description ?? "").trim();

  // De opstelling die de captain op de raceweek maakt (teampagina van de
  // paraplu of van een subteam) hoort ook op de race van het subteam te staan.
  // Een raceweek toont hem per team, een race alleen die van zijn eigen team.
  // Een hoofdteam zonder subteams (ZRL A, ZRL C) maakt zijn opstelling op zijn
  // eigen teamevent in plaats van op de raceweek; op de raceweek tellen de
  // teamevents daarom mee, zodat die teams hun renners net zo tonen als B1 en B2.
  // Een ladderrace krijgt zijn opstelling van de ladder (sync, migr. 0300).
  const lineupEventIds = [
    id,
    event.parent_event_id,
    ...(isParentEvent ? subEvents.map((sub) => sub.id) : []),
  ].filter(Boolean) as string[];
  const { data: lineupRows } =
    isParentEvent || ((event.type === "zrl" || event.type === "ladder") && event.team_id)
      ? await supabase
          .from("team_event_lineups")
          .select(
            "team_id, profile_id, roster_entry_id, profiles!team_event_lineups_profile_id_fkey(display_name), roster_entries(name)",
          )
          .in("event_id", lineupEventIds)
      : { data: [] };
  const lineupByTeam = new Map<
    string,
    Array<{ key: string; profileId: string | null; name: string; isMe: boolean }>
  >();
  for (const row of (lineupRows ?? []) as Array<{
    team_id: string;
    profile_id: string | null;
    roster_entry_id: string | null;
    profiles: { display_name: string } | { display_name: string }[] | null;
    roster_entries: { name: string } | { name: string }[] | null;
  }>) {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    const roster = Array.isArray(row.roster_entries) ? row.roster_entries[0] : row.roster_entries;
    const key = (row.profile_id ?? row.roster_entry_id) as string;
    const list = lineupByTeam.get(row.team_id) ?? [];
    if (list.some((item) => item.key === key)) continue;
    list.push({
      key,
      profileId: row.profile_id,
      name: profile?.display_name ?? roster?.name ?? "Onbekend",
      isMe: Boolean(user && row.profile_id === user.id),
    });
    lineupByTeam.set(row.team_id, list);
  }
  for (const list of lineupByTeam.values()) list.sort((a, b) => a.name.localeCompare(b.name, "nl"));
  const ownLineup = event.team_id ? lineupByTeam.get(event.team_id) ?? [] : [];

  // Gereden raceweek: de tijden van alle ZWB'ers per route naast elkaar (wens
  // eigenaar, 2026-12-08), uit de bevroren Zwift-data. Alleen voor leden.
  const lineupTeams = new Map<string, string[]>();
  for (const [teamId, riders] of lineupByTeam) {
    for (const rider of riders) {
      if (rider.profileId) lineupTeams.set(rider.profileId, [...(lineupTeams.get(rider.profileId) ?? []), teamId]);
    }
  }
  const clubSplits =
    isParentEvent && event.type === "zrl" && user
      ? await loadClubSplits(
          subEvents.map((sub) => ({ teamId: sub.teamId, name: sub.name, zwiftEventId: sub.zwiftEventId })),
          lineupTeams,
        )
      : [];
  // Ladderrace: ZWB tegen de tegenstander, vermogen per duur (migr. 0302).
  // Alles of indoor voor onze intervals.icu-curve, zoals de kijker koos (2026-11-19).
  const powerScope = event.type === "ladder" ? await readPowerScope() : "all";
  const ladderMatchup =
    event.type === "ladder" && event.team_id && user
      ? await loadLadderEventMatchup(createAdminClient(), event.id, event, { scope: powerScope }).catch(() => null)
      : null;
  // Na de race: de uitslag van de ladder naast de verwachting. Na de matchup,
  // die de renners van de wedstrijd al ophaalt.
  const ladderResult =
    event.type === "ladder" && event.team_id && user
      ? await loadLadderEventResult(createAdminClient(), event.id, event).catch(() => null)
      : null;
  // Vóór de uitslag staat op zijn plek de verwachte uitslag uit de matchup, zoals
  // het racebriefje rekent (briefing.ts). Stond tot 2026-11-25 op de briefing.
  const ladderExpected = (() => {
    if (ladderResult || !ladderMatchup) return null;
    const { matchup } = ladderMatchup;
    const weights = matchupWeights(matchup);
    const riders = ladderRiders(matchup, weights);
    if (riders.length === 0) return null;
    const challenger = ladderChallengerFromTitle(event.title, matchup.ours.name) === true;
    return {
      projection: projectLadder(riders, challenger),
      keyDuration: ladderKeyDuration(weights),
      ownTeam: matchup.ours.name,
      opponent: matchup.theirs.name,
    };
  })();
  // ZRL-teamrace: op de plek van de uitslag de plaats van het team (WTRL als die
  // er is, anders de vastgezette live stand), en vóór de race de verwachting.
  const isZrlTeamRace = event.type === "zrl" && Boolean(event.team_id) && !isParentEvent && Boolean(user);
  const zrlRace = isZrlTeamRace
    ? { id: event.id, teamId: event.team_id as string, zwiftEventId: event.zwift_event_id != null ? String(event.zwift_event_id) : null }
    : null;
  const [zrlFrozen, zrlWtrl] = zrlRace
    ? await Promise.all([
        loadZrlTeamResults([zrlRace.id]).then((map) => map.get(zrlRace.id) ?? null),
        loadWtrlRanks(supabase, [zrlRace])
          .then((map) => map.get(zrlRace.id) ?? null)
          .catch(() => null),
      ])
    : [null, null];
  // Een kwartier na de start laadt het veld niet meer (zoals op de briefing).
  const zrlExpectedOpen = zrlFieldOpen(event.start_at);
  const zrlResult = zrlRace
    ? zrlWtrl
      ? {
          rank: zrlWtrl.rank,
          teams: zrlWtrl.teams,
          points: null,
          href: `/teams/${zrlRace.teamId}?uitslag=${zrlWtrl.race}#uitslagen`,
          linkLabel: "Uitslag op de teampagina",
        }
      : zrlFrozen
        ? { rank: zrlFrozen.rank, teams: zrlFrozen.teams, points: zrlFrozen.points, href: `/live/zrl/${zrlRace.id}`, linkLabel: "Live stand" }
        : null
    : null;

  // Zolang het parcours nog niet vastligt: welk parcours past ons tegen deze tegenstander.
  // Stond tot 2026-11-11 alleen op de Club Ladder-teampagina. Na de matchup, die de
  // renners van de wedstrijden al ophaalt.
  // Onderlinge wedstrijd met geloot teams (0387): de teams en de live stand.
  const teamDraw =
    event.type !== "ladder" && event.zwift_event_id && user
      ? await loadTeamDraw(createAdminClient(), event.id).catch(() => null)
      : null;
  const drawnTeams = teamDraw?.drawnAt ? teamDraw : null;
  // De verwachte uitslag, ook vóór de loting; na de loting de stand per team (2026-12-08).
  const drawForecast =
    teamDraw && teamDraw.riders.length >= 2
      ? await loadDrawForecast(
          createAdminClient(),
          teamDraw,
          event.zwift_route_id != null ? Number(event.zwift_route_id) : null,
          event.laps != null ? Number(event.laps) : null,
        ).catch(() => null)
      : null;

  const ladderRouteAdvice =
    event.type === "ladder" && event.team_id && user && !isParentEvent && !ladderResult
      ? await loadLadderEventRouteAdvice(createAdminClient(), event.id, event, powerScope).catch(() => null)
      : null;

  // Gewone Zwift-race of FRR-etappe vóór de start: de aangemelde leden met hun
  // verwachte plek volgens ZwiftRacing (eventpagina daar, een half uur gecachet).
  const zwiftRacingSignups =
    (event.type === "zwift" || event.type === "flamme_rouge") &&
    user &&
    event.zwift_event_id &&
    startsWithinSignupWindow(event.start_at) &&
    ["RACE", "TIME_TRIAL"].includes(String(event.zwift_event_type ?? "RACE").toUpperCase())
      ? await loadZwiftRacingSignups(createAdminClient(), event.zwift_event_id).catch(() => [])
      : [];

  // Een ZRL-raceweek is waar je je aanmeldt bij een paraplu (hoofdteam met
  // subteams, migr. 0179); de captain deelt je daarna in bij een subteam.
  const isRaceWeek =
    event.type === "zrl" && !event.team_id && !event.parent_event_id;
  type UmbrellaSignup = { id: string; name: string; current: TeamAvailabilityStatus | null };
  let umbrellaSignups: UmbrellaSignup[] = [];
  if (isRaceWeek && user) {
    const [{ data: zrlTeams }, { data: myAvailability }] = await Promise.all([
      supabase
        .from("teams")
        .select("id, name, parent_team_id, is_graveyard")
        .eq("type", "zrl")
        .order("name"),
      supabase
        .from("team_event_availability")
        .select("team_id, status")
        .eq("event_id", id)
        .eq("profile_id", user.id),
    ]);
    const teams = ((zrlTeams ?? []) as Array<{
      id: string;
      name: string;
      parent_team_id: string | null;
      is_graveyard: boolean | null;
    }>).filter((row) => !row.is_graveyard);
    const umbrellas = teams.filter((row) =>
      teams.some((child) => child.parent_team_id === row.id),
    );
    const mine = umbrellas.filter(
      (row) =>
        myTeamIds.has(row.id) ||
        teams.some((child) => child.parent_team_id === row.id && myTeamIds.has(child.id)),
    );
    const statusByTeam = new Map(
      (myAvailability ?? []).map((row) => [
        row.team_id as string,
        row.status as TeamAvailabilityStatus,
      ]),
    );
    // Alleen je eigen paraplu's. Wie in geen enkele zit (zoals een A-renner als A
    // geen subteams heeft), meldt zich aan bij zijn eigen race.
    umbrellaSignups = mine.map((row) => ({
      id: row.id,
      name: row.name,
      current: statusByTeam.get(row.id) ?? null,
    }));
  }

  // SRC-zondag (migr. 0201): je geeft per zondag op of je kunt, voor het team
  // waarmee je deze maand rijdt. Dat wordt je antwoord op je eigen race.
  const isSrcSunday = isSrc && !event.parent_event_id;
  let srcSignup: { teamId: string; current: TeamAvailabilityStatus | null } | null = null;
  // Zonder inschrijving kan een klik je zelf inschrijven, tenzij er meer
  // SRC-teams zijn om uit te kiezen.
  let srcCanAutoJoin = false;
  // Wie deze maand meedoet, met zijn antwoord op deze zondag.
  let srcRiders: SrcSundayRider[] = [];
  if (isSrcSunday && user) {
    const { data: sundayRow } = await supabase
      .from("events")
      .select("src_sunday")
      .eq("id", id)
      .maybeSingle();
    const sunday = (sundayRow?.src_sunday as string | null | undefined) ?? null;
    const [{ data: entryRows }, { data: availabilityRows }] = sunday
      ? await Promise.all([
          supabase
            .from("src_month_entries")
            .select("profile_id, team_id, race, category, profiles(display_name)")
            .eq("month", srcMonthKey(sunday)),
          supabase
            .from("team_event_availability")
            .select("profile_id, team_id, status")
            .eq("event_id", id),
        ])
      : [{ data: [] }, { data: [] }];
    const entries = (entryRows ?? []) as unknown as Array<{
      profile_id: string;
      team_id: string;
      race: SrcGender;
      category: number | null;
      profiles: { display_name: string } | { display_name: string }[] | null;
    }>;
    // Net als op /src telt alleen het antwoord voor het team van deze maand.
    const statusOf = new Map<string, TeamAvailabilityStatus>();
    for (const row of (availabilityRows ?? []) as Array<{
      profile_id: string;
      team_id: string;
      status: TeamAvailabilityStatus;
    }>) {
      if (entries.some((e) => e.profile_id === row.profile_id && e.team_id === row.team_id)) {
        statusOf.set(row.profile_id, row.status);
      }
    }
    srcRiders = entries
      .map((e) => ({
        profileId: e.profile_id,
        name: (Array.isArray(e.profiles) ? e.profiles[0] : e.profiles)?.display_name ?? "Onbekend",
        race: e.race,
        category: e.category,
        status: statusOf.get(e.profile_id) ?? null,
        isMe: e.profile_id === user.id,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "nl"));
    const entry = entries.find((e) => e.profile_id === user.id);
    if (entry) {
      srcSignup = {
        teamId: entry.team_id,
        current: statusOf.get(user.id) ?? null,
      };
    } else {
      const { data: srcTeams } = await supabase
        .from("teams")
        .select("id")
        .eq("type", "src")
        .eq("is_graveyard", false);
      srcCanAutoJoin = (srcTeams ?? []).length <= 1;
    }
  }

  // Strip het interne "ZWB-deelnemers:"-label uit de omschrijving (gekoppelde
  // leden tonen we als RSVP-deelnemer). De namen zelf blijven leesbaar staan,
  // zodat ook nog niet-gekoppelde deelnemers zichtbaar blijven.
  const eventDescription = String(event.description ?? "")
    .split("\n")
    .map((line) =>
      line.startsWith("ZWB-deelnemers:")
        ? line.replace(/^ZWB-deelnemers:\s*/, "").trim()
        : line,
    )
    .join("\n")
    .trim();

  // ZwiftPower-uitslagen zijn niet als tabel te scrapen; we tonen ze als directe
  // link in plaats van de gebruikelijke uitslag-tabel.
  const zwiftPowerUrl = (() => {
    try {
      const url = new URL(event.results_url ?? "");
      return url.hostname === "zwiftpower.com" ||
        url.hostname.endsWith(".zwiftpower.com")
        ? url.toString()
        : null;
    } catch {
      return null;
    }
  })();

  const raceTeamIds = [event.team_id, ...subEvents.map((sub) => sub.teamId)].filter(
    Boolean,
  ) as string[];

  const [
    { data: rsvps },
    access,
    { data: waGroups },
    { data: photoRows },
    { data: resultRows },
    { data: reportRows },
    { data: colRows },
    { data: colClimbRows },
    { data: poiRows },
    { data: zoneRows },
    { data: linkRows },
    { data: racepassRows },
    { data: discordTeamRows },
  ] = await Promise.all([
    supabase
      .from("event_rsvps")
      .select(
        "status, profile_id, profiles(display_name, zrl_category, strava_id)",
      )
      .eq("event_id", id),
    getRequestAccess(),
    supabase
      .from("whatsapp_groups")
      .select("id, name, invite_url, description, kind")
      .eq("event_id", id)
      .order("display_order")
      .order("name"),
    supabase
      .from("event_photos")
      .select(
        "id, storage_path, width, height, caption, taken_at, profile_id, profiles(display_name)",
      )
      .eq("event_id", id)
      .order("taken_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("event_results")
      .select(
        "id, profile_id, scraped_name, position, time_text, time_seconds, category, category_rank, matched_via, is_manual",
      )
      .eq("event_id", id),
    supabase
      .from("event_reports")
      .select(
        "id, profile_id, body_md, preparation_md, course_md, result_md, lessons_md, created_at, profiles(display_name), event_report_comments(id, profile_id, body, created_at, profiles(display_name))",
      )
      .eq("event_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("cols")
      .select("slug, name, summit_lat, summit_lon, detection_radius_m")
      .not("summit_lat", "is", null)
      .not("summit_lon", "is", null),
    supabase
      .from("event_climbs")
      .select("name, category, start_km, end_km")
      .eq("event_id", id)
      .order("position"),
    supabase
      .from("event_pois")
      .select("id, type, label, lat, lng, created_by")
      .eq("event_id", id),
    supabase
      .from("event_zones")
      .select("label, start_km, end_km")
      .eq("event_id", id)
      .order("position"),
    // Eigen links plus die van de raceweek (migr. 0185).
    supabase
      .from("event_links")
      .select("id, event_id, kind, label, url")
      .in("event_id", lineupEventIds)
      .order("position"),
    // WTRL-racepass van deze race (migr. 0353).
    event.type === "zrl"
      ? supabase
          .from("zrl_race_passes")
          .select("team_id, url, race_date")
          .in("team_id", raceTeamIds)
          .eq("race_date", raceDateKey)
      : Promise.resolve({ data: [] }),
    // Discord-kanaal per team (migr. 0118): de teams van deze race plus elk team
    // met een kanaal, zodat een subteam dat van zijn hoofdteam kan overnemen.
    raceTeamIds.length > 0
      ? supabase
          .from("teams")
          .select("id, parent_team_id, discord_url")
          .or(`id.in.(${raceTeamIds.join(",")}),discord_url.not.is.null`)
      : Promise.resolve({ data: [] }),
  ]);

  const eventPois: EventPoi[] = ((poiRows ?? []) as Array<{
    id: string;
    type: string;
    label: string | null;
    lat: number | string;
    lng: number | string;
    created_by: string | null;
  }>)
    .filter((r) => isPoiType(r.type))
    .map((r) => ({
      id: r.id,
      type: r.type as EventPoi["type"],
      label: r.label,
      lat: Number(r.lat),
      lng: Number(r.lng),
      createdBy: r.created_by,
    }));

  // Klim-overrides (admin/creator) → ClimbRange[] voor RouteSection/liveticker.
  const climbOverrides: ClimbRange[] = ((colClimbRows ?? []) as Array<{
    name: string | null;
    category: string | null;
    start_km: number | string;
    end_km: number | string;
  }>).map((r) => ({
    name: r.name,
    category: (r.category as ClimbRange["category"]) ?? null,
    startKm: Number(r.start_km),
    endKm: Number(r.end_km),
  }));

  // Geneutraliseerde zones (beheerder) → EventZone[] voor RouteSection.
  const eventZones: EventZone[] = ((zoneRows ?? []) as Array<{
    label: string | null;
    start_km: number | string;
    end_km: number | string;
  }>).map((r) => ({
    label: r.label,
    startKm: Number(r.start_km),
    endKm: Number(r.end_km),
  }));

  // Cols → ColLite (numerics als number) voor de klim-naam-matching.
  const cols: ColLite[] = ((colRows ?? []) as Array<{
    slug: string;
    name: string;
    summit_lat: number | string;
    summit_lon: number | string;
    detection_radius_m: number | null;
  }>).map((c) => ({
    slug: c.slug,
    name: c.name,
    summit_lat: Number(c.summit_lat),
    summit_lon: Number(c.summit_lon),
    detection_radius_m: c.detection_radius_m,
  }));

  const isCreator = user?.id === event.created_by;
  // Een pacingplan kan zodra er een parcours is: een geüploade GPX of een
  // gekoppelde Zwift-route. Een teamrace zonder eigen route rijdt die van zijn
  // raceweek.
  const routeEvent = withParentRoute(event, parentEvent);
  const hasRoute = hasOwnRoute(routeEvent);
  // Bij een rondekoers is de GPX één ronde; de kopregel toont het totaal.
  const routeSizeLabel = eventRouteSizeLabel(event);
  // Op een raceweek zonder eigen route wijst het pacingplan naar de race van je
  // eigen team: daar hangen de Zwift-regels en het aantal rondes aan.
  const myRaceWithRoute = subEvents.find((sub) => sub.isMine && sub.hasRoute);
  const pacingHref = !user
    ? null
    : hasRoute
      ? `/events/${event.id}/pacing`
      : myRaceWithRoute
        ? `/events/${myRaceWithRoute.id}/pacing`
        : null;
  // ZWB DS rond de start, hetzelfde venster als de knoppen op het dashboard.
  const dsHref =
    user && event.zwift_event_id && zwiftDsConfigured() && inDsWindow(new Date(event.start_at).getTime(), undefined, event.distance_km)
      ? `/ds/${event.id}`
      : null;
  const linksOf = (eventId: string | null | undefined) =>
    ((linkRows ?? []) as Array<EventLinkRow & { event_id: string }>).filter(
      (row) => row.event_id === eventId,
    );
  const ownLinks = mergeLinks(linksOf(event.id), linksOf(event.parent_event_id)).map((link) => ({
    ...link,
    label: fillClubText(link.label, clubTexts),
  }));
  const discordTeams = (discordTeamRows ?? []) as TeamDiscordRow[];
  const raceLinks = [
    ...(event.type === "ladder" ? ladderRaceLinks(event, ownLinks) : []),
    ...ownLinks,
    ...(isFrr ? frrTourLinks() : []),
    ...[teamDiscordLink(discordTeams, event.team_id)].filter(
      (link): link is RaceLink => link !== null,
    ),
  ];

  // Bij de ZRL meld je je aan met de racepass van je team, niet op Zwift. Op de
  // raceweek staan de passes van je eigen teams.
  const passes = (racepassRows ?? []) as RacepassRow[];
  const racepassLink = (teamId: string | null, label: string): RaceLink | null => {
    const url = racepassFor(passes, teamId, raceDateKey);
    return url ? { key: `racepass-${teamId}`, kind: "racepass", label, url } : null;
  };
  const ownRacepasses = (
    event.team_id
      ? [racepassLink(event.team_id, "Racepass")]
      : subEvents
          .filter((sub) => sub.isMine)
          .map((sub) => racepassLink(sub.teamId, `Racepass ${sub.name}`))
  ).filter((link): link is RaceLink => link !== null);

  const canManage = access.has("events.manage_all") || isCreator;

  // TTT-plan van het team van deze race. Wie het plan beheert opent van hier
  // de planner; de rest van het team ziet het plan zodra het gepubliceerd is
  // (migr. 0224, RLS). Apart opgehaald, zodat een ontbrekende migratie de
  // pagina niet breekt.
  type TttPlanView = {
    id: string;
    published: boolean;
    riders: Array<{ id: string; name: string; pullWatts: number | null; pullSeconds: number | null }>;
  };
  let tttPlan: TttPlanView | null = null;
  let canManageTtt = false;
  const isTttEvent =
    String(event.zwift_event_type ?? "").toUpperCase() === "TEAM_TIME_TRIAL" ||
    ((event.zwift_tags ?? []) as string[]).some((tag) => tag.toLowerCase() === "ttt") ||
    /\bttt\b/i.test(event.title);
  if (event.team_id && user) {
    const [{ data: tttTeam }, { data: planRow }] = await Promise.all([
      supabase.from("teams").select("parent_team_id").eq("id", event.team_id).maybeSingle(),
      supabase
        .from("ttt_plans")
        .select("id, published_at")
        .in("event_id", lineupEventIds)
        .or(`team_id.eq.${event.team_id},parent_team_id.eq.${event.team_id}`)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    const tttTeamIds = [event.team_id, tttTeam?.parent_team_id].filter(Boolean) as string[];
    canManageTtt =
      access.has("teams.manage_roster") ||
      ((myTeamRows ?? []) as Array<{ team_id: string; role: string }>).some(
        (row) =>
          tttTeamIds.includes(row.team_id) &&
          (row.role === "captain" || row.role === "co-captain"),
      );
    if (planRow && (planRow.published_at || canManageTtt)) {
      const { data: planRiders } = await supabase
        .from("ttt_plan_riders")
        .select("id, name, pull_watts, pull_duration_seconds")
        .eq("plan_id", planRow.id)
        .order("display_order");
      tttPlan = {
        id: planRow.id as string,
        published: Boolean(planRow.published_at),
        riders: ((planRiders ?? []) as Array<{
          id: string;
          name: string;
          pull_watts: number | null;
          pull_duration_seconds: number | null;
        }>).map((row) => ({
          id: row.id,
          name: row.name,
          pullWatts: row.pull_watts,
          pullSeconds: row.pull_duration_seconds,
        })),
      };
    }
  }
  const showTttPlan = Boolean(
    event.team_id && (tttPlan ? tttPlan.published || canManageTtt : isTttEvent && canManageTtt),
  );

  // Map photo rows → public URLs voor de gallery.
  const photoData: EventPhotoData[] = (photoRows ?? []).map((row) => {
    const {
      data: { publicUrl },
    } = supabase.storage.from("event-photos").getPublicUrl(row.storage_path);
    return {
      id: row.id,
      url: publicUrl,
      storagePath: row.storage_path,
      width: row.width ?? null,
      height: row.height ?? null,
      caption: row.caption ?? null,
      takenAt: row.taken_at ?? null,
      uploaderId: row.profile_id,
      uploaderName:
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ((row.profiles as any)?.display_name as string) ?? "Onbekend",
    };
  });

  // ZWB-uitslagen: sorteer op positie (nulls onderaan), dan tijd, dan naam.
  type EventResult = {
    id: string;
    profileId: string | null;
    scrapedName: string;
    position: number | null;
    timeText: string | null;
    timeSeconds: number | null;
    category: string | null;
    categoryRank: number | null;
    matchedVia: string;
    isManual: boolean;
  };
  const results: EventResult[] = (resultRows ?? [])
    .map((r) => ({
      id: r.id,
      profileId: r.profile_id,
      scrapedName: r.scraped_name,
      position: r.position,
      timeText: r.time_text,
      timeSeconds: r.time_seconds,
      category: r.category ?? null,
      categoryRank: r.category_rank ?? null,
      matchedVia: r.matched_via,
      isManual: r.is_manual ?? false,
    }))
    .sort((a, b) => {
      if (a.position != null && b.position != null)
        return a.position - b.position;
      if (a.position != null) return -1;
      if (b.position != null) return 1;
      if (a.timeSeconds != null && b.timeSeconds != null)
        return a.timeSeconds - b.timeSeconds;
      return a.scrapedName.localeCompare(b.scrapedName);
    });
  const lastScrapeAt = event.last_results_scrape_at as string | null;
  // Eigen uitslag naast het uitslagveld van het verslag, zodat niemand overtypt.
  const own = user ? results.find((result) => result.profileId === user.id) : null;
  const myEventResult = own
    ? {
        position: own.position,
        timeText: own.timeText,
        category: own.category,
        categoryRank: own.categoryRank,
      }
    : null;

  // Ritverslagen + reacties → genest profielnaam uitpakken.
  const nameOf = (rel: unknown): string => {
    if (!rel) return clubTexts.memberNoun;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const single = Array.isArray(rel) ? (rel as any[])[0] : (rel as any);
    return (single?.display_name as string) ?? clubTexts.memberNoun;
  };
  const eventReports: EventReport[] = (
    (reportRows ?? []) as Array<{
      id: string;
      profile_id: string;
      body_md: string;
      preparation_md: string | null;
      course_md: string | null;
      result_md: string | null;
      lessons_md: string | null;
      created_at: string;
      profiles: unknown;
      event_report_comments:
        | Array<{
            id: string;
            profile_id: string;
            body: string;
            created_at: string;
            profiles: unknown;
          }>
        | null;
    }>
  ).map((r) => ({
    id: r.id,
    profileId: r.profile_id,
    authorName: nameOf(r.profiles),
    bodyMd: r.body_md,
    preparationMd: r.preparation_md,
    courseMd: r.course_md,
    resultMd: r.result_md,
    lessonsMd: r.lessons_md,
    createdAt: r.created_at,
    comments: (r.event_report_comments ?? [])
      .map((c) => ({
        id: c.id,
        profileId: c.profile_id,
        authorName: nameOf(c.profiles),
        body: c.body,
        createdAt: c.created_at,
      }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }));

  const coverUrl = event.cover_image_path
    ? supabase.storage.from("event-photos").getPublicUrl(event.cover_image_path)
        .data.publicUrl
    : null;

  const myRsvp = rsvps?.find((r) => r.profile_id === user?.id)?.status as
    | RsvpStatus
    | undefined;

  type RsvpEntry = {
    name: string;
    zrl: string | null;
    strava: string | null;
  };
  const grouped: Record<RsvpStatus, RsvpEntry[]> = {
    yes: [],
    maybe: [],
    no: [],
  };
  // Op een teamrace zegt een "Nee" van buiten het team (en zijn hoofdteam) niets
  // over de opstelling; zo'n antwoord kwam uit het schemapaneel, dat tot
  // 2026-11-09 elke teamrace toonde.
  const { data: raceMemberRows } =
    event.team_id && isTeamRace(event)
      ? await supabase
          .from("team_members")
          .select("profile_id")
          .in("team_id", teamAndParentIds(event.team_id, discordTeams))
      : { data: null };
  const raceMembers = raceMemberRows
    ? new Set(raceMemberRows.map((row) => row.profile_id as string))
    : null;
  for (const r of rsvps ?? []) {
    if (r.status === "no" && raceMembers && !raceMembers.has(r.profile_id as string)) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const profile = (r as any).profiles ?? null;
    grouped[r.status as RsvpStatus]?.push({
      name: profile?.display_name ?? "Onbekend",
      zrl: profile?.zrl_category ?? null,
      strava: profile?.strava_id ?? null,
    });
  }
  // Ladderrace: alles van deze wedstrijd op het event, ook de selectie van de
  // captain (stond tot 2026-11-08 op de teampagina, los van "Ben jij erbij?").
  const isLadderRace = event.type === "ladder" && Boolean(event.team_id) && !isParentEvent;
  let ladderTeam: {
    id: string;
    name: string;
    fromLadder: boolean;
    options: SelectionOption[] | null;
    selected: Array<{ kind: "profile" | "roster"; id: string }>;
  } | null = null;
  if (isLadderRace && user && event.team_id) {
    const ladderAdmin = createAdminClient();
    const teamId = event.team_id;
    const isTeamCaptain = ((myTeamRows ?? []) as Array<{ team_id: string; role: string }>).some(
      (row) => row.team_id === teamId && (row.role === "captain" || row.role === "co-captain"),
    );
    const canSelect = access.has("teams.manage_roster") || isTeamCaptain;
    const [{ data: ladderTeamRow }, selections, options] = await Promise.all([
      supabase.from("teams").select("name").eq("id", teamId).maybeSingle(),
      loadLadderSelections(ladderAdmin, teamId, [event.id]),
      canSelect ? loadLadderSelectionOptions(ladderAdmin, teamId) : Promise.resolve(null),
    ]);
    const selection = selections.get(event.id) ?? null;
    const rsvpByProfile = new Map((rsvps ?? []).map((r) => [r.profile_id as string, r.status as RsvpStatus]));
    const rsvpOrder = { yes: 0, maybe: 1, none: 2, no: 3 } as const;
    ladderTeam = {
      id: teamId,
      name: (ladderTeamRow?.name as string | undefined) ?? "Ladderteam",
      fromLadder: selection?.fromLadder ?? false,
      // Wie ja of misschien zei bovenaan, wie nee zei onderaan.
      options:
        options
          ?.map((option) => ({ ...option, rsvp: option.kind === "profile" ? rsvpByProfile.get(option.id) ?? null : null }))
          .sort((a, b) => rsvpOrder[a.rsvp ?? "none"] - rsvpOrder[b.rsvp ?? "none"]) ?? null,
      selected: (selection?.riders ?? []).map(({ kind, id }) => ({ kind, id })),
    };
  }

  const eventIsToday = isAmsterdamToday(event.start_at);
  let liveTimingOutcome: LiveTimingOutcome | null = null;
  if (eventIsToday && isChronoLiveTimingUrl(event.live_timing_url)) {
    liveTimingOutcome = await fetchExternalLiveTiming(
      event.live_timing_url,
    ).catch(() => ({
      ok: false,
      results: [],
      error: "Live timing ophalen is mislukt.",
    }));
  }
  const liveParticipantIds = Array.from(
    new Set(
      (rsvps ?? [])
        .filter((r) => r.status === "yes" || r.status === "maybe")
        .map((r) => r.profile_id),
    ),
  );

  // Zwift-route zonder eigen GPX: vorm en profiel uit de routebibliotheek.
  let zwiftRoute: LoadedRoute | null = null;
  if (routeEvent.zwift_route_id && !routeEvent.gpx_path && user) {
    const result = await loadPacingRoute(supabase, routeEvent);
    if (result.ok) zwiftRoute = result.loaded;
  }
  const zwiftSignupUrl =
    event.zwift_event_id && !hasStarted(event.start_at)
      ? zwiftEventUrl(event.zwift_event_id)
      : null;

  let gpxUrl: string | null = null;
  // Aparte signed URL met `download`: die zet Content-Disposition op attachment,
  // zodat de browser het bestand opslaat in plaats van toont.
  let gpxDownloadUrl: string | null = null;
  if (routeEvent.gpx_path) {
    const { data } = await supabase.storage
      .from("event-gpx")
      .createSignedUrl(routeEvent.gpx_path, 3600);
    gpxUrl = data?.signedUrl ?? null;

    const { data: downloadData } = await supabase.storage
      .from("event-gpx")
      .createSignedUrl(routeEvent.gpx_path, 3600, {
        download: `${slugify(event.title) || "route"}.gpx`,
      });
    gpxDownloadUrl = downloadData?.signedUrl ?? null;
  }

  let eventLiveSessions: EventLiveSession[] = [];
  let eventLivePositions: EventLivePosition[] = [];
  if (eventIsToday && liveParticipantIds.length > 0) {
    await refreshExternalLiveSessions({ profileIds: liveParticipantIds });
    const cutoff = await getActiveCutoffIso();
    const { data: sessionRows } = await supabase
      .from("live_sessions")
      .select(
        "id, profile_id, source, external_track_url, started_at, last_seen_at, profiles(display_name)",
      )
      .in("profile_id", liveParticipantIds)
      .eq("mode", "outdoor")
      .is("ended_at", null)
      .gte("last_seen_at", cutoff)
      .order("started_at", { ascending: false });

    eventLiveSessions = (sessionRows ?? []).map((s) => ({
      id: s.id,
      profileId: s.profile_id,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      profileName: ((s.profiles as any)?.display_name as string) ?? clubTexts.memberNoun,
      source: (s.source ?? "manual") as EventLiveSession["source"],
      externalTrackUrl: s.external_track_url ?? null,
      startedAt: s.started_at,
      lastSeenAt: s.last_seen_at,
    }));

    const sessionIds = eventLiveSessions.map((s) => s.id);
    if (sessionIds.length > 0) {
      const { data: positionRows } = await supabase
        .from("live_positions")
        .select("session_id, profile_id, lat, lng, altitude, speed_kmh, recorded_at, distance_m, power_w, cadence_rpm, heart_rate")
        .in("session_id", sessionIds)
        .order("recorded_at", { ascending: false })
        .limit(Math.max(500, sessionIds.length * 80));
      eventLivePositions = (positionRows ?? []) as unknown as EventLivePosition[];
    }
  }

  // Wind-forecast wordt server-side opgehaald — alleen als we lat/lon
  // én een toekomstig start-tijdstip hebben binnen 16 dagen.
  const windForecast =
    event.start_lat && event.start_lon
      ? await fetchWindForecast(
          Number(event.start_lat),
          Number(event.start_lon),
          new Date(event.start_at),
        )
      : null;

  // Initial bearing voor headwind-classificatie + route-weer: fetch GPX één keer
  // server-side (cached via next.revalidate=3600) en hergebruik de XML.
  let rideBearing: number | null = null;
  let sampledRoute: SampledRoute | null = null;
  if (gpxUrl) {
    try {
      const gpxRes = await fetch(gpxUrl, {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(8000),
      });
      if (gpxRes.ok) {
        const xml = await gpxRes.text();
        const pair = firstTwoTrkptFromGpx(xml);
        if (pair) rideBearing = gpxBearing(pair[0], pair[1]);

        // Route-weer alleen voor toekomstige events (vandaag = liveticker).
        if (!eventIsToday) {
          const points = allTrkptFromGpx(xml);
          if (points.length >= 2) {
            const climbs =
              climbOverrides.length > 0
                ? climbsFromRanges(points, climbOverrides, cols)
                : labelClimbsWithCols(detectClimbs(points), points, cols);
            sampledRoute = sampleRoute(points, climbs);
          }
        }
      }
    } catch {
      // negeer — wind wordt dan zonder richting-classificatie getoond
    }
  }

  // Uurforecast langs de route (één multi-point Open-Meteo-call) + standaard
  // duur-w/kg uit het power-profiel van het lid (overrulebaar in de UI).
  let routeForecast: RoutePointForecast[] | null = null;
  let defaultWkg = 2.5;
  let riderWeightKg = 75;
  let planWkg: number[] | null = null;
  if (sampledRoute && sampledRoute.samples.length > 0) {
    routeForecast = await fetchRouteForecast(
      sampledRoute.samples,
      new Date(event.start_at),
    );
    if (routeForecast && user) {
      const power = await readRiderPower(supabase, user.id);
      const endurance = enduranceWkg(power.curvePoints, power.ftpWatts, power.weightKg);
      defaultWkg = endurance.wkg;
      riderWeightKg = endurance.weightKg;

      const endKms: number[] = [];
      let cum = 0;
      for (const segment of sampledRoute.segments) {
        cum += segment.distanceM / 1000;
        endKms.push(cum);
      }
      planWkg = await readPlanWkg(event.id, user.id, endKms);
    }
  }

  // Tips van leden (ZWBieb, 0239): bij dit event, bij het moederevent en
  // bij de cols op de route. Cols kent de pagina alleen als hij de route
  // inleest, dus bij een toekomstig event met GPX; anders alleen de eventtips.
  const tipEventIds = event.parent_event_id ? [id, event.parent_event_id] : [id];
  const routeColNames = new Set(
    (sampledRoute?.climbs ?? []).flatMap((climb) => (climb.name ? [climb.name] : [])),
  );
  const tipColNames = new Map(
    cols.filter((col) => routeColNames.has(col.name)).map((col) => [col.slug, col.name]),
  );
  const tipFilter = [
    `event_id.in.(${tipEventIds.join(",")})`,
    ...(tipColNames.size > 0 ? [`col_slug.in.(${Array.from(tipColNames.keys()).join(",")})`] : []),
  ].join(",");
  const { data: memberTipRows } = await supabase
    .from("member_tips")
    .select(TIP_COLUMNS)
    .or(tipFilter)
    .order("created_at", { ascending: false })
    .limit(30);
  const memberTips = tipsForEvent((memberTipRows ?? []) as TipRow[], {
    eventIds: tipEventIds,
    colSlugs: Array.from(tipColNames.keys()),
  });
  const [memberTipAuthors, memberTipTopics] = await Promise.all([
    loadMembers(
      supabase,
      memberTips.map((tip) => tip.profile_id),
    ),
    memberTips.length > 0 ? loadTopicCatalog(supabase).then(topicLabels) : Promise.resolve({}),
  ]);

  // Live-chat: initiële berichten (leden zien ook interne via RLS). Ook na de
  // rit ophalen, zodat de chat als archief deel wordt van het ritverslag.
  let initialChat: ChatMessage[] = [];
  {
    const loadChat = (columns: string) =>
      supabase
        .from("event_chat_messages")
        .select(columns)
        .eq("event_id", id)
        .order("created_at", { ascending: false })
        .limit(eventIsToday ? 50 : 200);
    const chatColumns =
      "id, profile_id, guest_name, body, internal_only, created_at, profiles(display_name)";
    // Zonder migratie 0253 bestaat to_riders niet; dan zonder die kolom.
    const fullChat = await loadChat(`${chatColumns}, to_riders`);
    const { data: chatRows } = fullChat.error ? await loadChat(chatColumns) : fullChat;
    initialChat = ((chatRows ?? []) as unknown as Array<{
      id: string;
      profile_id: string | null;
      guest_name: string | null;
      body: string;
      internal_only: boolean | null;
      to_riders?: boolean | null;
      created_at: string;
      profiles: unknown;
    }>)
      .map((r) => ({
        id: r.id,
        profileId: r.profile_id,
        name: r.profile_id ? nameOf(r.profiles) : r.guest_name || "Gast",
        isGuest: !r.profile_id,
        body: r.body,
        createdAt: r.created_at,
        internal: Boolean(r.internal_only),
        toRiders: Boolean(r.to_riders),
      }))
      .reverse();
  }

  const [eventRidePlan, fuelReview] = await Promise.all([ridePlanPromise, fuelReviewPromise]);

  return (
    <div className="space-y-6">
      <BackLink href={parentEvent ? `/events/${parentEvent.id}` : "/kalender"} label={parentEvent ? parentEvent.title : "Kalender"} />

      {coverUrl && (
        <div className="overflow-hidden rounded-2xl border bg-muted/30">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverUrl}
            alt=""
            className="aspect-[16/7] w-full object-contain sm:aspect-[16/6]"
          />
        </div>
      )}

      <header
        className="tg-event-head space-y-2"
        style={
          {
            "--row-bg": eventTypeColor(event.type),
            "--row-ink": eventTypeInk(event.type),
          } as CSSProperties
        }
      >
        {/* Het dagvak in de eventkleur; globals.css (tg-event-day) maakt het zichtbaar. */}
        <span className="tg-event-day hidden" aria-hidden>
          {new Date(event.start_at).toLocaleDateString("nl-NL", {
            weekday: "short",
            timeZone: "Europe/Amsterdam",
          })}
          <b>
            {new Date(event.start_at).toLocaleDateString("nl-NL", {
              day: "numeric",
              timeZone: "Europe/Amsterdam",
            })}
          </b>
          {new Date(event.start_at).toLocaleDateString("nl-NL", {
            month: "short",
            timeZone: "Europe/Amsterdam",
          })}
        </span>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-block rounded-full bg-secondary px-2 py-0.5 text-xs uppercase tracking-wide text-secondary-foreground">
              {fillClubText(eventLabel(event.type, event.kind), clubTexts)}
            </span>
            <ProgramBadges programs={programs} />
            {ladderTeam && (
              <Link
                href={`/teams/club-ladder/${ladderTeam.id}`}
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium transition hover:bg-muted"
              >
                {ladderTeam.name}
                <ArrowRight className="size-3" />
              </Link>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <WhatsAppShareLink
              text={`${event.title} — ${new Date(event.start_at).toLocaleDateString("nl-NL", {
                day: "numeric",
                month: "long",
                timeZone: "Europe/Amsterdam",
              })}${event.location ? `, ${event.location}` : ""}`}
              path={`/events/${event.id}`}
            />
            {eventIsToday && event.gpx_path && (
              <ShareLiveButton eventId={event.id} />
            )}
            {(drawnTeams || (canManage && (teamDraw || /\s(?:vs\.?|versus)\s/i.test(event.title)))) && (
              <Link href={`/events/${event.id}/loting`}>
                <Button type="button" size="sm" variant="outline">
                  <Shuffle className="size-3.5" />
                  Loting
                </Button>
              </Link>
            )}
            {canManage && (
              <Link href={`/events/${event.id}/bewerk`}>
                <Button type="button" size="sm" variant="outline">
                  <Pencil className="size-3.5" />
                  Bewerk
                </Button>
              </Link>
            )}
          </div>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">
          {event.external_url ? (
            <a
              href={event.external_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-baseline gap-1.5 transition hover:text-primary hover:underline"
              title="Open de event-website"
            >
              {event.title}
              <ArrowUpRight className="size-5 shrink-0 self-center text-muted-foreground" />
            </a>
          ) : (
            event.title
          )}
        </h1>
        <p className="text-muted-foreground">
          {new Date(event.start_at).toLocaleString("nl-NL", {
            dateStyle: "full",
            timeStyle: "short",
            timeZone: "Europe/Amsterdam",
          })}
          {event.location ? ` · ${event.location}` : ""}
          {routeSizeLabel ? ` · ${routeSizeLabel}` : ""}
        </p>
      </header>

      <RaceInfoCard
        pacingHref={pacingHref}
        briefingHref={(event.type === "zrl" || event.type === "ladder") && event.team_id ? `/events/${event.id}/briefing` : null}
        liveHref={
          event.type === "zrl" && event.team_id && event.zwift_event_id
            ? `/live/zrl/${event.id}`
            : ((event.type === "ladder" && event.team_id) || drawnTeams) && event.zwift_event_id && inLadderLiveWindow(Date.parse(event.start_at))
              ? `/events/${event.id}/live`
              : null
        }
        dsHref={dsHref}
        raceCardHref={user && routeEvent.zwift_route_id ? `/api/events/${event.id}/racekaart` : null}
        racepasses={ownRacepasses}
        signupUrl={event.type === "zrl" ? null : zwiftSignupUrl}
        zwiftLinks={[
          ...derivedZwiftLinks(event.zwift_event_id),
          ...zwifterBikesLinks(routeEvent.zwift_route_id),
        ]}
        powerups={
          event.zwift_event_id
            ? eventPowerups({
                eventType: event.zwift_event_type,
                rules: event.zwift_rules,
                tags: event.zwift_tags,
              })
            : null
        }
        links={raceLinks}
      />

      <RaceStreams
        supabase={supabase}
        event={event}
        hasSubEvents={isParentEvent}
        subEvents={subEvents.map((sub) => ({ id: sub.id, startAt: sub.startAt }))}
        userId={user?.id ?? null}
        canManage={canManage}
        selectedStreamId={streamParam((await searchParams)?.stream)}
      />

      {fuelReview ? (
        <EventFuelReviewCard review={fuelReview} />
      ) : eventRidePlan && (
        <EventRidePlan
          eventId={event.id}
          plan={eventRidePlan.plan}
          loadFrom={eventRidePlan.loadFrom}
          loadDay={eventRidePlan.loadDay}
          planner={eventRidePlan.planner}
          saved={eventRidePlan.saved}
        />
      )}

      {isSrc && !isParentEvent && (
        <SrcPanel supabase={supabase} eventId={event.id} signupUrl={event.external_url} />
      )}

      <WhatsAppGroupBlock
        scope="event"
        groups={waGroups ?? []}
        canManage={canManage}
      />

      {sharedDescription && (
        <section className="whitespace-pre-wrap rounded-lg border bg-card p-4 text-sm">
          {sharedDescription}
        </section>
      )}

      {eventDescription && (
        <section className="whitespace-pre-wrap rounded-lg border bg-card p-4 text-sm">
          {eventDescription}
        </section>
      )}

      {umbrellaSignups.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Ben jij erbij?
          </h2>
          <ul className="divide-y rounded-lg border bg-card">
            {umbrellaSignups.map((umbrella) => (
              <li
                key={umbrella.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <Link href={`/teams/${umbrella.id}`} className="font-medium hover:underline">
                  {umbrella.name}
                </Link>
                <TeamAvailabilityButtons
                  teamId={umbrella.id}
                  eventId={event.id}
                  current={umbrella.current}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* FRR-tour: meedoen zeggen voordat je een tijdslot kiest (2026-12-01).
          Zet elke etappe in het schema; zie applyFrrTourBlocks. */}
      {frrLevel === "tour" && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Ben jij erbij?
          </h2>
          <RsvpPicker eventId={event.id} current={myRsvp ?? null} groups={grouped} />
        </section>
      )}

      {frrLevel === "tour" && frrStages.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Etappes
          </h2>
          <ul className="divide-y overflow-hidden rounded-lg border bg-card">
            {frrStages.map((stage) => (
              <li key={stage.id} className="space-y-2 p-3 text-sm">
                <Link
                  href={`/events/${stage.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 hover:underline"
                >
                  <span className="flex items-center gap-2 font-medium">
                    {stage.label}
                    {stage.slots.some((slot) => slot.isMine) && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        Jij rijdt
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground">
                    {new Date(stage.startAt).toLocaleDateString("nl-NL", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      timeZone: "Europe/Amsterdam",
                    })}
                  </span>
                </Link>
                <div className="flex flex-wrap gap-1.5">
                  {stage.slots.map((slot) => (
                    <Link
                      key={slot.id}
                      href={`/events/${slot.id}`}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums hover:bg-secondary",
                        slot.isMine ? "border-primary/50 bg-primary/10" : "bg-background",
                      )}
                    >
                      {slot.label}
                      {slot.zwb.length > 0 && (
                        <span className="text-muted-foreground"> · {slot.zwb.length} <ClubShortName /></span>
                      )}
                    </Link>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {frrLevel === "stage" && isParentEvent && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Tijdsloten
          </h2>
          <ul className="divide-y overflow-hidden rounded-lg border bg-card">
            {frrSlots.map((slot) => {
              const sub = subEvents.find((item) => item.id === slot.id);
              return (
                <li key={slot.id} className="space-y-1">
                  <Link
                    href={`/events/${slot.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-secondary/50"
                  >
                    <span className="flex items-center gap-2 font-medium tabular-nums">
                      {slot.label}
                      {slot.isMine && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                          Jij rijdt
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {new Date(slot.startAt).toLocaleString("nl-NL", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: "Europe/Amsterdam",
                      })}
                    </span>
                  </Link>
                  {slot.zwb.length > 0 && (
                    <LineupNames
                      riders={slot.zwb.map((rider, index) => ({
                        key: `${slot.id}-${index}`,
                        profileId: rider.profileId,
                        name: rider.name,
                        isMe: false,
                      }))}
                      className="px-3 pb-2"
                    />
                  )}
                  <RaceLinkChips links={sub?.zwiftLinks ?? []} className="px-3 pb-3" />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {frrTourId && (
        <FrrStagePanel
          supabase={supabase}
          tourId={frrTourId}
          userId={user?.id ?? null}
          slots={watchSlots}
          stageSwitch={frrLevel === "tour"}
        />
      )}

      {isParentEvent && !isFrr && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {isSrc ? "Races" : "Teams"}
          </h2>
          <ul className="divide-y overflow-hidden rounded-lg border bg-card">
            {subEvents.map((sub) => {
              const wtrlRank = wtrlRanks.get(sub.id);
              const result = wtrlRank ?? teamResults.get(sub.id);
              const rankHref =
                wtrlRank && sub.teamId ? `/teams/${sub.teamId}?uitslag=${wtrlRank.race}#uitslagen` : `/live/zrl/${sub.id}`;
              return (
                <li key={sub.id} className="flex items-stretch">
                  <div className="min-w-0 flex-1 space-y-1">
                    <Link
                      href={`/events/${sub.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-secondary/50"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        {sub.name}
                        {sub.isMine && (
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                            Jouw team
                          </span>
                        )}
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        {new Date(sub.startAt).toLocaleString("nl-NL", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Europe/Amsterdam",
                        })}
                      </span>
                    </Link>
                    <RaceLinkChips
                      links={[
                        ...[racepassLink(sub.teamId, "Racepass")].filter(
                          (link): link is RaceLink => link !== null,
                        ),
                        ...sub.zwiftLinks,
                        ...[teamDiscordLink(discordTeams, sub.teamId)].filter(
                          (link): link is RaceLink => link !== null,
                        ),
                      ]}
                      className="px-3 pb-3"
                    />
                    {sub.teamId && (lineupByTeam.get(sub.teamId) ?? []).length > 0 && (
                      <LineupNames riders={lineupByTeam.get(sub.teamId) ?? []} className="px-3 pb-3" />
                    )}
                  </div>
                  {result && <ZrlTeamRank rank={result.rank} teams={result.teams} href={rankHref} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {clubSplits.length > 0 && <ClubSplits tables={clubSplits} meId={user?.id ?? null} />}

      {isLadderRace && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Ben jij erbij?
          </h2>
          <RsvpPicker eventId={event.id} current={myRsvp ?? null} groups={grouped} />
        </section>
      )}

      {ladderTeam && (ownLineup.length > 0 || (ladderTeam.options && !ladderTeam.fromLadder)) && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {ladderTeam.fromLadder ? "Opstelling" : "Selectie"}
            {ownLineup.length > 0 ? ` (${ownLineup.length})` : ""}
          </h2>
          {ownLineup.length > 0 && <LineupNames riders={ownLineup} className="rounded-lg border bg-card p-3" />}
          {ladderTeam.options && !ladderTeam.fromLadder && ladderTeam.options.length > 0 && (
            <LadderSelection
              teamId={ladderTeam.id}
              eventId={event.id}
              options={ladderTeam.options}
              selected={ladderTeam.selected}
            />
          )}
        </section>
      )}

      {!isParentEvent && !ladderTeam && ownLineup.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Opstelling ({ownLineup.length})
          </h2>
          <LineupNames riders={ownLineup} className="rounded-lg border bg-card p-3" />
        </section>
      )}

      {drawnTeams && <DrawTeamsCard eventId={event.id} draw={drawnTeams} />}
      {teamDraw && drawForecast && (
        <DrawForecastCard
          forecast={drawForecast}
          teamA={teamDraw.teamA}
          teamB={teamDraw.teamB}
          drawn={Boolean(drawnTeams)}
          noProfile={teamDraw.riders.filter((rider) => rider.roster).map((rider) => rider.profileId)}
        />
      )}

      {ladderResult ? (
        <LadderResultView result={ladderResult} />
      ) : (
        ladderExpected && <LadderExpectedResultView {...ladderExpected} />
      )}

      {zrlRace &&
        (zrlResult ? (
          <ZrlResultView {...zrlResult} />
        ) : (
          zrlExpectedOpen && (
            <Suspense fallback={<ZrlExpectedResultFallback />}>
              <ZrlExpectedResultView eventId={zrlRace.id} />
            </Suspense>
          )
        ))}

      <ZwiftRacingSignups rows={zwiftRacingSignups} />

      {ladderRouteAdvice && (
        <section id="parcoursadvies" className="scroll-mt-20 space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Parcoursadvies</h2>
          <div className="rounded-lg border bg-card p-4">
            <LadderRouteAdviceView
              routeAdvice={ladderRouteAdvice.routeAdvice}
              opponent={ladderRouteAdvice.opponent}
              options={ladderRouteAdvice.routeRows}
              selection={ladderRouteAdvice.selection}
              routesOnly
            />
          </div>
        </section>
      )}

      {ladderMatchup && (
        <LadderMatchupView
          matchup={ladderMatchup.matchup}
          byFocus={ladderMatchup.byFocus}
          routeLabel={ladderMatchup.routeLabel}
          powerScope={powerScope}
        />
      )}

      {showTttPlan && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              TTT-plan{tttPlan && !tttPlan.published ? " (concept)" : ""}
            </h2>
            {canManageTtt && (
              <Link
                href={
                  tttPlan
                    ? `/teams/ttt-planner/${tttPlan.id}`
                    : `/teams/ttt-planner?event=${event.id}&team=${event.team_id}`
                }
                className={cn(buttonVariants({ size: "sm", variant: "outline" }))}
              >
                {tttPlan ? "Open plan" : "TTT-plan maken"}
              </Link>
            )}
          </div>
          {tttPlan && tttPlan.riders.length > 0 && (
            <ol className="divide-y rounded-lg border bg-card text-sm">
              {tttPlan.riders.map((rider, index) => (
                <li key={rider.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 truncate">
                    <span className="mr-2 tabular-nums text-muted-foreground">{index + 1}</span>
                    {rider.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {rider.pullWatts != null ? `${rider.pullWatts} w` : "-"}
                    {" · "}
                    {rider.pullSeconds != null ? `${rider.pullSeconds} s` : "-"}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {zwiftRoute && (
        <ZwiftRouteSection
          routeName={zwiftRoute.routeName}
          world={zwiftRoute.world}
          laps={event.laps}
          totalKm={zwiftRoute.route.totalKm}
          leadInKm={zwiftRoute.route.leadInKm}
          segments={zwiftRoute.route.segments}
          accents={zwiftRoute.route.accents}
          shape={zwiftRoute.shape}
        />
      )}

      {gpxUrl &&
        (eventIsToday ? (
          <EventLiveTicker
            gpxUrl={gpxUrl}
            gpxDownloadUrl={gpxDownloadUrl}
            eventStartAt={event.start_at}
            sessions={eventLiveSessions}
            initialPositions={eventLivePositions}
            raceKm={eventRouteSize(event).distanceKm ?? (Number(event.distance_km) || null)}
            cols={cols}
            climbOverrides={climbOverrides}
            pois={eventPois}
            zones={eventZones}
          />
        ) : (
          <RouteSection
            gpxUrl={gpxUrl}
            gpxDownloadUrl={gpxDownloadUrl}
            cols={cols}
            eventId={event.id}
            canManage={canManage}
            initialClimbs={climbOverrides}
            initialPois={eventPois}
            initialZones={eventZones}
            currentUserId={user?.id ?? null}
          />
        ))}

      {eventIsToday && (
        <EventChat
          eventId={event.id}
          mode="realtime"
          currentUserId={user?.id ?? null}
          isMember={Boolean(user)}
          canModerate={access.has("content.moderate_posts")}
          canMessageRiders={canManage}
          initialMessages={initialChat}
        />
      )}

      {windForecast &&
        (routeForecast && sampledRoute && !eventIsToday ? (
          <RouteWeather
            forecast={windForecast}
            rideBearing={rideBearing}
            routePoints={routeForecast}
            segments={sampledRoute.segments}
            climbs={sampledRoute.climbs}
            totalKm={sampledRoute.totalKm}
            startAtIso={event.start_at}
            defaultWkg={defaultWkg}
            riderWeightKg={riderWeightKg}
            planWkg={planWkg}
          />
        ) : (
          <WindSummary forecast={windForecast} rideBearing={rideBearing} />
        ))}

      {isSrcSunday && user && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Ben jij erbij?
          </h2>
          {srcSignup || srcCanAutoJoin ? (
            <TeamAvailabilityButtons
              teamId={srcSignup?.teamId ?? ""}
              eventId={event.id}
              current={srcSignup?.current ?? null}
              save={setSrcAvailability.bind(null, event.id)}
            />
          ) : (
            <Link href="/src" className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
              Kies je team
            </Link>
          )}
          {srcRiders.length > 0 && <SrcSundayAvailability riders={srcRiders} />}
        </section>
      )}

      {!isParentEvent && !isRaceWeek && !isSrcSunday && !isLadderRace && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Ben jij erbij?
          </h2>
          <RsvpPicker eventId={event.id} current={myRsvp ?? null} groups={grouped} />
          {/* Goededoelenrit: doel en sponsorgeld staan in de module Uitdaging (0337). */}
          {event.kind === "goed_doel" && club.isEnabled("uitdaging") && (
            <Link
              href="/uitdaging"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              {club.moduleLabel("uitdaging")}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </section>
      )}

      {liveTimingOutcome && (
        <LiveTimingPanel
          eventId={event.id}
          eventTitle={event.title}
          initialOutcome={liveTimingOutcome}
          sourceUrl={event.live_timing_url}
        />
      )}

      {zwiftPowerUrl ? (
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Uitslag
          </h2>
          <a
            href={zwiftPowerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Bekijk de uitslag op ZwiftPower →
          </a>
        </section>
      ) : (
        (event.results_url || results.length > 0 || (canManage && !ladderResult)) && (
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Uitslag — <MemberNoun plural />{" "}
              {results.length > 0 && (
                <span className="text-muted-foreground">({results.length})</span>
              )}
            </h2>
            {canManage && event.results_url && (
              <RefreshResultsButton eventId={event.id} />
            )}
          </header>

          {event.results_url && (
            <a
              href={event.results_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Volledige uitslag op {prettyHost(event.results_url) ?? "de bron"}
              <ArrowUpRight className="size-3.5" />
            </a>
          )}

          {event.results_scrape_error && canManage && (
            <p className="text-xs text-destructive">
              {event.results_scrape_error}
            </p>
          )}

          {results.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {event.results_url
                ? "Nog geen uitslag opgehaald."
                : canManage
                  ? "Voeg een uitslag-URL toe via Bewerk, of voeg hieronder handmatig deelnemers toe."
                  : "Nog geen uitslag beschikbaar."}
            </p>
          ) : (
            <ResponsiveTable
              dense
              rows={results}
              rowKey={(r) => r.id}
              columns={[
                {
                  key: "name",
                  header: "Naam",
                  primary: true,
                  cell: (r) => (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {r.profileId ? (
                        <Link
                          href={`/leden/${r.profileId}`}
                          className="font-medium hover:underline"
                        >
                          {r.scrapedName}
                        </Link>
                      ) : (
                        <span>{r.scrapedName}</span>
                      )}
                      {r.matchedVia === "zwb_mention" && (
                        <span className="rounded-full bg-secondary px-1.5 py-0.5 text-xs text-secondary-foreground">
                          <ClubShortName />
                        </span>
                      )}
                      {r.isManual && (
                        <span
                          className="rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
                          title="Handmatig toegevoegd"
                        >
                          handmatig
                        </span>
                      )}
                    </span>
                  ),
                },
                {
                  key: "position",
                  header: "#",
                  cell: (r) => r.position ?? "—",
                  cellClassName: "tabular-nums text-muted-foreground",
                },
                {
                  key: "time",
                  header: "Tijd",
                  align: "right",
                  cell: (r) => r.timeText ?? "—",
                },
                {
                  key: "category",
                  header: "Cat.",
                  align: "right",
                  cell: (r) =>
                    r.category
                      ? `${r.category}${r.categoryRank != null ? ` · ${r.categoryRank}e` : ""}`
                      : "—",
                  cellClassName: "text-muted-foreground",
                },
                ...(canManage
                  ? [
                      {
                        key: "actions",
                        header: <span className="sr-only">Acties</span>,
                        align: "right" as const,
                        cardAction: true,
                        cell: (r: (typeof results)[number]) => (
                          <RemoveResultButton resultId={r.id} />
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          )}

          {canManage && (
            <div className="pt-1">
              <ManualResultForm eventId={event.id} />
            </div>
          )}

          {lastScrapeAt && results.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Laatst opgehaald:{" "}
              {new Date(lastScrapeAt).toLocaleString("nl-NL", {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </p>
          )}
        </section>
        )
      )}

      <VanLeden
        eventId={event.id}
        tips={memberTips}
        authors={memberTipAuthors}
        colNames={tipColNames}
        topicNames={memberTipTopics}
        viewerId={user?.id ?? ""}
        canModerate={access.has("community.manage") || access.has("content.moderate_posts")}
      />

      <section className="space-y-3 rounded-lg border bg-card p-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Foto&apos;s ({photoData.length})
          </h2>
          {user && <EventPhotoUploader eventId={event.id} />}
        </header>
        <EventPhotoGallery
          eventId={event.id}
          photos={photoData}
          currentUserId={user?.id ?? null}
          canModerate={access.has("content.moderate_posts")}
        />
      </section>

      <EventReports
        eventId={event.id}
        eventTitle={event.title}
        currentUserId={user?.id ?? null}
        canModerate={access.has("content.moderate_posts")}
        reports={eventReports}
        myResult={myEventResult}
      />

      {!eventIsToday && initialChat.length > 0 && (
        <EventChat
          eventId={event.id}
          mode="poll"
          currentUserId={user?.id ?? null}
          isMember={Boolean(user)}
          canModerate={access.has("content.moderate_posts")}
          initialMessages={initialChat}
          readOnly
        />
      )}
    </div>
  );
}

/** De gekozen stream uit ?stream=, alleen als het een id kan zijn. */
function streamParam(value: string | string[] | undefined): string | null {
  return typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value) ? value : null;
}

