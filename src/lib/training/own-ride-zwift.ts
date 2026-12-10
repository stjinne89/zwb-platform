// Een eigen rit uit een geplakte Zwift-link. Het lid wil een Zwift-event in het
// eigen schema zetten zonder er een clubevent van te maken: dat zou de hele club
// zien, met een pushbericht. Dit rekent uit wat het formulier "Rit inplannen"
// vooraf invult; het lid kan alles nog aanpassen.
//
// Duur en zwaarte volgen dezelfde modellen als een clubevent met Zwift-link
// (lib/training/events.ts): race en tijdrit met het racemodel, een groepsrit met
// het groepsrittempo, een groepstraining zonder vaste duur op een uur.
//
// Puur, zodat het te testen is; de server haalt het event op.

import {
  eventRouteTotals,
  zwiftStartFor,
  type ZwiftEventInfo,
} from "@/lib/events/zwift-route";
import {
  estimateZwiftGroupRideMinutes,
  estimateZwiftRaceMinutes,
  zwiftGroupKind,
  zwiftRaceKind,
  type ClubEventRow,
} from "@/lib/training/events";

export type OwnRideEffort = "rustig" | "duur" | "tempo" | "zwaar";

export type OwnRideZwiftPrefill = {
  zwiftEventId: number;
  title: string;
  externalUrl: string;
  /** "YYYY-MM-DD" in Amsterdamse tijd, of null zonder starttijd. */
  date: string | null;
  /** "HH:MM" in Amsterdamse tijd, of null zonder starttijd. */
  time: string | null;
  /** Op 5 minuten, binnen de grenzen van het formulier; null als het niet te schatten is. */
  durationMinutes: number | null;
  /** Null: het event zegt niets over de zwaarte, het formulier houdt zijn keuze. */
  effort: OwnRideEffort | null;
};

const MIN_MINUTES = 15;
const MAX_MINUTES = 480;
/** Mediaan van gereden groepstrainingen zonder workoutbestand; zie events.ts. */
const GROUP_WORKOUT_MINUTES = 60;

const AMSTERDAM = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Amsterdam",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function amsterdamDateTime(iso: string): { date: string; time: string } | null {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return null;
  const parts = Object.fromEntries(
    AMSTERDAM.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

function formMinutes(minutes: number | null): number | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return null;
  const rounded = Math.round(minutes / 5) * 5;
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, rounded));
}

export function ownRidePrefillFromZwift(event: ZwiftEventInfo): OwnRideZwiftPrefill {
  // Het lid kiest zijn eigen categorie in Zwift; ZWB weet die niet per lid. De
  // vroegste start is hooguit een paar minuten te vroeg en blijft aan te passen.
  const startAt = zwiftStartFor(event, null);
  const when = startAt ? amsterdamDateTime(startAt) : null;

  const totals = eventRouteTotals(event);
  const row: ClubEventRow = {
    id: "",
    title: event.title,
    type: "zwift",
    start_at: startAt ?? "",
    end_at: null,
    distance_km: totals?.distanceKm ?? event.distanceKm,
    elevation_m: totals?.elevationM ?? null,
    zwift_route_id: event.routeId,
    laps: totals?.laps ?? event.laps,
    zwift_event_type: event.eventType,
    zwift_tags: event.tags,
  };

  const raceKind = zwiftRaceKind(row);
  const groupKind = zwiftGroupKind(row);

  let minutes: number | null = event.durationMinutes;
  let effort: OwnRideEffort | null = null;
  if (raceKind) {
    effort = "zwaar";
    minutes ??= estimateZwiftRaceMinutes(row, raceKind);
  } else if (groupKind === "workout") {
    effort = "tempo";
    minutes ??= GROUP_WORKOUT_MINUTES;
  } else {
    if (groupKind === "ride") effort = "duur";
    minutes ??= estimateZwiftGroupRideMinutes(row);
  }

  return {
    zwiftEventId: event.eventId,
    title: event.title,
    externalUrl: event.externalUrl,
    date: when?.date ?? null,
    time: when?.time ?? null,
    durationMinutes: formMinutes(minutes),
    effort,
  };
}
