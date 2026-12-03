// Ritten uit intervals.icu als ritbron voor leden zonder Strava-koppeling.
//
// Een rit landt in strava_activities, net als een GPX- of CSV-import: met een
// negatief id en raw.import_source, zodat alle bestaande lezers (badges, stats,
// naleving, cols, ZWBlokken) hem zonder wijziging meetellen. Waarom niet een
// eigen tabel: zie PLAN.md, ronde "Ritten via intervals.icu" (2026-09-30).
//
// Alles hier is puur: geen database, geen fetch.
//
// De veldnamen van intervals.icu zijn nog niet tegen een echte rit gecontroleerd
// (scripts/intervals-probe.mjs). Waar de naam onzeker is, proberen we de bekende
// varianten.

import { kilojoulesFromActivity } from "@/lib/intervals/activities";
import type { IntervalsActivity } from "@/lib/intervals/client";
import { weekStartDate } from "@/lib/strava/client";
import { syntheticAthleteId } from "@/lib/strava/import";
import { intervalsRideId } from "@/lib/intervals/ride-id";
import { isSameRide, type RideFingerprint } from "@/lib/rides/same-ride";
import { CYCLING_SPORTS, isCyclingSportType } from "@/lib/strava/sports";
import type { LatLng } from "@/lib/track-polyline";
import type { TimedPoint } from "@/lib/segments/gps-efforts";

export {
  INTERVALS_RIDE_ID_CEILING,
  intervalsRideId,
  isIntervalsRideId,
} from "@/lib/intervals/ride-id";
export { encodeTrackPolyline, TRACK_MAX_POINTS, type LatLng } from "@/lib/track-polyline";

export const INTERVALS_IMPORT_SOURCE = "intervals";


/** Wat intervals.icu over een activiteit teruggeeft; ruimer dan IntervalsActivity. */
export type IntervalsRideInput = IntervalsActivity & {
  source?: string | null;
  _note?: string | null;
  start_date?: string | null;
  timezone?: string | null;
  trainer?: boolean | null;
  commute?: boolean | null;
  device_name?: string | null;
  external_id?: string | null;
  device_watts?: boolean | null;
  max_watts?: number | null;
  icu_average_watts?: number | null;
  icu_weighted_avg_watts?: number | null;
  icu_elevation_gain?: number | null;
};

export type RideSource = "strava" | "intervals" | "none";

/**
 * Een lid met een Strava-koppeling krijgt geen intervals-ritten, tenzij hij daar
 * zelf voor koos (`ridesViaIntervals`, migratie 0299). Ook een ingetrokken
 * koppeling telt, zolang de rij er nog staat: dan zijn de Strava-ritten nog niet
 * opgeruimd, en zou de intervals-sync ze als dubbel zien en zijn eigen versie
 * overslaan. De sweeper wist rij en ritten samen.
 */
export function rideSourceFor(opts: {
  hasStravaConnection: boolean;
  hasIntervals: boolean;
  ridesViaIntervals?: boolean;
}): RideSource {
  if (opts.hasIntervals && opts.ridesViaIntervals) return "intervals";
  if (opts.hasStravaConnection) return "strava";
  return opts.hasIntervals ? "intervals" : "none";
}

function positive(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function firstPositive(...values: unknown[]): number | null {
  for (const value of values) {
    const n = positive(value);
    if (n != null) return n;
  }
  return null;
}

/** Een rit die intervals.icu via Strava kreeg, geeft via de API alleen een stub. */
export function isStravaStub(activity: IntervalsRideInput): boolean {
  return (
    String(activity.source ?? "").toUpperCase() === "STRAVA" ||
    Boolean(activity._note)
  );
}

export function isUsableIntervalsRide(activity: IntervalsRideInput): boolean {
  if (!activity?.id || isStravaStub(activity)) return false;
  if (!isCyclingSportType(activity.type)) return false;
  if (!activity.start_date_local && !activity.start_date) return false;
  return positive(activity.distance) != null || positive(activity.moving_time) != null;
}

/** Zo ver kijkt stravaStubsOnly terug; gelijk aan de trainerslijst (unreadable-rides.ts). */
export const STRAVA_STUB_LOOKBACK_DAYS = 14;
/** Vanaf zoveel dagen met alleen stubs is het een patroon, geen toeval. */
export const STRAVA_STUB_MIN_DAYS = 2;

/**
 * In de fout-kolom van de ritten-sync (last_ride_sync_error): de sync zelf
 * slaagt, maar intervals.icu geeft alleen Strava-stubs. /beheer/koppelingen
 * toont het als probleem.
 */
export const STRAVA_STUB_SYNC_ERROR = "Ritten komen alleen via Strava binnen.";

/**
 * Komen er recent wel ritten bij intervals.icu binnen, maar alleen als
 * Strava-stub? Dan mist ZWB ze allemaal, terwijl de sync zonder fout klaar is.
 */
export function stravaStubsOnly(
  activities: readonly IntervalsRideInput[],
  now: Date = new Date(),
): boolean {
  const from = now.getTime() - STRAVA_STUB_LOOKBACK_DAYS * 86400_000;
  const recent = (activity: IntervalsRideInput) => {
    const at = Date.parse(activity.start_date ?? activity.start_date_local ?? "");
    return Number.isFinite(at) && at >= from;
  };
  if (activities.some((activity) => recent(activity) && isUsableIntervalsRide(activity))) {
    return false;
  }
  const stubDays = new Set(
    activities
      .filter((activity) => recent(activity) && isStravaStub(activity))
      .filter((activity) => !activity.type || isCyclingSportType(activity.type))
      .map((activity) => String(activity.start_date_local ?? activity.start_date ?? "").slice(0, 10)),
  );
  return stubDays.size >= STRAVA_STUB_MIN_DAYS;
}

/** Strava-naam voor het type; onbekende fietstypes tellen als Ride. */
function sportTypeFor(activity: IntervalsRideInput): string {
  const type = String(activity.type ?? "");
  if (CYCLING_SPORTS.includes(type)) return type;
  return /virtual/i.test(type) ? "VirtualRide" : "Ride";
}

/** "2026-09-28T08:03:12" → "2026-09-28T08:03:12", zonder offset of milliseconden. */
function naiveLocal(value: string): string | null {
  const match = value.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})/);
  return match ? match[1] : null;
}

/** Hoeveel minuten `timeZone` op dat moment voor UTC ligt. */
function zoneOffsetMinutes(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - utcMs) / 60000);
}

/**
 * Starttijd in UTC. intervals.icu geeft `start_date` (UTC) naast
 * `start_date_local`; ontbreekt de eerste, dan rekenen we terug via de tijdzone
 * van de rit, en anders via die van de club.
 */
export function startInstant(activity: IntervalsRideInput): Date | null {
  if (activity.start_date) {
    const date = new Date(activity.start_date);
    if (Number.isFinite(date.getTime())) return date;
  }
  const local = naiveLocal(String(activity.start_date_local ?? ""));
  if (!local) return null;
  const asUtc = Date.parse(`${local}Z`);
  let zone = activity.timezone?.trim() || "Europe/Amsterdam";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    zone = "Europe/Amsterdam";
  }
  const guess = asUtc - zoneOffsetMinutes(asUtc, zone) * 60000;
  return new Date(asUtc - zoneOffsetMinutes(guess, zone) * 60000);
}

/**
 * Lokale starttijd zoals Strava hem opslaat: de wandkloktijd met een `Z`
 * erachter. De badge-evaluators lezen het uur met getUTCHours
 * (achievements/milestone-evaluators.ts); zonder `Z` zou JavaScript de tijd als
 * lokale tijd van de server lezen.
 */
export function startLocalStravaStyle(activity: IntervalsRideInput, start: Date): string {
  const local = naiveLocal(String(activity.start_date_local ?? ""));
  if (local) return `${local}Z`;
  const zone = activity.timezone?.trim() || "Europe/Amsterdam";
  try {
    const shifted = new Date(start.getTime() + zoneOffsetMinutes(start.getTime(), zone) * 60000);
    return `${shifted.toISOString().slice(0, 19)}Z`;
  } catch {
    return `${start.toISOString().slice(0, 19)}Z`;
  }
}

/**
 * Vanaf wanneer een sync de bestaande ritten moet kennen om te ontdubbelen.
 *
 * intervals.icu filtert op de lokale kalenderdag (`oldest=YYYY-MM-DD`), dus de
 * lijst begint tot ruim een dag vóór `removeFrom`, het venster van de
 * verwijderregel. Zag de ontdubbeling alleen dat smalle venster, dan kwam elke
 * rit uit die rand als tweede rij naast zijn Strava- of importversie, en bleef
 * staan (PLAN.md, 2026-10-18).
 */
export function rideCompareFrom(removeFrom: Date, activities: IntervalsRideInput[]): Date {
  let earliest = removeFrom.getTime();
  for (const activity of activities) {
    const start = startInstant(activity)?.getTime();
    if (start != null && Number.isFinite(start) && start < earliest) earliest = start;
  }
  // Een dag marge: dezelfde rit kan via een andere bron iets eerder starten.
  return new Date(earliest - 86400_000);
}

function validPoint(lat: unknown, lng: unknown): LatLng | null {
  const a = Number(lat);
  const b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  if (a === 0 && b === 0) return null;
  return [a, b];
}

function streamsByType(body: unknown): Map<string, Record<string, unknown>> {
  const list: Array<Record<string, unknown>> = Array.isArray(body)
    ? (body as Array<Record<string, unknown>>)
    : body && typeof body === "object"
      ? Object.entries(body as Record<string, unknown>).map(([type, data]) => ({ type, data }))
      : [];
  return new Map(list.map((stream) => [String(stream.type), stream]));
}

/**
 * Breedte en lengte per sample, nog ongefilterd, zodat de index gelijk blijft aan
 * die van de andere streams (tijd). Drie vormen komen voor of zijn denkbaar:
 * één `latlng`-stream met `data` (breedte) en `data2` (lengte); één stream met
 * paren; of losse `lat`- en `lng`-streams.
 */
function rawLatLngs(byType: Map<string, Record<string, unknown>>): Array<[unknown, unknown]> {
  const latlng = byType.get("latlng");
  if (latlng && Array.isArray(latlng.data)) {
    const data = latlng.data as unknown[];
    if (Array.isArray(latlng.data2)) {
      const data2 = latlng.data2 as unknown[];
      return data.map((lat, i) => [lat, data2[i]]);
    }
    return data.map((pair) => (Array.isArray(pair) ? [pair[0], pair[1]] : [null, null]));
  }

  const lat = byType.get("lat");
  const lng = byType.get("lng") ?? byType.get("lon");
  if (lat && lng && Array.isArray(lat.data) && Array.isArray(lng.data)) {
    const lngs = lng.data as unknown[];
    return (lat.data as unknown[]).map((value, i) => [value, lngs[i]]);
  }
  return [];
}

/** Het spoor uit de streams-respons. */
export function latLngFromStreams(body: unknown): LatLng[] {
  return rawLatLngs(streamsByType(body)).flatMap(([lat, lng]) => {
    const point = validPoint(lat, lng);
    return point ? [point] : [];
  });
}

/**
 * Het spoor met tijden, voor de eigen segment- en coltijden. De `time`-stream
 * telt seconden vanaf de start. Leeg als die stream ontbreekt.
 */
export function timedTrackFromStreams(body: unknown, startMs: number): TimedPoint[] {
  const byType = streamsByType(body);
  const time = byType.get("time");
  if (!time || !Array.isArray(time.data) || !Number.isFinite(startMs)) return [];
  const seconds = time.data as unknown[];
  return rawLatLngs(byType).flatMap(([lat, lng], i) => {
    const point = validPoint(lat, lng);
    const offset = Number(seconds[i]);
    if (!point || seconds[i] == null || !Number.isFinite(offset)) return [];
    return [{ lat: point[0], lon: point[1], t: startMs + offset * 1000 }];
  });
}

export type IntervalsRideRow = {
  id: number;
  profile_id: string;
  strava_athlete_id: number;
  name: string;
  sport_type: string;
  start_date: string;
  achievement_week: string;
  distance_m: number;
  total_elevation_gain_m: number;
  kudos_count: number;
  moving_time_seconds: number;
  elapsed_time_seconds: number;
  trainer: boolean;
  commute: boolean;
  raw: Record<string, unknown>;
  synced_at: string;
  efforts_fetched_at: string;
};

/**
 * Een intervals-activiteit als rij in strava_activities.
 *
 * `raw` is een allow-list met Strava-veldnamen. Iedereen die ingelogd is kan
 * `raw` lezen (RLS in 0010), dus FTP, gewicht en belasting (icu_*) komen hier
 * bewust niet in; die staan in intervals_activities, dat alleen het lid en zijn
 * trainer zien.
 *
 * `efforts_fetched_at` staat meteen gezet: anders pakt de segment-inhaalslag de
 * rij op, vraagt hem bij Strava op en verwijdert hem na de 404.
 */
export function intervalsActivityToRideRow(
  profileId: string,
  activity: IntervalsRideInput,
  opts: { summaryPolyline?: string | null; now?: Date } = {},
): IntervalsRideRow | null {
  if (!isUsableIntervalsRide(activity)) return null;
  const id = intervalsRideId(activity.id);
  const start = startInstant(activity);
  if (id == null || !start) return null;

  const now = (opts.now ?? new Date()).toISOString();
  const sportType = sportTypeFor(activity);
  const movingTime = Math.round(positive(activity.moving_time) ?? positive(activity.elapsed_time) ?? 0);
  const elapsedTime = Math.round(positive(activity.elapsed_time) ?? movingTime);
  const distance = Math.round(positive(activity.distance) ?? 0);
  const elevation = Math.round(
    firstPositive(activity.total_elevation_gain, activity.icu_elevation_gain) ?? 0,
  );
  const averageWatts = firstPositive(activity.average_watts, activity.icu_average_watts);
  const weightedWatts = firstPositive(
    activity.icu_weighted_avg_watts,
    activity.weighted_average_watts,
  );
  // Zonder vermogensmeter heeft een rit bij intervals.icu geen gemiddeld
  // vermogen. Pas als het veld expliciet false is, geloven we dat.
  const deviceWatts = activity.device_watts ?? averageWatts != null;
  const name = activity.name?.trim() || (sportType === "VirtualRide" ? "Virtuele rit" : "Rit");
  const trainer = Boolean(activity.trainer) || sportType === "VirtualRide";
  const startIso = start.toISOString();

  const raw: Record<string, unknown> = {
    import_source: INTERVALS_IMPORT_SOURCE,
    intervals_id: String(activity.id),
    source: activity.source ?? null,
    device_name: activity.device_name ?? null,
    external_id: activity.external_id ?? null,
    name,
    type: sportType,
    sport_type: sportType,
    start_date: startIso,
    start_date_local: startLocalStravaStyle(activity, start),
    timezone: activity.timezone ?? null,
    moving_time: movingTime,
    elapsed_time: elapsedTime,
    distance,
    total_elevation_gain: elevation,
    trainer,
    average_watts: averageWatts,
    weighted_average_watts: weightedWatts,
    device_watts: deviceWatts,
    max_watts: positive(activity.max_watts),
    kilojoules: kilojoulesFromActivity(activity),
    average_heartrate: positive(activity.average_heartrate),
    max_heartrate: positive(activity.max_heartrate),
    // De HRSS van intervals zelf; rideMetricsFromStrava neemt die over als TSS
    // voor een rit zonder vermogensmeter.
    hr_load: positive(activity.hr_load),
    average_cadence: positive(activity.average_cadence),
    map: { summary_polyline: opts.summaryPolyline ?? null },
  };

  return {
    id,
    profile_id: profileId,
    strava_athlete_id: syntheticAthleteId(profileId),
    name,
    sport_type: sportType,
    start_date: startIso,
    achievement_week: weekStartDate(start).toISOString().slice(0, 10),
    distance_m: distance,
    total_elevation_gain_m: elevation,
    kudos_count: 0,
    moving_time_seconds: movingTime,
    elapsed_time_seconds: elapsedTime,
    trainer,
    commute: Boolean(activity.commute),
    raw,
    synced_at: now,
    efforts_fetched_at: now,
  };
}

function rideSignature(row: {
  name?: unknown;
  sport_type?: unknown;
  start_date?: unknown;
  distance_m?: unknown;
  total_elevation_gain_m?: unknown;
  moving_time_seconds?: unknown;
  trainer?: unknown;
  commute?: unknown;
  raw?: unknown;
}): string {
  const raw = (row.raw && typeof row.raw === "object" ? row.raw : {}) as Record<string, unknown>;
  const map = (raw.map && typeof raw.map === "object" ? raw.map : {}) as Record<string, unknown>;
  const num = (value: unknown) => Math.round(Number(value) || 0);
  return JSON.stringify([
    String(row.name ?? ""),
    String(row.sport_type ?? ""),
    Date.parse(String(row.start_date ?? "")) || 0,
    num(row.distance_m),
    num(row.total_elevation_gain_m),
    num(row.moving_time_seconds),
    Boolean(row.trainer),
    Boolean(row.commute),
    raw.average_watts ?? null,
    raw.weighted_average_watts ?? null,
    raw.device_watts ?? null,
    raw.average_heartrate ?? null,
    map.summary_polyline ?? null,
    raw.track_checked_at ? true : false,
  ]);
}

/**
 * Of een opgehaalde rit anders is dan wat er al staat. De cron kijkt elk uur 30
 * dagen terug; zonder deze toets zou elke run alle ritten opnieuw schrijven en
 * het hele nawerk (col-detector, badges) voor elk lid draaien.
 */
export function rideRowChanged(
  row: IntervalsRideRow,
  existing: Parameters<typeof rideSignature>[0] | undefined,
): boolean {
  return !existing || rideSignature(row) !== rideSignature(existing);
}

export { isSameRide, type RideFingerprint } from "@/lib/rides/same-ride";

/** Vermogen telt zwaarder dan een spoor: een Zwift-rit wint van het trainerbestand. */
function richness(ride: RideFingerprint): number {
  const raw = (ride.raw && typeof ride.raw === "object" ? ride.raw : {}) as Record<string, unknown>;
  const map = (raw.map && typeof raw.map === "object" ? raw.map : {}) as Record<string, unknown>;
  const hasPower = raw.device_watts === true && positive(raw.average_watts) != null;
  const hasTrack = typeof map.summary_polyline === "string" && map.summary_polyline.length > 0;
  return (hasPower ? 2 : 0) + (hasTrack ? 1 : 0);
}

/** Ritten die het lid zelf uploadde (activities.csv, GPX, FIT). */
const FILE_IMPORT_SOURCES = new Set(["strava_csv", "strava_gpx", "strava_fit"]);

/**
 * Welke eigen upload zonder vermogen een binnenkomende rit met vermogen vervangt,
 * per id van die binnenkomende rit.
 *
 * Een lid zonder Strava-koppeling haalt zijn historie uit activities.csv, maar
 * daar staat geen vermogen in. Komt dezelfde rit later met vermogen via
 * intervals.icu (Zwift rechtstreeks gekoppeld), dan wint die; anders bleef de
 * CSV-rit staan en ontbraken vermogen, NP, IF en TSS (Jeroen Janssen,
 * oktober 2026). Een upload die al vermogen heeft, blijft staan.
 */
export function importRidesToReplace<T extends RideFingerprint>(
  incoming: RideFingerprint[],
  existing: T[],
): Map<string, T> {
  const replace = new Map<string, T>();
  const taken = new Set<string>();
  for (const ride of incoming) {
    if (richness(ride) < 2) continue;
    const old = existing.find((row) => {
      const raw = (row.raw && typeof row.raw === "object" ? row.raw : {}) as Record<string, unknown>;
      return (
        String(row.id) !== String(ride.id) &&
        !taken.has(String(row.id)) &&
        FILE_IMPORT_SOURCES.has(String(raw.import_source ?? "")) &&
        richness(row) < 2 &&
        isSameRide(row, ride)
      );
    });
    if (!old) continue;
    taken.add(String(old.id));
    replace.set(String(ride.id), old);
  }
  return replace;
}

/**
 * Wat een vervangen upload meegeeft aan de rit die hem vervangt: het spoor (als
 * de nieuwe er geen heeft) en de eigen segment- en coltijden. Met spoor hoeft
 * het spoor niet meer bij intervals.icu opgevraagd.
 */
export function carryOverFromImport(
  row: IntervalsRideRow,
  old: { raw?: unknown },
  now: Date,
): void {
  const raw = (old.raw && typeof old.raw === "object" ? old.raw : {}) as Record<string, unknown>;
  const oldMap = (raw.map && typeof raw.map === "object" ? raw.map : {}) as Record<string, unknown>;
  const newMap = (row.raw.map && typeof row.raw.map === "object" ? row.raw.map : {}) as Record<string, unknown>;
  const oldTrack = typeof oldMap.summary_polyline === "string" ? oldMap.summary_polyline : "";
  if (oldTrack && !newMap.summary_polyline) {
    row.raw.map = { summary_polyline: oldTrack };
    row.raw.track_checked_at ??= now.toISOString();
  }
  for (const key of ["gps_segment_times", "gps_col_times"]) {
    if (raw[key] !== undefined && row.raw[key] === undefined) row.raw[key] = raw[key];
  }
}

/**
 * Welke binnenkomende ritten opgeslagen mogen worden.
 *
 * - Een rit met hetzelfde id als een bestaande rij blijft: dat is een update.
 * - Een rit die al onder een ander id bestaat (een CSV- of GPX-import, of
 *   dezelfde trainerrit van een tweede toestel) wordt overgeslagen, tenzij
 *   importRidesToReplace hem eerst uit `existing` haalde.
 * - Twee binnenkomende ritten die dezelfde zijn: de rijkste blijft.
 */
export function dedupeRides<T extends RideFingerprint>(
  incoming: T[],
  existing: RideFingerprint[],
): { keep: T[]; skipped: T[] } {
  const keep: T[] = [];
  const skipped: T[] = [];
  const sorted = [...incoming].sort(
    (a, b) => richness(b) - richness(a) || Number(b.id) - Number(a.id),
  );

  for (const ride of sorted) {
    const clash =
      existing.some((row) => Number(row.id) !== Number(ride.id) && isSameRide(row, ride)) ||
      keep.some((row) => isSameRide(row, ride));
    if (clash) skipped.push(ride);
    else keep.push(ride);
  }
  return { keep, skipped };
}

/**
 * Naamsvermelding die de API-voorwaarden van intervals.icu eisen bij data van
 * een Garmin-toestel: het toestel, zoals intervals.icu het noemt. Null voor
 * alles wat niet via intervals.icu van een Garmin kwam.
 */
export function garminAttribution(ride: {
  import_source?: string | null;
  device_name?: string | null;
}): string | null {
  if (ride.import_source !== INTERVALS_IMPORT_SOURCE) return null;
  const device = ride.device_name?.trim() ?? "";
  if (!/garmin/i.test(device)) return null;
  return device;
}
