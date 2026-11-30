// Het parcours van komende, al gepubliceerde clubevents gelijk houden met Zwift.
//
// Zwift maakt de terugkerende ZWB Monday Ride een week vooruit aan als kopie
// van de vorige week; de organisator kiest het parcours pas daarna. De
// uurlijkse sync publiceert de rit meteen, dus zonder bijwerken bleef het
// parcours van de week ervoor op de kalender staan (2026-11-30: London Calling
// op ZWB, Bon Voyage op Zwift). Draait elk uur in publishClubEvents.
//
// IJkpunt is `external_event_candidates.zwift_parcours`, het parcours dat ZWB
// het laatst van Zwift overnam. Is Zwift sindsdien niet veranderd, dan blijft
// het event zoals het is, ook na een aanpassing met de hand in ZWB.

import type { AdminClient } from "@/lib/events/scan-runner";
import { fetchZwiftPublicEvent } from "@/lib/events/zwift-route";
import { zwiftEventFields, type ZwiftEventFields } from "@/lib/events/zwift-event-fields";
import { registerZwiftRoute } from "@/lib/events/zrl-route-sync";

export type ZwiftParcours = {
  zwift_route_id: number | null;
  laps: number | null;
  distance_km: number | null;
  elevation_m: number | null;
  location: string | null;
};

const PARCOURS_KEYS = ["zwift_route_id", "laps", "distance_km", "elevation_m", "location"] as const;

function toNumber(value: unknown, decimals: number): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const factor = 10 ** decimals;
  return Math.round(number * factor) / factor;
}

/** Uit een eventrij of de opgeslagen jsonb, met getallen als getal. Puur. */
export function normalizeParcours(raw: unknown): ZwiftParcours | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  return {
    zwift_route_id: toNumber(row.zwift_route_id, 0),
    laps: toNumber(row.laps, 0),
    distance_km: toNumber(row.distance_km, 2),
    elevation_m: toNumber(row.elevation_m, 0),
    location: typeof row.location === "string" && row.location ? row.location : null,
  };
}

/** Het parcours uit de velden die een Zwift-event op de kalender krijgt. Puur. */
export function parcoursFromFields(
  fields: Pick<ZwiftEventFields, (typeof PARCOURS_KEYS)[number]>,
): ZwiftParcours {
  return normalizeParcours(fields) as ZwiftParcours;
}

function sameOn(a: ZwiftParcours, b: ZwiftParcours, keys: readonly (keyof ZwiftParcours)[]) {
  return keys.every((key) => a[key] === b[key]);
}

export type ParcoursChange = {
  /** Wat er aan het event verandert, of null als het blijft zoals het is. */
  update: Partial<ZwiftParcours> | null;
  /** Of het parcours van Zwift als nieuw ijkpunt bewaard wordt. */
  store: boolean;
};

/**
 * Wat er met een gepubliceerd event moet gebeuren nu Zwift dit parcours geeft.
 * Puur. Zonder bekende route op Zwift blijft alles staan. Een geüploade GPX
 * houdt zijn afstand en hoogtemeters, net als in het eventformulier.
 */
export function parcoursChange(
  event: ZwiftParcours & { gpx_path: string | null },
  synced: ZwiftParcours | null,
  zwift: ZwiftParcours,
): ParcoursChange {
  if (zwift.zwift_route_id === null) return { update: null, store: false };
  if (synced && sameOn(synced, zwift, PARCOURS_KEYS)) return { update: null, store: false };

  const keys = event.gpx_path
    ? (["zwift_route_id", "laps", "location"] as const)
    : PARCOURS_KEYS;
  if (sameOn(normalizeParcours(event) as ZwiftParcours, zwift, keys)) {
    return { update: null, store: true };
  }
  const update: Partial<ZwiftParcours> = {};
  for (const key of keys) (update as Record<string, unknown>)[key] = zwift[key];
  return { update, store: true };
}

export type ClubParcoursRow = {
  external_id: string;
  published_event_id: string;
  zwift_parcours: unknown;
};

export type ClubParcoursResult = {
  checked: number;
  /** "<titel> → <route>" per bijgewerkt event. */
  updated: string[];
  notes: string[];
};

/** Haalt elk komend gepubliceerd clubevent opnieuw bij Zwift op. */
export async function refreshClubParcours(
  admin: AdminClient,
  rows: ClubParcoursRow[],
  now = new Date(),
): Promise<ClubParcoursResult> {
  const result: ClubParcoursResult = { checked: 0, updated: [], notes: [] };
  if (rows.length === 0) return result;

  const { data: events, error } = await admin
    .from("events")
    .select("id, title, start_at, zwift_route_id, laps, distance_km, elevation_m, location, gpx_path")
    .in("id", rows.map((row) => row.published_event_id));
  if (error) {
    result.notes.push(error.message);
    return result;
  }
  type EventRow = {
    id: string;
    title: string;
    start_at: string;
    gpx_path: string | null;
  } & Record<string, unknown>;
  const eventById = new Map(((events ?? []) as EventRow[]).map((event) => [event.id, event]));

  for (const row of rows) {
    const event = eventById.get(row.published_event_id);
    if (!event || Date.parse(event.start_at) < now.getTime()) continue;
    if (!/^\d+$/.test(row.external_id)) continue;

    const fetched = await fetchZwiftPublicEvent(Number(row.external_id));
    if (!fetched.ok) {
      result.notes.push(`${event.title}: ${fetched.error}`);
      continue;
    }
    result.checked += 1;
    const zwift = parcoursFromFields(zwiftEventFields(fetched.event));
    const change = parcoursChange(
      { ...(normalizeParcours(event) as ZwiftParcours), gpx_path: event.gpx_path },
      normalizeParcours(row.zwift_parcours),
      zwift,
    );

    if (change.update) {
      if (fetched.event.route) await registerZwiftRoute(admin, fetched.event.route);
      const { error: updateError } = await admin
        .from("events")
        .update(change.update)
        .eq("id", event.id);
      if (updateError) {
        result.notes.push(`${event.title}: ${updateError.message}`);
        continue;
      }
      result.updated.push(`${event.title} → ${fetched.event.route?.name ?? zwift.zwift_route_id}`);
    }
    if (change.store) {
      await admin
        .from("external_event_candidates")
        .update({ zwift_parcours: zwift })
        .eq("source", "zwift")
        .eq("external_id", row.external_id);
    }
  }
  return result;
}
