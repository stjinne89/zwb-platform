// Clubevents in het trainingsschema.
//
// De planner kreeg tot nu toe elk aankomend event mee en zette het als sessie in
// het schema, ook bij een lid dat zich niet had opgegeven. Alleen een 'ja' in
// event_rsvps is een toezegging; de rest is hooguit een suggestie waar het lid
// zelf over gaat. Eén uitzondering sinds 2026-10-31: beschikbaar voor een
// ZRL-raceweek reserveert de race al vóór de opstelling (zrl-reservation.ts).

import type { createAdminClient } from "@/lib/supabase/admin";
import { deleteIntervalsWorkoutEvent } from "@/lib/intervals/client";
import { hasOwnRoute, withParentRoute } from "@/lib/events/route-source";
import { eventRouteSize } from "@/lib/events/route-size";
import { isFrrTourEvent, withoutParentEvents } from "@/lib/events/sub-events";
import { scheduleEventsFilter, teamIdsForRaces, TEAM_RACE_TYPES } from "@/lib/events/team-races";
import { routeFromZwiftId } from "@/lib/events/zwift-route";
import { activeBasePlan } from "@/lib/training/active-plan";
import { clearHardSessionsForEvent, pushWorkoutToIntervals } from "@/lib/training/publish";
import { raceWarmupExternalId, removeRaceWarmup, warmupStart } from "@/lib/training/race-warmup";
import { zwiftRaceModelMinutes, type ZwiftRaceKind } from "@/lib/training/race-model";
import {
  intensityFromPct,
  normalizeWorkoutBlocks,
  trainingFormForPct,
  type WorkoutBlock,
  type WorkoutIntensity,
} from "@/lib/training/workouts";
import { amsterdamDayKey } from "@/lib/training/zwbeterworden";
import { getClub } from "@/lib/club";

// Het racetijdmodel staat in race-model.ts; hier doorgegeven voor bestaande imports.
export { zwiftRaceModelMinutes, type ZwiftRaceKind };

type Admin = ReturnType<typeof createAdminClient>;

export type ClubEventRow = {
  id: string;
  title: string;
  type: string;
  start_at: string;
  end_at: string | null;
  distance_km: number | string | null;
  elevation_m: number | null;
  /** Route en format van een Zwift-race; zie zwiftRaceKind en zwiftRaceTotals. */
  gpx_path?: string | null;
  zwift_route_id?: number | string | null;
  laps?: number | string | null;
  /** Koersduur bij rijden tot de tijd op is (migr. 0296); zie eventRouteSize. */
  duration_minutes?: number | string | null;
  zwift_event_type?: string | null;
  zwift_tags?: string[] | null;
  /** Samengevatte workout van een Zwift-groepstraining (migr. 0376); zie zwiftWorkoutOf. */
  zwift_workout?: unknown;
  parent_event_id?: string | null;
};

const EVENT_COLUMNS =
  "id, title, type, start_at, end_at, distance_km, elevation_m, gpx_path, zwift_route_id, laps, duration_minutes, zwift_event_type, zwift_tags, zwift_workout, parent_event_id";

/**
 * Wat een event in het schema wordt als het lid meedoet. De duur komt bij
 * voorkeur uit de ingestelde koersduur, dan uit de eindtijd, dan uit afstand +
 * hoogtemeters, en pas daarna uit een typegemiddelde — een clubrit van 80 km is
 * nu eenmaal iets anders dan een ZRL van drie kwartier.
 *
 * Bij een rondekoers op een GPX van één ronde telt de afstand keer het aantal
 * rondes (eventRouteSize). Tot 2026-11-02 kon een GPX-event geen rondes of
 * koersduur krijgen, en stond de Prins van de Peel (150 minuten gravel op een
 * ronde van 8 km) als kwartiertje in het schema.
 *
 * `gran_fondo` en `zwift` ontbraken hier tot 2026-08-18 en vielen daardoor terug
 * op `outdoor`. Bij een gran fondo neemt de afstand de duur meestal over, maar
 * de intensiteit bleef zo hangen op die van een gewone buitenrit.
 *
 * ZRL stond tot 2026-09-30 op 60 minuten. Een ZRL-teamrace wordt zonder route
 * aangemaakt, dus zolang de Zwift-link er niet in staat is dit de duur; en 60
 * minuten op race-intensiteit is precies 100 TSS, voor elke race. De mediaan van
 * 468 gereden ZRL-races van ZWB'ers is 53 minuten, van de TTT's 43.
 *
 * `gravel_race` viel tot 2026-11-02 terug op `outdoor`: een duurrit. Zie
 * OUTDOOR_RACE_IF voor de intensiteit.
 *
 * `toertocht` viel tot 2026-11-13 terug op `outdoor` (120 minuten). Twee gereden
 * toertochten van ZWB'ers duurden 206 minuten tegen 105 gepland
 * (docs/eventvoeding-plan.md §2); zonder afstand is 180 minuten een keuze van ZWB
 * daartussen. Op duurtempo: een toertocht is geen wedstrijd.
 */
const EVENT_DEFAULTS: Record<string, { minutes: number; intensity: WorkoutIntensity }> = {
  zrl: { minutes: 50, intensity: "race" },
  ladder: { minutes: 60, intensity: "race" },
  flamme_rouge: { minutes: 60, intensity: "race" },
  src: { minutes: 85, intensity: "race" },
  zwift: { minutes: 60, intensity: "race" },
  gran_fondo: { minutes: 300, intensity: "endurance" },
  gravel_race: { minutes: 150, intensity: "race" },
  outdoor: { minutes: 120, intensity: "endurance" },
  toertocht: { minutes: 180, intensity: "endurance" },
  social: { minutes: 90, intensity: "endurance" },
  training: { minutes: 75, intensity: "tempo" },
};

/**
 * Duurmodel voor een buitenrit: `afstand / VLAK_KMH + hoogtemeters * MIN_PER_HM`.
 *
 * Het oude model rekende alleen 28 km/h over de afstand en negeerde de
 * hoogtemeters volledig. Op de Marmotte (176 km, 5067 hm) schatte dat 377
 * minuten waar het echte antwoord ruim negen uur is — 32% te laag. Andersom was
 * het op een vlakke rit als Sallands Mooiste juist 17% te hoog.
 *
 * De twee constanten zijn geen losse aannames maar een kleinste-kwadraten-fit
 * op het natuurkundige model uit `@/lib/ride-estimate`, gedraaid over de acht
 * ZWB-events die een GPX hebben (14 tot 235 km, 2 tot 5067 hm). Daarom staat er
 * 34 km/h en niet een "realistischer" ogende 28: het is een fitparameter die
 * samen met de klimterm de totale tijd verdeelt, niet een snelheid die iemand
 * ergens rijdt. Los eraan draaien maakt het model slechter.
 *
 * Afwijking t.o.v. het natuurkundige model op die acht routes: binnen 7%,
 * behalve op een pure klimroute (14 km, 1064 hm) waar de vlakke term
 * betekenisloos wordt en het model 21% te laag uitkomt. Dat is geen clubevent
 * maar een col; wie dat exact wil weten, kijkt op de eventpagina zelf, waar de
 * schatting wél over de GPX en met je eigen w/kg loopt.
 */
const VLAK_KMH = 34;
const MIN_PER_HM = 0.045;

/**
 * Gravel is trager dan dit model, dat op wegroutes is gefit. Op de buitenritten
 * van ZWB'ers van minstens een uur (strava_activities, 2 november 2026) reden
 * gravelritten mediaan 1,19 keer de modeltijd (206 ritten, 11 renners), ritten
 * op de weg 1,07 keer (7289 ritten). Een gravelkoers krijgt de verhouding
 * daartussen erbij.
 */
const GRAVEL_TIME_FACTOR = 1.11;

/**
 * De IF van een wedstrijd buiten zakt met de duur, net als in Zwift
 * (ZWIFT_RACE_IF), maar die lijn loopt hier logaritmisch: IF = base −
 * perLnMinute · ln(minuten). Gefit op 42 als wedstrijd gemarkeerde buitenritten
 * met vermogensmeter (Strava workout_type 11, 2 november 2026), tegen de FTP van
 * dat moment: r² 0,64. Uitkomst 0,90 bij 45 minuten, 0,81 bij 150 en 0,76 bij
 * vijf uur; gereden mediaan tussen twee en vier uur was 0,77.
 *
 * Een kleine basis: 31 van de 42 ritten zijn van één renner, en er zat maar één
 * gemarkeerde gravelkoers bij. Wie het preciezer wil, fit opnieuw zodra er meer
 * gravelkoersen gereden zijn.
 */
const OUTDOOR_RACE_IF = { base: 1.196, perLnMinute: 0.0767, min: 0.7, max: 0.95 };

/** Bovengrens; een gran fondo van tien uur bestaat, een van twintig niet. */
const MAX_EVENT_MINUTES = 720;

/**
 * Geschatte rijtijd in minuten uit afstand en hoogtemeters, of null zonder
 * bruikbare afstand. Hoogtemeters mogen ontbreken; dan telt alleen de afstand.
 */
export function estimateEventMinutes(
  distanceKm: number | string | null | undefined,
  elevationM: number | null | undefined,
): number | null {
  const km = distanceKm == null ? null : Number(distanceKm);
  if (km == null || !Number.isFinite(km) || km <= 0) return null;
  const hm = elevationM == null ? 0 : Number(elevationM);
  const climbMinutes = Number.isFinite(hm) && hm > 0 ? hm * MIN_PER_HM : 0;
  return Math.round((km / VLAK_KMH) * 60 + climbMinutes);
}

/**
 * De IF van een Zwift-race zakt met de duur: mediaan 0,98 onder de 40 minuten,
 * 0,90 rond het uur en 0,86 boven de 70 minuten. Lineair gefit op 507 races met
 * vermogensmeter en de FTP van dat moment (profile_ftp_history). Het format
 * voegde daar niets aan toe: bij gelijke duur rijdt een TTT of tijdrit geen
 * hogere IF dan een puntenrace. Het format telt dus alleen via de snelheid.
 */
const ZWIFT_RACE_IF = { base: 1.05, perMinute: 0.0019, min: 0.8, max: 1 };

/** Halve breedte van het vermogensdoel rond die IF, in %FTP. */
const ZWIFT_RACE_TARGET_SPREAD = 5;

// De Sunday Race Club rijdt op MyWhoosh, maar het tempo is dat van een
// Zwift-race: op de acht SRC-races van september 2026 zat dit model 2 tot 5%
// van de mediane finishtijd bij de heren, en 8 tot 10% te kort bij de dames.
// Dat was het model van vóór 2 november 2026; met de nieuwe fit niet opnieuw
// nagelopen.
const ZWIFT_RACE_TYPES = new Set(["zrl", "ladder", "flamme_rouge", "src"]);
const ZWIFT_RACE_EVENT_TYPES = new Set(["RACE", "TIME_TRIAL", "TEAM_TIME_TRIAL"]);

/**
 * Is dit een Zwift-race, en zo ja een TTT of een gewone race? Een TTT is bij
 * Zwift een event van het type TEAM_TIME_TRIAL, en WTRL zet er de tag `ttt` op
 * (zie zrlFormatOf). Een los Zwift-event telt alleen als race als Zwift dat zegt;
 * een groepsrit of groepstraining krijgt een eigen doel (zwiftGroupKind), en
 * zonder bekend Zwift-type blijft het de standaard race-intensiteit.
 */
export function zwiftRaceKind(event: ClubEventRow): ZwiftRaceKind | null {
  const zwiftType = (event.zwift_event_type ?? "").trim().toUpperCase();
  // Zegt Zwift groepsrit of groepstraining, dan is het geen race, ook niet in
  // een racecategorie: een warming-up vóór de ZRL kan als `zrl` zijn opgeslagen.
  if (ZWIFT_GROUP_EVENT_TYPES[zwiftType]) return null;
  const isRace =
    ZWIFT_RACE_TYPES.has(event.type) ||
    (event.type === "zwift" && ZWIFT_RACE_EVENT_TYPES.has(zwiftType));
  if (!isRace) return null;
  const tags = (event.zwift_tags ?? []).map((tag) => tag.toLowerCase());
  return zwiftType === "TEAM_TIME_TRIAL" || tags.includes("ttt") ? "ttt" : "race";
}

/**
 * Een groepsrit of groepstraining in Zwift. Tot 2026-10-23 viel die op de
 * standaard van het type `zwift`: race, en zonder vermogensdoel dus 100% FTP,
 * met de duur uit het buitenritmodel. Een groepsrit van een uur telde zo als
 * 100 TSS; een rit van 122 km en 990 hm stond op 260 minuten en 433 TSS, waar
 * het lid 169 minuten op IF 0,67 reed (138 TSS).
 *
 * Gefit op 628 groepsritten van ZWB'ers van minstens een half uur met
 * vermogensmeter (strava_activities, 23 oktober 2026), tegen de FTP van dat
 * moment: mediaan IF 0,75 (helft tussen 0,68 en 0,83), en anders dan bij races
 * vrijwel los van de duur — tussen een half uur en vijf uur 0,71 tot 0,78. Het
 * tempo is een kleinste-kwadraten-fit op afstand en hoogtemeters: mediaan 7%
 * afwijking in duur, waar het buitenritmodel 28% gaf.
 *
 * Een groepstraining is een workout in de groep: mediaan IF 0,88, maar uit maar
 * 44 ritten van 8 renners. De afstand zegt daar niets over de duur; zonder
 * eindtijd geldt de standaard van het type (mediaan gereden: 60 minuten).
 *
 * Sinds 2026-11-27 gaat de workout van het event zelf voor, als die is gelezen
 * (`zwift_workout`, migratie 0376): de duur van het bestand en het
 * belastingsgelijke vermogen (zwiftWorkoutOf). Sinds 2026-12-01 ook de stappen,
 * als blokken van hele minuten met een burst voor een korte sprint (zie
 * lib/zwift/zwo.ts); een workout van vóór die dag zonder blokken blijft één blok.
 */
export type ZwiftGroupKind = "ride" | "workout";

const ZWIFT_GROUP_EVENT_TYPES: Record<string, ZwiftGroupKind> = {
  GROUP_RIDE: "ride",
  GROUP_WORKOUT: "workout",
};

const ZWIFT_GROUP_RIDE_PACE = { kmh: 41.6, minPerHm: 0.026 };

const ZWIFT_GROUP_BLOCK: Record<ZwiftGroupKind, { intensity: WorkoutIntensity; target: string }> = {
  ride: { intensity: "endurance", target: "70-80%" },
  workout: { intensity: "tempo", target: "80-90%" },
};

/** Is dit een Zwift-groepsrit of -groepstraining? Alleen als Zwift dat zegt. */
export function zwiftGroupKind(event: ClubEventRow): ZwiftGroupKind | null {
  if (zwiftRaceKind(event)) return null;
  const zwiftType = (event.zwift_event_type ?? "").trim().toUpperCase();
  return ZWIFT_GROUP_EVENT_TYPES[zwiftType] ?? null;
}

/** Zoveel %FTP ligt het doel van een groepstraining met workout onder en boven het gemiddelde. */
const ZWIFT_WORKOUT_TARGET_SPREAD = 5;

export type ZwiftWorkoutBlock = {
  minutes: number;
  low: number;
  high: number;
  kind: string;
  burstSeconds?: number;
};

/**
 * De gelezen workout van een groepstraining: duur in seconden, het
 * belastingsgelijke vermogen in %FTP en de blokken (leeg bij een workout van
 * vóór 2026-12-01), of null als er geen bruikbare is. Puur.
 */
export function zwiftWorkoutOf(
  event: ClubEventRow,
): { seconds: number; pct: number; blocks: ZwiftWorkoutBlock[] } | null {
  if (zwiftGroupKind(event) !== "workout") return null;
  const value = event.zwift_workout;
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const seconds = Number(record.seconds);
  const pct = Number(record.pct);
  if (!Number.isFinite(seconds) || seconds < 60 || !Number.isFinite(pct) || pct <= 0 || pct > 300) return null;
  return { seconds, pct: Math.round(pct), blocks: zwiftWorkoutBlocksOf(record.blocks) };
}

/** Alleen als elk blok bruikbaar is; anders geen blokken, en dus één blok. */
function zwiftWorkoutBlocksOf(value: unknown): ZwiftWorkoutBlock[] {
  if (!Array.isArray(value) || value.length === 0) return [];
  const blocks: ZwiftWorkoutBlock[] = [];
  for (const row of value) {
    const record = (row ?? {}) as Record<string, unknown>;
    const minutes = Number(record.minutes);
    const low = Number(record.low);
    const high = Number(record.high);
    if (!Number.isInteger(minutes) || minutes < 1 || !(low > 0) || !(high >= low) || high > 300) return [];
    const burst = Number(record.burstSeconds);
    blocks.push({
      minutes,
      low: Math.round(low),
      high: Math.round(high),
      kind: String(record.kind ?? "steady"),
      ...(Number.isFinite(burst) && burst > 0 ? { burstSeconds: Math.round(burst) } : {}),
    });
  }
  return blocks;
}

/** De naam van een blok uit de workout van een groepstraining. */
function zwiftWorkoutBlockLabel(block: ZwiftWorkoutBlock, pct: number): string {
  if (block.kind === "warmup") return "Inrijden";
  if (block.kind === "cooldown") return "Uitrijden";
  if (block.kind === "free") return "Vrij rijden";
  if (block.burstSeconds) return "Sprint";
  return trainingFormForPct(pct);
}

/** Geschatte duur van een groepsrit in minuten, of null zonder afstand of route. */
export function estimateZwiftGroupRideMinutes(event: ClubEventRow): number | null {
  const totals = zwiftRaceTotals(event);
  if (!totals) return null;
  const pace = ZWIFT_GROUP_RIDE_PACE;
  return Math.round((totals.distanceKm / pace.kmh) * 60 + totals.elevationM * pace.minPerHm);
}

function positive(value: number | string | null | undefined): number | null {
  const n = value == null || value === "" ? NaN : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Afstand en hoogtemeters van een Zwift-race. Eerst die van het event zelf: bij
 * het plakken van de Zwift-link worden die voor de eigen subgroep ingevuld,
 * inclusief lead-in en ronden. Anders uit de route en het aantal ronden, die een
 * teamrace ook van zijn raceweek kan erven (withParentRoute).
 */
export function zwiftRaceTotals(
  event: ClubEventRow,
): { distanceKm: number; elevationM: number } | null {
  const ownKm = positive(event.distance_km);
  if (ownKm != null) return { distanceKm: ownKm, elevationM: positive(event.elevation_m) ?? 0 };

  const routeId = positive(event.zwift_route_id);
  const route = routeId == null ? null : routeFromZwiftId(routeId);
  if (!route || route.distanceKm <= 0) return null;
  const laps = Math.round(positive(event.laps) ?? 1);
  return {
    distanceKm: route.leadInKm + laps * route.distanceKm,
    elevationM: route.leadInElevationM + laps * route.elevationM,
  };
}

/**
 * Geschatte racetijd in minuten, of null zonder afstand of route. `racePace` is
 * de persoonlijke factor uit race-pace.ts; 1 is het clubmodel.
 */
export function estimateZwiftRaceMinutes(
  event: ClubEventRow,
  kind: ZwiftRaceKind,
  racePace = 1,
): number | null {
  const totals = zwiftRaceTotals(event);
  if (!totals) return null;
  return Math.round(zwiftRaceModelMinutes(totals.distanceKm, totals.elevationM, kind) * racePace);
}

/** De verwachte IF van een wedstrijd buiten (gravelkoers) van zoveel minuten. */
export function outdoorRaceIntensityFactor(minutes: number): number {
  const factor = OUTDOOR_RACE_IF.base - OUTDOOR_RACE_IF.perLnMinute * Math.log(Math.max(1, minutes));
  return Math.min(OUTDOOR_RACE_IF.max, Math.max(OUTDOOR_RACE_IF.min, factor));
}

/** De verwachte IF van een Zwift-race van zoveel minuten. */
export function zwiftRaceIntensityFactor(minutes: number): number {
  const factor = ZWIFT_RACE_IF.base - ZWIFT_RACE_IF.perMinute * minutes;
  return Math.min(ZWIFT_RACE_IF.max, Math.max(ZWIFT_RACE_IF.min, factor));
}

/**
 * Het vermogensdoel van een race (Zwift of gravel): een band rond de verwachte IF. De
 * belasting in ZWB en in intervals.icu rekent met het midden daarvan; zonder
 * doel was dat het midden van de hele raceband, 100% FTP.
 */
function raceTarget(factor: number): string {
  const pct = Math.round(factor * 100);
  return `${pct - ZWIFT_RACE_TARGET_SPREAD}-${pct + ZWIFT_RACE_TARGET_SPREAD}%`;
}

/**
 * Voor één lid: `racePace` is de persoonlijke factor op de duur van een
 * Zwift-race (race-pace.ts). Zonder geldt het clubmodel. Een ingestelde
 * koersduur of eindtijd gaat voor; die is voor iedereen gelijk.
 */
export type EventWorkoutOptions = {
  racePace?: number;
  /** De korte clubnaam voor de notitie bij het blok; zonder naam "club". */
  clubShortName?: string;
};

export type EventDurationSource = "vast" | "route" | "type";

export function eventWorkoutDefaults(
  event: ClubEventRow,
  options: EventWorkoutOptions = {},
): {
  durationMinutes: number;
  intensity: WorkoutIntensity;
  /** Vermogensdoel van het blok; leeg laat de band van de intensiteit gelden. */
  target: string;
  /**
   * Waar de duur vandaan komt: een ingestelde koersduur of eindtijd (voor
   * iedereen gelijk), een route of afstand, of de vaste waarde per eventtype.
   */
  durationSource: EventDurationSource;
} {
  const fallback = EVENT_DEFAULTS[event.type] ?? EVENT_DEFAULTS.outdoor;
  const raceKind = zwiftRaceKind(event);
  const groupKind = zwiftGroupKind(event);

  // De workout van het event zelf gaat voor op eindtijd en standaard: dat is wat
  // er in Zwift gereden wordt. Ook geen ondergrens van 20 minuten; een
  // warming-up van een kwartier blijft een kwartier.
  const workout = zwiftWorkoutOf(event);
  if (workout) {
    const spread = ZWIFT_WORKOUT_TARGET_SPREAD;
    const minutes = workout.blocks.length > 0
      ? workout.blocks.reduce((sum, block) => sum + block.minutes, 0)
      : Math.round(workout.seconds / 60);
    return {
      durationMinutes: Math.min(MAX_EVENT_MINUTES, Math.max(1, minutes)),
      durationSource: "vast",
      intensity: intensityFromPct(workout.pct),
      target: `${Math.max(1, workout.pct - spread)}-${workout.pct + spread}%`,
    };
  }

  const start = new Date(event.start_at).getTime();
  const end = event.end_at ? new Date(event.end_at).getTime() : null;
  const fromEnd =
    end != null && Number.isFinite(end) && end > start
      ? Math.round((end - start) / 60_000)
      : null;

  const size = eventRouteSize(event);
  const fromRoute = raceKind
    ? estimateZwiftRaceMinutes(event, raceKind, options.racePace)
    : groupKind === "workout"
      ? null
      : groupKind === "ride"
        ? estimateZwiftGroupRideMinutes(event)
        : gravelMinutes(event.type, estimateEventMinutes(size.distanceKm, size.elevationM));
  const minutes = size.durationMinutes ?? fromEnd ?? fromRoute ?? fallback.minutes;
  const durationMinutes = Math.min(MAX_EVENT_MINUTES, Math.max(20, minutes));
  const durationSource: EventDurationSource =
    size.durationMinutes != null || fromEnd != null ? "vast" : fromRoute != null ? "route" : "type";
  if (groupKind) return { durationMinutes, durationSource, ...ZWIFT_GROUP_BLOCK[groupKind] };
  return {
    durationMinutes,
    durationSource,
    intensity: fallback.intensity,
    target: raceKind
      ? raceTarget(zwiftRaceIntensityFactor(durationMinutes))
      : event.type === "gravel_race"
        ? raceTarget(outdoorRaceIntensityFactor(durationMinutes))
        : "",
  };
}

function gravelMinutes(type: string, minutes: number | null): number | null {
  return minutes != null && type === "gravel_race" ? Math.round(minutes * GRAVEL_TIME_FACTOR) : minutes;
}

/**
 * De blokken waaruit een event in het schema bestaat: de stappen van de
 * workout van een groepstraining, anders één blok.
 */
export function eventWorkoutBlocks(
  event: ClubEventRow,
  options: EventWorkoutOptions = {},
): WorkoutBlock[] {
  const { durationMinutes, intensity, target } = eventWorkoutDefaults(event, options);
  const workout = zwiftWorkoutOf(event);
  if (workout && workout.blocks.length > 0) {
    const note = eventBlockNote(options.clubShortName);
    return normalizeWorkoutBlocks(
      workout.blocks.map((block, index) => {
        const mid = Math.round((block.low + block.high) / 2);
        return {
          label: zwiftWorkoutBlockLabel(block, mid),
          durationMinutes: block.minutes,
          target: block.low === block.high ? `${block.low}%` : `${block.low}-${block.high}%`,
          notes: index === 0 ? note : "",
          intensity: intensityFromPct(mid),
          ...(block.burstSeconds ? { burstSeconds: block.burstSeconds } : {}),
        };
      }),
      intensity,
    );
  }
  return normalizeWorkoutBlocks(
    [
      {
        label: event.title,
        durationMinutes,
        target,
        notes: eventBlockNote(options.clubShortName),
        intensity,
      },
    ],
    intensity,
  );
}

function eventBlockNote(clubShortName = "club"): string {
  return `Clubevent uit de ${clubShortName}-kalender.`;
}

/**
 * De persoonlijke racefactor van een lid, maar alleen opgehaald als er een
 * Zwift-race tussen de events zit. Dynamisch geïmporteerd: race-pace.ts leunt
 * zelf op dit bestand.
 */
export async function racePaceFor(
  admin: Admin,
  profileId: string,
  events: ClubEventRow[],
): Promise<number> {
  if (!events.some((event) => zwiftRaceKind(event))) return 1;
  const { loadRacePaceFactor } = await import("@/lib/training/race-pace");
  return loadRacePaceFactor(admin, profileId).catch(() => 1);
}

/**
 * Vult bij teamraces zonder eigen route de route van hun raceweek in. De
 * ZRL-import maakt teamraces zonder route aan; staat de route op de raceweek,
 * dan kan de duur daar toch uit volgen.
 */
export async function withParentRoutes<T extends ClubEventRow>(admin: Admin, events: T[]): Promise<T[]> {
  const needsParent = (event: T) =>
    Boolean(event.parent_event_id) &&
    positive(event.distance_km) == null &&
    !hasOwnRoute({ gpx_path: event.gpx_path ?? null, zwift_route_id: event.zwift_route_id ?? null });
  const parentIds = [...new Set(events.filter(needsParent).map((e) => e.parent_event_id as string))];
  if (parentIds.length === 0) return events;

  const { data } = await admin
    .from("events")
    .select("id, gpx_path, zwift_route_id, laps")
    .in("id", parentIds);
  const parents = new Map(
    ((data ?? []) as Array<{
      id: string;
      gpx_path: string | null;
      zwift_route_id: number | string | null;
      laps: number | string | null;
    }>).map((row) => [row.id, row]),
  );
  return events.map((event) => {
    if (!needsParent(event)) return event;
    const parent = parents.get(event.parent_event_id as string);
    if (!parent) return event;
    return withParentRoute(
      {
        ...event,
        gpx_path: event.gpx_path ?? null,
        zwift_route_id: event.zwift_route_id ?? null,
        laps: event.laps ?? null,
      },
      parent,
    );
  });
}

/**
 * Vult bij een ZRL-raceweek zonder eigen route de route en het format van een
 * teamrace eronder in. Een raceweek heeft nooit een eigen route; de Zwift-link
 * komt op de teamraces, die in één raceweek allemaal hetzelfde parcours rijden
 * (nagekeken op R1, 2026-10). Zonder dit bleef een gereserveerde race (zie
 * zrl-reservation.ts) op de terugval van 50 minuten staan, ook een TTT.
 */
export async function withChildRoutes<T extends ClubEventRow>(admin: Admin, events: T[]): Promise<T[]> {
  const needsChild = (event: T) =>
    event.type === "zrl" &&
    !event.parent_event_id &&
    positive(event.distance_km) == null &&
    !hasOwnRoute({ gpx_path: event.gpx_path ?? null, zwift_route_id: event.zwift_route_id ?? null });
  const parentIds = events.filter(needsChild).map((event) => event.id);
  if (parentIds.length === 0) return events;

  const { data } = await admin
    .from("events")
    .select("parent_event_id, distance_km, elevation_m, zwift_route_id, laps, zwift_event_type, zwift_tags")
    .in("parent_event_id", parentIds)
    .order("start_at", { ascending: true });
  type ChildRoute = Pick<
    ClubEventRow,
    "distance_km" | "elevation_m" | "zwift_route_id" | "laps" | "zwift_event_type" | "zwift_tags"
  > & { parent_event_id: string };
  const byParent = new Map<string, ChildRoute>();
  for (const child of (data ?? []) as ChildRoute[]) {
    const hasRoute = positive(child.distance_km) != null || positive(child.zwift_route_id) != null;
    if (hasRoute && !byParent.has(child.parent_event_id)) byParent.set(child.parent_event_id, child);
  }
  return events.map((event) => {
    const child = needsChild(event) ? byParent.get(event.id) : undefined;
    if (!child) return event;
    return {
      ...event,
      distance_km: child.distance_km,
      elevation_m: child.elevation_m,
      zwift_route_id: child.zwift_route_id,
      laps: child.laps,
      zwift_event_type: event.zwift_event_type ?? child.zwift_event_type,
      zwift_tags: event.zwift_tags ?? child.zwift_tags,
    };
  });
}

/** Route van de raceweek voor een teamrace, en van een teamrace voor een raceweek. */
export async function withEventRoutes<T extends ClubEventRow>(admin: Admin, events: T[]): Promise<T[]> {
  return withChildRoutes(admin, await withParentRoutes(admin, events));
}

export type ScheduleEvent = ClubEventRow & {
  /** 'yes' | 'maybe' | 'no' | null — null is nog niet beantwoord. */
  rsvp: string | null;
  /** Staat dit event al als blok in het schema? */
  inSchedule: boolean;
  /**
   * En staat dat blok ook in intervals.icu? Die twee liepen uiteen: een blok kon
   * in ZWB staan terwijl het nooit was doorgezet, en dan reed het lid het niet
   * van zijn fietscomputer.
   */
  inIntervals: boolean;
  /**
   * Staat de raceweek van deze teamrace als gereserveerde race in het schema
   * (beschikbaar gemeld, nog niet opgesteld; zie zrl-reservation.ts)? Dan is
   * deze race voor het lid al geregeld: de captain beslist welk team.
   */
  weekReserved: boolean;
};

/**
 * De clubevents binnen de looptijd van een schema, met het antwoord van het lid
 * erbij. 'misschien' telt als onbeslist en blijft dus gewoon in de keuzelijst
 * staan; alleen 'ja' is een toezegging.
 */
export async function loadScheduleEvents(
  admin: Admin,
  profileId: string,
  from: string,
  to: string,
  /**
   * Standaard 50, want een schemaperiode van een paar maanden komt daar niet
   * overheen. De jaarplanning kijkt twaalf maanden vooruit en heeft er meer
   * nodig; die geeft daarom zelf een ruimere waarde mee.
   */
  limit = 50,
): Promise<ScheduleEvent[]> {
  // De tijdsloten van een FRR-etappe (migr. 0195) blijven buiten de basislijst:
  // een tour heeft er ruim veertig, en die zouden de limiet opeten. Alleen de
  // slots waar het lid zelf op antwoordde, komen er hieronder bij.
  // Een teamrace (team-races.ts) alleen van je eigen teams, of als je er al ja
  // of misschien op zei. Een ZRL-week heeft zeven teamraces; die van andere
  // teams vulden de limiet en lieten leden "Nee" klikken om ze kwijt te raken.
  const [{ data: memberRows }, { data: teamRows }, { data: answeredRows }] = await Promise.all([
    admin.from("team_members").select("team_id").eq("profile_id", profileId),
    admin.from("teams").select("id, parent_team_id").not("parent_team_id", "is", null),
    admin
      .from("event_rsvps")
      .select("event_id, events!inner(start_at, type)")
      .eq("profile_id", profileId)
      .in("status", ["yes", "maybe"])
      .in("events.type", [...TEAM_RACE_TYPES])
      .gte("events.start_at", `${from}T00:00:00`)
      .lte("events.start_at", `${to}T23:59:59`),
  ]);
  const raceTeamIds = teamIdsForRaces(
    (memberRows ?? []).map((row) => row.team_id as string),
    (teamRows ?? []) as Array<{ id: string; parent_team_id: string | null }>,
  );
  const answeredIds = (answeredRows ?? []).map((row) => row.event_id as string);

  const [{ data: rawEvents }, { data: frrSlots }] = await Promise.all([
    admin
      .from("events")
      .select(EVENT_COLUMNS)
      .gte("start_at", `${from}T00:00:00`)
      .lte("start_at", `${to}T23:59:59`)
      .or(scheduleEventsFilter(raceTeamIds, answeredIds))
      .order("start_at", { ascending: true })
      .limit(limit),
    admin
      .from("event_rsvps")
      .select(`events!inner(${EVENT_COLUMNS})`)
      .eq("profile_id", profileId)
      .eq("events.type", "flamme_rouge")
      .not("events.parent_event_id", "is", null)
      .gte("events.start_at", `${from}T00:00:00`)
      .lte("events.start_at", `${to}T23:59:59`),
  ]);
  const ownSlots = ((frrSlots ?? []) as Array<{ events: ClubEventRow | ClubEventRow[] | null }>)
    .flatMap((row) => (Array.isArray(row.events) ? row.events : row.events ? [row.events] : []));
  const combined = [...((rawEvents ?? []) as ClubEventRow[]), ...ownSlots].sort((a, b) =>
    String(a.start_at).localeCompare(String(b.start_at)),
  );
  if (combined.length === 0) return [];

  // Een hoofdevent (migr. 0178) is geen race om ja op te zeggen; dat gebeurt op
  // het teamevent eronder.
  const events = await withParentRoutes(admin, await withoutParentEvents(admin, combined));
  if (events.length === 0) return [];

  const ids = events.map((event) => event.id as string);
  // De raceweken erbij: daar hangt een ZRL-reservering aan, niet aan de race.
  const weekIds = [
    ...new Set(events.map((event) => event.parent_event_id).filter((id): id is string => Boolean(id))),
  ];
  const [{ data: rsvps }, { data: workouts }] = await Promise.all([
    admin
      .from("event_rsvps")
      .select("event_id, status")
      .eq("profile_id", profileId)
      .in("event_id", ids),
    admin
      .from("training_workouts")
      .select("event_id, intervals_event_id")
      .eq("profile_id", profileId)
      .is("superseded_at", null)
      .in("event_id", [...ids, ...weekIds]),
  ]);

  const byEvent = new Map((rsvps ?? []).map((row) => [row.event_id as string, row.status as string]));
  const scheduled = new Map(
    (workouts ?? []).map((row) => [
      row.event_id as string,
      (row.intervals_event_id as string | null) ?? null,
    ]),
  );

  return events.map((event) => ({
    ...event,
    rsvp: byEvent.get(event.id) ?? null,
    inSchedule: scheduled.has(event.id),
    inIntervals: Boolean(scheduled.get(event.id)),
    weekReserved: Boolean(event.parent_event_id) && scheduled.has(event.parent_event_id as string),
  }));
}

/**
 * De events waar het lid 'ja' op heeft gezegd, in de vorm die de AI-input
 * verwacht. Alleen dit gaat naar de planner: een event zonder toezegging hoort
 * het schema niet te sturen.
 *
 * De afmetingen gaan mee sinds 2026-08-18. Daarvoor kreeg de planner alleen
 * titel, type en datum, en dat ging precies zo mis als je zou verwachten: voor
 * een gran fondo van 167 km en 3305 hoogtemeters plande hij een "gecontroleerde
 * eventprikkel" van 150 minuten. Hij kón niet weten dat het een rit van zeven
 * uur was.
 */
export async function committedEventsForAi(
  admin: Admin,
  profileId: string,
  from: string,
  to: string,
) {
  const events = await loadScheduleEvents(admin, profileId, from, to).catch(() => []);
  const committed: ClubEventRow[] = events.filter((event) => event.rsvp === "yes");

  // ZRL-raceweken waarvoor het lid zich beschikbaar meldde en nog niet is
  // opgesteld (zie zrl-reservation.ts). Die zijn als race gereserveerd; een
  // raceweek staat als hoofdevent niet in loadScheduleEvents.
  const { reservedZrlEventIds } = await import("@/lib/training/zrl-reservation");
  const reservedIds = await reservedZrlEventIds(admin, profileId, from, to).catch(() => []);
  const missing = reservedIds.filter((id) => !committed.some((event) => event.id === id));
  if (missing.length > 0) {
    const { data } = await admin.from("events").select(EVENT_COLUMNS).in("id", missing);
    committed.push(...(await withChildRoutes(admin, (data ?? []) as ClubEventRow[])));
    committed.sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)));
  }

  const racePace = await racePaceFor(admin, profileId, committed);
  return committed
    .map((event) => {
      // Het totaal, niet de ene ronde uit de GPX; leeg bij rijden op tijd.
      const size = eventRouteSize(event);
      return {
        title: event.title,
        type: event.type,
        date: String(event.start_at).slice(0, 10),
        durationMinutes: eventWorkoutDefaults(event, { racePace }).durationMinutes,
        distanceKm: size.distanceKm,
        elevationM: size.elevationM,
      };
    });
}

/**
 * Zet een toegezegd event als vast blok in het schema, of haalt het er weer uit.
 *
 * Eén bron voor beide ja-knoppen. De knop op de eventpagina schreef tot
 * 2026-08-18 alleen een rij in `event_rsvps`, waardoor het schema niets van het
 * event wist; alleen de knop in het schemapaneel zette het blok erbij. Wie zich
 * op de eventpagina opgaf — de logische plek — kreeg dus een schema waarin de AI
 * zelf maar iets verzon voor die dag.
 *
 * Alleen 'ja' is een toezegging: bij 'nee' én bij 'misschien' verdwijnt het blok
 * weer, zodat het schema geen afspraak toont die het lid niet heeft gemaakt.
 */
export async function syncEventWorkout(
  admin: Admin,
  profileId: string,
  eventId: string,
  status: "yes" | "maybe" | "no",
): Promise<{ inserted: boolean; removed: boolean; pushed: boolean }> {
  const result = await applyEventBlock(admin, profileId, eventId, status === "yes");

  // Bij de ZRL hangt er mogelijk een reservering op de raceweek (zie
  // zrl-reservation.ts): een ja op een teamrace neemt die over, en wie na een
  // afmelding nog beschikbaar staat krijgt hem terug. Telt mee als wijziging,
  // zodat de beller het schema laat herzien.
  const { syncZrlReservation } = await import("@/lib/training/zrl-reservation");
  const reservation = await syncZrlReservation(admin, profileId, eventId).catch(() => null);
  return {
    ...result,
    inserted: result.inserted || (reservation?.added ?? 0) > 0,
    removed: result.removed || (reservation?.removed ?? 0) > 0,
  };
}

/**
 * Zet het blok van één event in het schema (`wanted`) of haalt het eruit, los
 * van de RSVP. syncEventWorkout gebruikt dit voor een antwoord, de
 * ZRL-reservering voor beschikbaarheid.
 */
export async function applyEventBlock(
  admin: Admin,
  profileId: string,
  eventId: string,
  wanted: boolean,
): Promise<{ inserted: boolean; removed: boolean; pushed: boolean }> {
  const clubTexts = (await getClub()).texts;
  const unchanged = { inserted: false, removed: false, pushed: false };

  // Het FRR-tourevent krijgt zelf geen blok (dan stond er een race op dag één
  // om de tijd van het eerste slot); een ja zet elke etappe in het schema.
  const frrTourId = await frrTourIdOfTourEvent(admin, eventId);
  if (frrTourId) return applyFrrTourBlocks(admin, profileId, frrTourId, wanted);

  const { data: existing } = await admin
    .from("training_workouts")
    .select("id, intervals_event_id")
    .eq("profile_id", profileId)
    .eq("event_id", eventId)
    .is("superseded_at", null)
    .maybeSingle();

  if (!wanted) {
    if (!existing) return unchanged;
    // Ook uit intervals.icu halen; anders blijft daar een training staan voor
    // een event waar het lid zich net voor heeft afgemeld.
    if (existing.intervals_event_id) {
      const { data: conn } = await admin
        .from("intervals_connections")
        .select("api_key, athlete_id")
        .eq("profile_id", profileId)
        .maybeSingle();
      if (conn?.api_key && conn.athlete_id) {
        await deleteIntervalsWorkoutEvent(
          conn.api_key,
          conn.athlete_id,
          existing.intervals_event_id,
        ).catch(() => null);
      }
    }
    await admin.from("training_workouts").delete().eq("id", existing.id);
    // De warming-up die het lid bij deze race had klaargezet gaat mee weg.
    await removeRaceWarmup(admin, profileId, existing.id).catch(() => null);
    return { inserted: false, removed: true, pushed: false };
  }

  // Staat hij er al? Dan geen tweede blok — de unieke index zou dat toch
  // weigeren. Wél alsnog doorzetten als hij nooit in intervals.icu is beland;
  // zo repareert een tweede keer 'ja' een blok dat in ZWB stond maar niet op de
  // fietscomputer.
  const { data: row } = await admin
    .from("events")
    .select(EVENT_COLUMNS)
    .eq("id", eventId)
    .maybeSingle();

  if (existing) {
    const parentId = (row as ClubEventRow | null)?.parent_event_id;
    const yielded = parentId
      ? await yieldParentEventBlock(admin, profileId, parentId, existing.id).catch(() => false)
      : false;
    if (existing.intervals_event_id) return { ...unchanged, removed: yielded };
    const { ok } = await pushWorkoutToIntervals(admin, existing.id).catch(() => ({ ok: false }));
    return { inserted: false, removed: yielded, pushed: ok };
  }

  if (!row) return unchanged;
  const [event] = await withEventRoutes(admin, [row as ClubEventRow]);

  // Zonder lopend schema is er niets om het blok in te hangen. De toezegging is
  // dan wel vastgelegd, en zodra er een schema komt pakt de planner het event op
  // via committedEventsForAi.
  const plan = await activeBasePlan(admin, profileId);
  if (!plan) return unchanged;

  const racePace = await racePaceFor(admin, profileId, [event]);
  const { durationMinutes, intensity } = eventWorkoutDefaults(event, { racePace });
  const blocks = eventWorkoutBlocks(event, { racePace, clubShortName: clubTexts.shortName });
  const slug = String(event.title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 48);

  const { data: created, error } = await admin
    .from("training_workouts")
    .insert({
      plan_id: plan.id,
      profile_id: profileId,
      trainer_id: plan.trainer_id,
      event_id: eventId,
      scheduled_at: new Date(event.start_at as string).toISOString(),
      title: event.title,
      description: eventWorkoutDescription(event.title),
      duration_minutes: durationMinutes,
      intensity,
      target_type: "free",
      structure_json: blocks,
      origin: "event",
      publish_status: "pending",
      intervals_external_id: `zwb-${plan.id}-${String(event.start_at).slice(0, 10)}-${slug}`,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  // De training van die dag gaat er meteen af (naast een race elke, anders de
  // zware), niet pas bij de herziening van vannacht; zie
  // clearHardSessionsForEvent(). Mislukt dit, dan staat het event er toch en
  // ruimt de herziening de dag op.
  await clearHardSessionsForEvent(admin, {
    profileId,
    dayKey: amsterdamDayKey(new Date(event.start_at as string)),
    keepWorkoutId: created.id,
    eventIntensity: intensity,
  }).catch(() => 0);

  if (event.parent_event_id) {
    await yieldParentEventBlock(admin, profileId, event.parent_event_id, created.id).catch(
      () => false,
    );
  }

  // Meteen doorzetten naar intervals.icu. Zonder dit bleef het blok op
  // 'pending' staan: het hangt aan het lópende basisplan, terwijl de herziening
  // die erna draait een níéuw afgeleid plan publiceert en alleen díens workouts
  // pusht. Het event viel zo tussen wal en schip en stond wel in ZWB, maar niet
  // op de fietscomputer.
  const { ok } = await pushWorkoutToIntervals(admin, created.id).catch(() => ({ ok: false }));
  return { inserted: true, removed: false, pushed: ok };
}

/** De `frr_tour_id` als dit event het tourevent van een FRR-tour is, anders null. */
async function frrTourIdOfTourEvent(admin: Admin, eventId: string): Promise<string | null> {
  const { data } = await admin
    .from("events")
    .select("frr_tour_id, frr_stage, zwift_event_id")
    .eq("id", eventId)
    .maybeSingle();
  return data && isFrrTourEvent(data) ? (data.frr_tour_id as string) : null;
}

/**
 * Een ja op het FRR-tourevent (2026-12-01): elke komende etappe als blok in het
 * schema, op de tijd van het eerste slot en met de route van de etappe. Een
 * etappe waarvoor het lid al een slot heeft (ja uit Zwift) slaat hij over; komt
 * dat slot later, dan wijkt het etappeblok ervoor (yieldParentEventBlock). Bij
 * nee of misschien gaan de etappeblokken weer weg; slotblokken blijven staan.
 * Alleen etappes die nog moeten beginnen: een gereden blok is geschiedenis.
 *
 * Ook voor de FRR-sync, die zo etappes inhaalt die na de ja zijn bijgekomen.
 */
export async function applyFrrTourBlocks(
  admin: Admin,
  profileId: string,
  frrTourId: string,
  wanted: boolean,
): Promise<{ inserted: boolean; removed: boolean; pushed: boolean }> {
  const unchanged = { inserted: false, removed: false, pushed: false };
  const { data: stageRows } = await admin
    .from("events")
    .select("id")
    .eq("frr_tour_id", frrTourId)
    .not("frr_stage", "is", null)
    .is("zwift_event_id", null)
    .gte("start_at", new Date().toISOString());
  let stageIds = ((stageRows ?? []) as Array<{ id: string }>).map((row) => row.id);
  if (stageIds.length === 0) return unchanged;

  if (wanted) {
    const { data: slotRows } = await admin
      .from("events")
      .select("id, parent_event_id")
      .in("parent_event_id", stageIds);
    const stageOfSlot = new Map(
      ((slotRows ?? []) as Array<{ id: string; parent_event_id: string }>).map((row) => [
        row.id,
        row.parent_event_id,
      ]),
    );
    const { data: mine } =
      stageOfSlot.size > 0
        ? await admin
            .from("event_rsvps")
            .select("event_id")
            .eq("profile_id", profileId)
            .eq("status", "yes")
            .in("event_id", [...stageOfSlot.keys()])
        : { data: [] };
    const withSlot = new Set(
      ((mine ?? []) as Array<{ event_id: string }>).map((row) => stageOfSlot.get(row.event_id)),
    );
    stageIds = stageIds.filter((id) => !withSlot.has(id));
  }

  // Tegelijk: elk blok gaat ook naar intervals.icu, en negen etappes na elkaar
  // duurt te lang voor één klik.
  const results = await Promise.all(
    stageIds.map((id) => applyEventBlock(admin, profileId, id, wanted).catch(() => unchanged)),
  );
  return {
    inserted: results.some((result) => result.inserted),
    removed: results.some((result) => result.removed),
    pushed: results.some((result) => result.pushed),
  };
}

/**
 * Een blok op een hoofdevent wijkt voor het blok op een race eronder: het is
 * dezelfde race. Alleen een blok dat nog op `planned` staat; een gereden blok
 * is geschiedenis. Een warming-up bij het hoofdblok verhuist naar de race, als
 * die er nog geen heeft. Geeft true als er een blok weg is.
 *
 * Waarom (2026-11-30): bij de SRC staat de zondag als hoofdevent in de kalender
 * zodra de maand er is, en de heren- en damesrace komen er pas een week vooraf
 * onder. Karen zei ja op de zondag zelf, toen er nog geen race onder hing; toen
 * de damesrace kwam, kreeg ze die er via haar beschikbaarheid bij en stond de
 * finale twee keer in haar schema, met haar warming-up aan het hoofdblok.
 */
export async function yieldParentEventBlock(
  admin: Admin,
  profileId: string,
  parentEventId: string,
  childWorkoutId: string,
): Promise<boolean> {
  const { data: parent } = await admin
    .from("training_workouts")
    .select("id, status")
    .eq("profile_id", profileId)
    .eq("event_id", parentEventId)
    .is("superseded_at", null)
    .maybeSingle();
  if (!parent || parent.status !== "planned" || parent.id === childWorkoutId) return false;

  const [{ data: parentWarmups }, { data: childWarmups }, { data: child }] = await Promise.all([
    admin
      .from("training_workouts")
      .select("id, scheduled_at, duration_minutes, intervals_event_id")
      .eq("profile_id", profileId)
      .eq("intervals_external_id", raceWarmupExternalId(parent.id))
      .eq("status", "planned")
      .is("superseded_at", null),
    admin
      .from("training_workouts")
      .select("id")
      .eq("profile_id", profileId)
      .eq("intervals_external_id", raceWarmupExternalId(childWorkoutId))
      .limit(1),
    admin.from("training_workouts").select("scheduled_at").eq("id", childWorkoutId).maybeSingle(),
  ]);
  const warmup = (parentWarmups ?? [])[0];
  if (warmup && child && (childWarmups ?? []).length === 0) {
    const scheduledAt = warmupStart(
      String(child.scheduled_at),
      Number(warmup.duration_minutes) || 0,
    );
    const moved = scheduledAt !== new Date(String(warmup.scheduled_at)).toISOString();
    const { error } = await admin
      .from("training_workouts")
      .update({
        intervals_external_id: raceWarmupExternalId(childWorkoutId),
        scheduled_at: scheduledAt,
        ...(moved && warmup.intervals_event_id ? { publish_status: "pending" } : {}),
      })
      .eq("id", warmup.id);
    if (!error && moved && warmup.intervals_event_id) {
      await pushWorkoutToIntervals(admin, warmup.id).catch(() => null);
    }
  }

  // Haalt het hoofdblok weg, ook uit intervals.icu, met wat er nog aan
  // warming-ups aan hangt.
  const { removed } = await applyEventBlock(admin, profileId, parentEventId, false);
  return removed;
}

/** De omschrijving die een eventblok bij het aanmaken krijgt. */
export function eventWorkoutDescription(eventTitle: string): string {
  return `Clubevent: ${eventTitle}.`;
}

/**
 * Titel en omschrijving van een eventblok als het event intussen anders heet, of
 * null. Alleen zolang het blok nog de tekst van het aanmaken heeft: wie de titel
 * of omschrijving zelf heeft aangepast, houdt die. Puur.
 *
 * Zonder dit hield het schema de titel van het moment van aanmelden. Op
 * 2026-11-11 heette ZRL ronde 2 week 1 nog "— Race of Truth" in het schema en in
 * intervals.icu, terwijl het event al "— Team Time Trial" heette.
 */
export function eventWorkoutTextUpdate(
  workout: { title: string | null; description: string | null },
  eventTitle: string,
): { title: string; description: string } | null {
  if (!workout.title || workout.title === eventTitle) return null;
  if (workout.description !== eventWorkoutDescription(workout.title)) return null;
  return { title: eventTitle, description: eventWorkoutDescription(eventTitle) };
}

export type EventWorkoutRefresh = { updated: number; pushed: number; failed: number };

/**
 * Per lid de blokken op een hoofdevent waar ook een blok op een race eronder
 * staat. Puur; zie yieldParentEventBlock.
 */
export function parentBlocksToYield(
  workouts: ReadonlyArray<{ id: unknown; profile_id: unknown; event_id: unknown }>,
  eventsById: ReadonlyMap<string, Pick<ClubEventRow, "parent_event_id">>,
): Array<{
  profileId: string;
  parentEventId: string;
  parentWorkoutId: string;
  childWorkoutId: string;
}> {
  const blockOf = new Map(
    workouts.map((workout) => [`${workout.profile_id}:${workout.event_id}`, String(workout.id)]),
  );
  const pairs: ReturnType<typeof parentBlocksToYield> = [];
  const seen = new Set<string>();
  for (const workout of workouts) {
    const parentEventId = eventsById.get(String(workout.event_id))?.parent_event_id;
    if (!parentEventId) continue;
    const parentWorkoutId = blockOf.get(`${workout.profile_id}:${parentEventId}`);
    if (!parentWorkoutId || seen.has(parentWorkoutId)) continue;
    seen.add(parentWorkoutId);
    pairs.push({
      profileId: String(workout.profile_id),
      parentEventId,
      parentWorkoutId,
      childWorkoutId: String(workout.id),
    });
  }
  return pairs;
}

/**
 * Rekent de nog niet gereden eventblokken opnieuw uit en zet de gewijzigde door
 * naar intervals.icu.
 *
 * Een eventblok werd één keer gemaakt, bij de toezegging, en daarna nooit meer
 * aangeraakt. Bij de ZRL is dat precies het verkeerde moment: de teamrace staat
 * er dan nog zonder route, en de Zwift-link met afstand en ronden komt pas een
 * week voor de race. Alle ZRL-blokken bleven zo op het uur en de 100 TSS van de
 * terugval staan, ook nadat de route bekend was. De titel gaat mee (zie
 * eventWorkoutTextUpdate), ook bij een blok dat iemand heeft opgeknipt.
 *
 * Met `eventIds` alleen die events en de teamevents eronder (een route op de
 * raceweek geldt ook voor de teamraces); zonder alle komende events. Alleen
 * blokken die nog uit één eventblok bestaan: een blok dat iemand heeft
 * opgeknipt, blijft zoals het is.
 *
 * Doorzetten gebeurt tot `deadline`. Wat er dan nog ligt, staat op 'pending' en
 * gaat mee met de volgende ronde; ook dat is waar de dagelijkse cron dit voor
 * aanroept.
 */
export async function refreshEventWorkouts(
  admin: Admin,
  options: { eventIds?: string[]; deadline?: number } = {},
): Promise<EventWorkoutRefresh> {
  const clubTexts = (await getClub()).texts;
  const result: EventWorkoutRefresh = { updated: 0, pushed: 0, failed: 0 };
  const now = new Date();

  let eventFilter: string[] | null = null;
  if (options.eventIds) {
    if (options.eventIds.length === 0) return result;
    const { data: children } = await admin
      .from("events")
      .select("id")
      .in("parent_event_id", options.eventIds);
    eventFilter = [...new Set([...options.eventIds, ...(children ?? []).map((c) => c.id as string)])];
  }

  let query = admin
    .from("training_workouts")
    .select(
      "id, profile_id, event_id, title, description, duration_minutes, intensity, structure_json, intervals_event_id, publish_status",
    )
    .eq("origin", "event")
    .eq("status", "planned")
    .is("superseded_at", null)
    .not("event_id", "is", null)
    .gte("scheduled_at", now.toISOString().slice(0, 10));
  if (eventFilter) query = query.in("event_id", eventFilter);
  const { data: workoutRows } = await query;
  let workouts = workoutRows ?? [];
  if (workouts.length === 0) return result;

  const { data: rows } = await admin
    .from("events")
    .select(EVENT_COLUMNS)
    .in("id", [...new Set(workouts.map((w) => w.event_id as string))]);
  const events = await withEventRoutes(admin, (rows ?? []) as ClubEventRow[]);
  const byId = new Map(events.map((event) => [event.id, event]));

  // Een blok op een hoofdevent naast een blok op de race eronder: van vóór
  // yieldParentEventBlock, of omdat dat toen mislukte. Het hoofdblok gaat weg.
  const yielded = new Set<string>();
  for (const pair of parentBlocksToYield(workouts, byId)) {
    const removed = await yieldParentEventBlock(
      admin,
      pair.profileId,
      pair.parentEventId,
      pair.childWorkoutId,
    ).catch(() => false);
    if (removed) yielded.add(pair.parentWorkoutId);
  }
  workouts = workouts.filter((workout) => !yielded.has(workout.id as string));

  // Eén factor per lid, alleen voor wie een Zwift-race in de lijst heeft.
  const raceEventsByProfile = new Map<string, ClubEventRow[]>();
  for (const workout of workouts) {
    const event = byId.get(workout.event_id as string);
    if (!event || !workout.profile_id) continue;
    const list = raceEventsByProfile.get(workout.profile_id as string) ?? [];
    list.push(event);
    raceEventsByProfile.set(workout.profile_id as string, list);
  }
  const racePaces = new Map(
    await Promise.all(
      [...raceEventsByProfile].map(
        async ([profileId, list]) => [profileId, await racePaceFor(admin, profileId, list)] as const,
      ),
    ),
  );

  const toPush: string[] = [];
  for (const workout of workouts) {
    const event = byId.get(workout.event_id as string);
    // Een race die al begonnen is, rekenen we niet meer om: dan kan de rit al
    // aan het blok hangen.
    if (!event || new Date(event.start_at).getTime() <= now.getTime()) continue;

    const current = normalizeWorkoutBlocks(
      workout.structure_json,
      workout.intensity as WorkoutIntensity,
    );
    let publishStatus = workout.publish_status as string;
    const change: Record<string, unknown> = {
      ...eventWorkoutTextUpdate(
        { title: workout.title as string | null, description: workout.description as string | null },
        event.title,
      ),
    };
    // Een groepstraining met gelezen stappen volgt Zwift, ook als het lid de
    // blokken had aangepast: in Zwift rijdt het lid toch de workout van het event.
    if (current.length === 1 || (zwiftWorkoutOf(event)?.blocks.length ?? 0) > 0) {
      const options = { racePace: racePaces.get(workout.profile_id as string) ?? 1, clubShortName: clubTexts.shortName };
      const blocks = eventWorkoutBlocks(event, options);
      const { durationMinutes, intensity } = eventWorkoutDefaults(event, options);
      const same =
        Number(workout.duration_minutes) === durationMinutes &&
        workout.intensity === intensity &&
        JSON.stringify(current) === JSON.stringify(blocks);
      if (!same) Object.assign(change, { duration_minutes: durationMinutes, intensity, structure_json: blocks });
    }
    if (Object.keys(change).length > 0) {
      publishStatus = workout.intervals_event_id ? "pending" : publishStatus;
      const { error } = await admin
        .from("training_workouts")
        .update({ ...change, publish_status: publishStatus })
        .eq("id", workout.id)
        .eq("status", "planned")
        .is("superseded_at", null);
      if (!error) result.updated += 1;
    }
    if (workout.intervals_event_id && publishStatus === "pending") toPush.push(workout.id as string);
  }

  for (const id of toPush) {
    if (options.deadline != null && Date.now() > options.deadline) break;
    const { ok } = await pushWorkoutToIntervals(admin, id).catch(() => ({ ok: false }));
    if (ok) result.pushed += 1;
    else result.failed += 1;
  }
  return result;
}
