// Van een Zwift-eventlink naar een route.
//
// De publieke Zwift-event-API is zonder login bereikbaar en geeft per event een
// `routeId`, het aantal ronden en de afstand. Dat `routeId` komt één-op-één voor
// in de `zwift-data`-package, die de naam, wereld, lead-in en — belangrijk voor
// het pacingplan — de klim- en sprintsegmenten mét kilometrering levert. Voor
// een Zwift-route is dus geen klimdetectie nodig.
//
// `scanZwiftEvents` in external-scan.ts praat al met dezelfde host voor de
// kalenderscan; het rij-type wordt daar hergebruikt.

import { segments } from "zwift-data";
import { routes } from "@/lib/zwift/routes";
import { routeLap, segmentNames } from "@/lib/zwift/route-segments";
import { segmentLengths, type SegmentLength } from "@/lib/zwift/segment-lengths";
import { safeFetch } from "@/lib/net/safe-fetch";
import { isZwiftWorkoutUrl, summarizeZwo, type ZwoSummary } from "@/lib/zwift/zwo";
import {
  parseZwiftDate,
  zwiftEventUrl,
  type ZwiftEventApiRow,
} from "@/lib/events/external-scan";

export const ZWIFT_PUBLIC_EVENT_BASE =
  "https://us-or-rly101.zwift.com/api/public/events";

export type ZwiftRouteInfo = {
  routeId: number;
  slug: string;
  name: string;
  world: string;
  /** Eén ronde, zonder lead-in (km). */
  distanceKm: number;
  elevationM: number;
  leadInKm: number;
  leadInElevationM: number;
  isLap: boolean;
  stravaSegmentId: number | null;
  accents: RouteAccent[];
};

/** Een genoemd stuk route waar een pacingplan een accent op kan leggen. */
export type RouteAccent = {
  slug: string;
  name: string;
  kind: "climb" | "sprint";
  /** Km binnen één ronde. */
  startKm: number;
  endKm: number;
  avgInclinePct: number | null;
};

export type ZwiftEventInfo = {
  eventId: number;
  title: string;
  /** Omschrijving van de organisator, zoals Zwift hem levert. */
  description: string | null;
  imageUrl: string | null;
  startAt: string | null;
  distanceKm: number | null;
  durationMinutes: number | null;
  laps: number | null;
  externalUrl: string;
  routeId: number | null;
  route: ZwiftRouteInfo | null;
  /** RACE, TIME_TRIAL, TEAM_TIME_TRIAL, GROUP_RIDE, … */
  eventType: string | null;
  /** Spelregels van het event en alle subgroepen samen. */
  rules: string[];
  /** Tags van het event en alle subgroepen samen, zonder tijdstempels. */
  tags: string[];
  /** Opgelegd frame (zwift-data-id), of null. */
  bikeHash: number | null;
  /** Subgroepen met een eigen start; bij de ZRL liggen die een minuut uit elkaar. */
  subgroups: ZwiftSubgroupStart[];
  /**
   * Het workoutbestand van een groepstraining: dat van de eerste subgroep die
   * er een heeft, anders dat van het event. Subgroepen kunnen elk een eigen
   * workout hebben; het eventblok is voor iedereen hetzelfde.
   */
  workoutUrl?: string | null;
};

export type ZwiftSubgroupStart = {
  id: string;
  label: string;
  startAt: string;
  /** Per groep; bij de ZRL rijden A en B soms een ronde meer dan C en D. */
  laps: number | null;
  distanceKm: number | null;
  /** Per groep; bij de ZRL rijden A/B soms een andere route dan C/D. */
  routeId: number | null;
};

// --- Pure logica ---------------------------------------------------------

/**
 * Haalt het event-id uit wat een beheerder plakt: een volledige zwift.com-URL,
 * een URL met querystring of anker, of gewoon het nummer.
 */
export function parseZwiftEventUrl(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const bare = /^\d+$/.exec(trimmed);
  if (bare) return toEventId(trimmed);

  const match = /zwift\.com\/(?:[a-z-]+\/)?events\/view\/(\d+)/i.exec(trimmed);
  if (match) return toEventId(match[1]);

  // De publieke API-vorm, voor het geval iemand die plakt.
  const api = /zwift\.com\/api\/public\/events\/(\d+)/i.exec(trimmed);
  if (api) return toEventId(api[1]);

  return null;
}

function toEventId(value: string): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * De klimmen en sprints op een route, met hun kilometrering binnen één ronde.
 * Uit zwift-data; kent die van een route geen enkele sprint (of geen enkele
 * klim), dan die soort uit Zwifts eigen tabel (tableAccents).
 */
export function accentsForRoute(routeSlug: string): RouteAccent[] {
  const route = routes.find((item) => item.slug === routeSlug);
  if (!route) return [];
  const known = zwiftDataAccents(route.segmentsOnRoute);
  const table = tableAccents(route.id === undefined ? null : routeLap(route.id), segmentNames(), segmentLengths);
  const missing = (kind: RouteAccent["kind"]) => !known.some((accent) => accent.kind === kind);
  return [...known, ...table.filter((accent) => missing(accent.kind))].sort((a, b) => a.startKm - b.startKm);
}

/**
 * Sprints en KOM's uit de Sauce-export (plek binnen de ronde) met de lengte uit
 * de GameDictionary. zwift-data loopt achter: Bon Voyage en Gentil 8 (ZRL,
 * 2026-12-01) stonden er zonder hun sprints in. Een segment dat in de aanloop
 * begint, krijgt een negatieve km, zoals in de tabel.
 */
export function tableAccents(
  lap: Array<[string, number]> | null,
  names: Record<string, string>,
  lengths: Readonly<Record<string, SegmentLength>>,
): RouteAccent[] {
  if (!lap) return [];
  return lap.flatMap(([segmentId, offsetM]) => {
    const length = lengths[segmentId];
    if (!length) return [];
    const startKm = Math.round(offsetM) / 1000;
    return [
      {
        slug: `zwift-${segmentId}`,
        name: (names[segmentId] ?? "").trim() || (length.kind === "sprint" ? "Sprint" : "KOM"),
        kind: length.kind,
        startKm,
        endKm: Math.round((startKm + length.km) * 1000) / 1000,
        avgInclinePct: null,
      } satisfies RouteAccent,
    ];
  });
}

function zwiftDataAccents(segmentsOnRoute: ReadonlyArray<{ segment: string; from: number; to: number }>): RouteAccent[] {
  return segmentsOnRoute
    .flatMap((onRoute) => {
      const segment = segments.find((item) => item.slug === onRoute.segment);
      if (!segment) return [];
      if (segment.type !== "climb" && segment.type !== "sprint") return [];
      return [
        {
          slug: segment.slug,
          name: segment.name,
          kind: segment.type,
          startKm: onRoute.from,
          endKm: onRoute.to,
          avgInclinePct: segment.avgIncline ?? null,
        } satisfies RouteAccent,
      ];
    })
    .sort((a, b) => a.startKm - b.startKm);
}

/** Een rondesegment (zwift-data type "segment", zoals de Jarvis Lap), met km binnen één ronde. */
export type RouteLapSegment = { slug: string; name: string; startKm: number; endKm: number };

/**
 * De rondesegmenten op een route. Die staan los van accentsForRoute: het
 * pacingplan kent alleen klimmen en sprints, het racebriefje ook deze.
 */
export function lapSegmentsForRoute(routeSlug: string): RouteLapSegment[] {
  const route = routes.find((item) => item.slug === routeSlug);
  if (!route) return [];
  return route.segmentsOnRoute
    .flatMap((onRoute) => {
      const segment = segments.find((item) => item.slug === onRoute.segment);
      if (segment?.type !== "segment") return [];
      return [{ slug: segment.slug, name: segment.name, startKm: onRoute.from, endKm: onRoute.to }];
    })
    .sort((a, b) => a.startKm - b.startKm);
}

/** Vertaalt een `routeId` uit de Zwift-API naar wat wij van die route weten. */
export function routeFromZwiftId(routeId: number): ZwiftRouteInfo | null {
  const route = routes.find((item) => item.id === routeId);
  if (!route) return null;

  return {
    routeId,
    slug: route.slug,
    name: route.name,
    world: route.world,
    distanceKm: route.distance,
    elevationM: route.elevation,
    leadInKm: route.leadInDistance ?? 0,
    leadInElevationM: route.leadInElevation ?? 0,
    isLap: route.lap,
    stravaSegmentId: route.stravaSegmentId ?? null,
    accents: accentsForRoute(route.slug),
  };
}

/**
 * Zet een event-API-rij om in wat het eventformulier nodig heeft. Puur, zodat
 * het op een vastgelegde JSON getest kan worden.
 *
 * De afstand van het event gaat vóór die van de route: een event rijdt vaak
 * meerdere ronden of stopt eerder.
 */
export function mapZwiftEvent(row: ZwiftEventApiRow): ZwiftEventInfo | null {
  const eventId = row.id == null ? null : toEventId(String(row.id));
  if (!eventId) return null;

  const routeId =
    row.routeId == null ? null : toEventId(String(row.routeId)) ?? null;
  const durationSeconds = Number(row.durationInSeconds);

  return {
    eventId,
    title: (row.name ?? "").trim(),
    description: (row.description ?? "").trim() || null,
    imageUrl: (row.imageUrl ?? "").trim() || null,
    startAt: row.eventStart ?? null,
    distanceKm: positiveKm(row.distanceInMeters),
    durationMinutes:
      Number.isFinite(durationSeconds) && durationSeconds > 0
        ? Math.round(durationSeconds / 60)
        : null,
    laps: positiveLaps(row.laps),
    externalUrl: zwiftEventUrl(eventId),
    routeId,
    route: routeId === null ? null : routeFromZwiftId(routeId),
    ...zwiftEventRules(row),
    subgroups: (row.eventSubgroups ?? []).flatMap((group) => {
      const startAt = parseZwiftDate(group.eventSubgroupStart ?? undefined);
      if (group.id == null || !startAt) return [];
      return [
        {
          id: String(group.id),
          label: (group.subgroupLabel ?? group.label ?? "").trim(),
          startAt,
          laps: positiveLaps(group.laps),
          distanceKm: positiveKm(group.distanceInMeters),
          routeId: group.routeId == null ? null : toEventId(String(group.routeId)),
        },
      ];
    }),
    workoutUrl:
      [...(row.eventSubgroups ?? []).map((group) => group.customUrl), row.customUrl]
        .map((url) => (url ?? "").trim())
        .find(isZwiftWorkoutUrl) ?? null,
  };
}

function positiveLaps(value: unknown): number | null {
  const laps = Number(value);
  return Number.isFinite(laps) && laps > 0 ? laps : null;
}

function positiveKm(meters: unknown): number | null {
  const value = Number(meters);
  return Number.isFinite(value) && value > 0 ? value / 1000 : null;
}

/**
 * De categorieletter van een ZRL-team: "ZRL A", "B1", "Bdev", "ZRL Zwiftladies
 * C". Alleen het laatste woord, zodat "Zwiftladies" geen Z en "Development"
 * geen D wordt.
 */
export function zrlCategoryFromTeamName(name: string | null | undefined): string | null {
  const last = (name ?? "").trim().split(/\s+/).pop() ?? "";
  return /^([A-E])(?:\d+|dev)?$/i.exec(last)?.[1].toUpperCase() ?? null;
}

/**
 * De subgroep met de categorieletter van het team; null als die er niet of
 * dubbel in staat. Bewust niet op inschrijvers: bij het plakken van de link
 * staat er meestal nog niemand ingeschreven.
 */
export function pickOwnSubgroup(
  subgroups: ZwiftSubgroupStart[],
  category: string | null,
): ZwiftSubgroupStart | null {
  if (!category) return null;
  const matches = subgroups.filter((group) => group.label.toUpperCase() === category);
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Het event zoals de eigen subgroep het rijdt: route, ronden en afstand van die
 * groep. Het event zelf geeft bij de ZRL de route van C/D op, ook als A/B een
 * andere rijden (gemeten 2026-10-06: event Urumaze, A en B Makuri 40).
 */
export function eventForSubgroup(
  event: ZwiftEventInfo,
  own: ZwiftSubgroupStart | null,
): ZwiftEventInfo {
  if (!own) return event;
  const ownRoute = own.routeId !== null && own.routeId !== event.routeId;
  return {
    ...event,
    laps: own.laps ?? event.laps,
    distanceKm: own.distanceKm ?? event.distanceKm,
    routeId: own.routeId ?? event.routeId,
    route: ownRoute ? routeFromZwiftId(own.routeId as number) : event.route,
  };
}

/**
 * De starttijd voor het eventformulier. Met een eigen subgroep die van die
 * groep; anders de vroegste groepstart, en zonder groepen `eventStart`.
 */
export function zwiftStartFor(
  event: Pick<ZwiftEventInfo, "startAt" | "subgroups">,
  own: ZwiftSubgroupStart | null,
): string | null {
  if (own) return own.startAt;
  const starts = event.subgroups.map((group) => group.startAt).sort();
  return starts[0] ?? parseZwiftDate(event.startAt ?? undefined);
}

/**
 * De spelregels van een event voor het pacingplan. Zwift zet ze op het event én
 * per subgroep, en niet altijd op beide gelijk (gemeten: NO_TT_BIKES staat
 * vaker op de subgroep); daarom de vereniging. `timestamp=` is een wijzigings-
 * stempel en geen regel.
 */
export function zwiftEventRules(
  row: ZwiftEventApiRow,
): Pick<ZwiftEventInfo, "eventType" | "rules" | "tags" | "bikeHash"> {
  const groups = row.eventSubgroups ?? [];
  const unique = (values: Array<string | null | undefined>) => [
    ...new Set(values.map((value) => (value ?? "").trim()).filter(Boolean)),
  ];
  const bike = [row.bikeHash, ...groups.map((group) => group.bikeHash)]
    .map((value) => (value == null ? NaN : Number(value)))
    .find((value) => Number.isSafeInteger(value) && value > 0);
  return {
    eventType: (row.eventType ?? row.type ?? "").trim() || null,
    rules: unique([...(row.rulesSet ?? []), ...groups.flatMap((group) => group.rulesSet ?? [])]),
    tags: unique([...(row.tags ?? []), ...groups.flatMap((group) => group.tags ?? [])]).filter(
      (tag) => !/^timestamp=/i.test(tag),
    ),
    bikeHash: bike ?? null,
  };
}

/**
 * Totale afstand en hoogtemeters van het event: lead-in plus zoveel ronden als
 * er gereden worden. Zonder `laps` leiden we het rondental af uit de afstand die
 * het event zelf opgeeft, want een event zonder rondental heeft wél een afstand.
 */
export function eventRouteTotals(info: ZwiftEventInfo): {
  distanceKm: number;
  elevationM: number;
  laps: number;
} | null {
  const route = info.route;
  if (!route) return null;

  const lapKm = route.distanceKm;
  if (lapKm <= 0) return null;

  const laps =
    info.laps ??
    (info.distanceKm
      ? Math.max(1, Math.round((info.distanceKm - route.leadInKm) / lapKm))
      : 1);

  return {
    distanceKm: route.leadInKm + laps * lapKm,
    elevationM: Math.round(route.leadInElevationM + laps * route.elevationM),
    laps,
  };
}

// --- Netwerk -------------------------------------------------------------

type EventsClient = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
};

/**
 * Haalt de spelregels van een gekoppeld Zwift-event op en zet ze op het event
 * (migratie 0176). Best effort: zonder regels rekent het pacingplan met een
 * gewone wedstrijd, dus een fout hier houdt niets tegen.
 */
export async function storeZwiftEventRules(
  admin: EventsClient,
  eventId: string,
  zwiftEventId: number,
): Promise<boolean> {
  const result = await fetchZwiftPublicEvent(zwiftEventId);
  if (!result.ok) return false;
  const update: Record<string, unknown> = {
    zwift_event_type: result.event.eventType,
    zwift_rules: result.event.rules,
    zwift_tags: result.event.tags,
    zwift_bike_hash: result.event.bikeHash,
  };
  // De workout van een groepstraining (migratie 0376). Is het bestand even niet
  // te lezen, dan blijft de vorige staan; zonder workout-link gaat hij eraf.
  const workout = await zwiftWorkoutFor(result.event);
  if (workout !== undefined) update.zwift_workout = workout;
  const { error } = await admin.from("events").update(update).eq("id", eventId);
  return !error;
}

export type ZwiftWorkout = ZwoSummary & { url: string };

/**
 * De samengevatte workout van een event: null als het geen groepstraining met
 * workoutbestand is, undefined als het bestand niet te lezen was.
 */
async function zwiftWorkoutFor(
  event: ZwiftEventInfo,
  timeoutMs?: number,
): Promise<ZwiftWorkout | null | undefined> {
  if ((event.eventType ?? "").toUpperCase() !== "GROUP_WORKOUT" || !event.workoutUrl) return null;
  const summary = await fetchZwiftWorkout(event.workoutUrl, timeoutMs);
  return summary ? { ...summary, url: event.workoutUrl } : undefined;
}

/** Haalt een workoutbestand van cdn.zwift.com op en vat het samen; null bij een fout. */
export async function fetchZwiftWorkout(url: string, timeoutMs = 5000): Promise<ZwoSummary | null> {
  if (!isZwiftWorkoutUrl(url)) return null;
  try {
    const response = await safeFetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    return summarizeZwo(await response.text());
  } catch {
    return null;
  }
}

/**
 * Dezelfde workout? Per veld: jsonb geeft de sleutels in een eigen volgorde
 * terug, dus een vergelijking van de JSON-tekst zag elk uur een wijziging. Puur.
 */
export function sameZwiftWorkout(next: ZwiftWorkout | null, stored: unknown): boolean {
  if (next === null || stored == null || typeof stored !== "object") return next === null && stored == null;
  const old = stored as Record<string, unknown>;
  return (
    old.name === next.name &&
    Number(old.seconds) === next.seconds &&
    Number(old.pct) === next.pct &&
    old.url === next.url &&
    blocksKey(old.blocks) === blocksKey(next.blocks)
  );
}

/** De blokken als vaste tekst, los van de sleutelvolgorde; een opgeslagen workout van vóór 2026-12-01 heeft er geen. */
function blocksKey(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value
    .map((block) => {
      const row = (block ?? {}) as Record<string, unknown>;
      return [row.minutes, row.low, row.high, row.kind, row.burstSeconds ?? 0].map(String).join(",");
    })
    .join("|");
}

/** Hoe ver vooruit de workout van een groepstraining elk uur wordt nagekeken. */
const WORKOUT_REFRESH_DAYS = 14;
/** Meer per ronde niet: elk event kost twee verzoeken aan Zwift. */
const WORKOUT_REFRESH_MAX_EVENTS = 6;
/** Per verzoek in de cron, die zelf maar een paar seconden heeft. */
const WORKOUT_REFRESH_TIMEOUT_MS = 2500;

/**
 * Leest de workout van de komende gekoppelde groepstrainingen opnieuw in, zodat
 * een aangepaste workout vanzelf in het schema komt. De trainingscron roept dit
 * elk uur aan, vóór refreshEventWorkouts. Geeft de events waarvan de workout
 * veranderde.
 */
export async function refreshZwiftWorkouts(
  admin: EventsClient,
  options: { deadline?: number; now?: Date } = {},
): Promise<string[]> {
  const now = options.now ?? new Date();
  const until = new Date(now.getTime() + WORKOUT_REFRESH_DAYS * 86_400_000);
  const { data } = await admin
    .from("events")
    .select("id, zwift_event_id, zwift_workout")
    .eq("zwift_event_type", "GROUP_WORKOUT")
    .not("zwift_event_id", "is", null)
    .gt("start_at", now.toISOString())
    .lt("start_at", until.toISOString())
    .order("start_at", { ascending: true })
    .limit(WORKOUT_REFRESH_MAX_EVENTS);

  const changed: string[] = [];
  for (const row of (data ?? []) as Array<{ id: string; zwift_event_id: number; zwift_workout: unknown }>) {
    // Twee verzoeken moeten nog passen; wat overblijft, volgt de ronde erna.
    if (options.deadline != null && Date.now() + 2 * WORKOUT_REFRESH_TIMEOUT_MS > options.deadline) break;
    const result = await fetchZwiftPublicEvent(Number(row.zwift_event_id), WORKOUT_REFRESH_TIMEOUT_MS);
    if (!result.ok) continue;
    const workout = await zwiftWorkoutFor(result.event, WORKOUT_REFRESH_TIMEOUT_MS);
    if (workout === undefined || sameZwiftWorkout(workout, row.zwift_workout)) continue;
    const { error } = await admin.from("events").update({ zwift_workout: workout }).eq("id", row.id);
    if (!error) changed.push(row.id);
  }
  return changed;
}

export type ZwiftEventResult =
  | { ok: true; event: ZwiftEventInfo; /** De ruwe API-rij, voor de spiegel in zwift_events. */ raw?: ZwiftEventApiRow }
  | { ok: false; error: string };

/**
 * Haalt één publiek Zwift-event op. Geen auth nodig; `accept: application/json`
 * is wel verplicht, anders geeft Zwift protobuf terug (zie
 * docs/omnium-zwift-api-spike.md).
 */
export async function fetchZwiftPublicEvent(
  eventId: number,
  timeoutMs = 10000,
): Promise<ZwiftEventResult> {
  try {
    const response = await safeFetch(`${ZWIFT_PUBLIC_EVENT_BASE}/${eventId}`, {
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 404) {
      return { ok: false, error: "Zwift kent dit event niet (meer)." };
    }
    if (!response.ok) {
      return { ok: false, error: `Zwift gaf status ${response.status}.` };
    }

    const raw = (await response.json()) as ZwiftEventApiRow;
    const event = mapZwiftEvent(raw);
    if (!event) return { ok: false, error: "Zwift gaf geen bruikbaar event terug." };
    return { ok: true, event, raw };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Zwift-event ophalen faalde.",
    };
  }
}
