// Krachttraining in het fietsschema.
//
// Tot 2026-12-03 zag het schema krachttraining niet: de planner las alleen
// ritten, en het krachtspoor (intervals-strength.ts, mobility.ts) stond er los
// naast. Karen deed op 3 december krachttraining terwijl er die dag
// "Drempel 3x12" gepland stond.
//
// Besluit van de eigenaar (2026-12-03):
// - Het lid vinkt in zijn beschikbaarheid aan op welke dagen het krachttraining
//   doet (availability.ts, 0385).
// - Op een krachtdag nooit een sleutelsessie: "dat is niet verstandig".
// - De dag erna liefst ook niet. Past de week anders niet, dan gaat het aantal
//   sleutelsessies voor.
// - De dagaanpassing kijkt naar wat er echt gedaan is: een krachtsessie van
//   gisteren of vandaag maakt de sleutelsessie van vandaag lichter.
//
// Voor de afstand tussen kracht en een zware rit is geen bruikbaar onderzoek
// gevonden (docs/kracht-literatuur.md). Dit zijn keuzes van ZWB.
//
// Krachttraining telt hier, net als in het krachtspoor, niet mee in TSS, CTL of
// naleving.

import {
  countsAsStrength,
  INTERVALS_TAGGABLE_TYPES,
  normalizeMuscleSelection,
} from "@/lib/training/intervals-strength";
import { BONE_SERIES_SLUGS } from "@/lib/training/mobility";
import { buildSession } from "@/lib/training/engine/catalog";
import { sessionToWorkout } from "@/lib/training/engine/workout";
import type { GeneratedWorkout } from "@/lib/training/ai";
import { dayIndex } from "@/lib/training/season";

/** Zo ver kijken we terug naar gedane krachtsessies. */
export const RECENT_STRENGTH_DAYS = 14;
/** Een sleutelsessie op een krachtdag wordt rustige duur van hooguit zo lang. */
export const STRENGTH_DAY_EASY_MAX_MINUTES = 90;

/** Eén dag met krachttraining. */
export type StrengthDay = {
  date: string;
  /** Opgeteld over de sessies van die dag; null als geen enkele een duur had. */
  minutes: number | null;
};

/** Sleutelsessies volgens de schemaprompt: sweet spot, drempel, VO2max, anaeroob en sprint. */
const KEY_INTENSITIES = new Set(["threshold", "vo2max", "anaerobic"]);

export function isKeySession(workout: { intensity: string; title?: string | null }): boolean {
  if (KEY_INTENSITIES.has(workout.intensity)) return true;
  return workout.intensity === "tempo" && /sweet/i.test(workout.title ?? "");
}

function shiftDay(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Hoe een datum zich verhoudt tot de krachtdagen: de krachtdag zelf, de dag
 * erna, of geen van beide.
 */
export function strengthConflict(
  date: string,
  strengthDates: ReadonlySet<string>,
): "same" | "after" | null {
  if (strengthDates.has(date)) return "same";
  if (strengthDates.has(shiftDay(date, -1))) return "after";
  return null;
}

/**
 * Reden op de extra dagaanpassing als er vandaag krachttraining binnenkomt
 * terwijl er nog een sleutelsessie openstaat; ook de herkenning dat hij liep.
 * Hij gebruikt dezelfde plek als de late readiness-herkansing (0324): per
 * schema per dag hooguit één extra voorstel, welke van de twee ook.
 */
export const STRENGTH_TODAY_REASON = "Bijstelling op je krachttraining van vandaag.";

/**
 * Had deze generatie de krachttraining van `date` al in zijn invoer?
 * `promptSummary` is de JSON van de invoer, zoals startBackgroundAdaptation
 * hem opslaat.
 */
export function promptHadStrengthOn(promptSummary: unknown, date: string): boolean {
  if (typeof promptSummary !== "string") return false;
  try {
    const input = JSON.parse(promptSummary) as { recentStrength?: Array<{ date?: unknown }> | null };
    return (input.recentStrength ?? []).some((day) => day?.date === date);
  } catch {
    return false;
  }
}

type IntervalsStrengthRow = {
  intervals_id: string;
  type: string | null;
  start_date_local: string;
  moving_time_seconds: number | null;
};

type ZwbStrengthRow = { series_id: string; completed_on: string; minutes: number | null };

/**
 * Pure kern: de dagen met krachttraining uit intervals.icu en uit de eigen
 * krachtseries van ZWB. Een WeightTraining telt altijd, een Workout alleen met
 * aangetikte spieren (countsAsStrength). Een dag met beide telt één keer.
 */
export function strengthDaysFrom(input: {
  intervals: readonly IntervalsStrengthRow[];
  musclesById: ReadonlyMap<string, readonly string[]>;
  zwb: readonly ZwbStrengthRow[];
  strengthSeriesIds: ReadonlySet<string>;
}): StrengthDay[] {
  const byDay = new Map<string, number | null>();
  const add = (date: string, minutes: number | null) => {
    const known = byDay.get(date);
    if (minutes == null) {
      if (!byDay.has(date)) byDay.set(date, null);
      return;
    }
    byDay.set(date, (known ?? 0) + minutes);
  };

  for (const row of input.intervals) {
    const session = {
      intervalsId: row.intervals_id,
      type: String(row.type ?? ""),
      day: String(row.start_date_local).slice(0, 10),
      name: null,
      minutes: null,
      muscles: normalizeMuscleSelection(input.musclesById.get(row.intervals_id) ?? []),
    };
    if (!countsAsStrength(session)) continue;
    const seconds = Number(row.moving_time_seconds);
    add(session.day, Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds / 60) : null);
  }
  for (const row of input.zwb) {
    if (!input.strengthSeriesIds.has(row.series_id)) continue;
    const minutes = Number(row.minutes);
    add(String(row.completed_on).slice(0, 10), Number.isFinite(minutes) && minutes > 0 ? minutes : null);
  }

  return [...byDay.entries()]
    .map(([date, minutes]) => ({ date, minutes }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * De krachtdagen van de afgelopen RECENT_STRENGTH_DAYS dagen, vandaag
 * meegerekend. Met `refresh` eerst de laatste dagen bij intervals.icu ophalen:
 * voor leden met Strava draait de intervals-sync niet elk uur.
 */
export async function loadRecentStrength(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  profileId: string,
  today: string,
  options: { refresh?: boolean } = {},
): Promise<StrengthDay[]> {
  if (options.refresh) {
    const { data: conn } = await admin
      .from("intervals_connections")
      .select("athlete_id, api_key")
      .eq("profile_id", profileId)
      .maybeSingle();
    if (conn?.athlete_id && conn?.api_key) {
      const { syncIntervalsActivities } = await import("@/lib/intervals/activities");
      await syncIntervalsActivities(
        admin,
        { profile_id: profileId, athlete_id: conn.athlete_id, api_key: conn.api_key },
        3,
      ).catch(() => null);
    }
  }

  const from = shiftDay(today, -(RECENT_STRENGTH_DAYS - 1));
  const [intervals, muscles, sessions, series] = await Promise.all([
    admin
      .from("intervals_activities")
      .select("intervals_id, type, start_date_local, moving_time_seconds")
      .eq("profile_id", profileId)
      .in("type", [...INTERVALS_TAGGABLE_TYPES])
      .gte("start_date_local", from)
      .lte("start_date_local", today),
    // Zonder 0292 bestaat deze tabel niet; dan tellen alleen de WeightTrainings.
    admin.from("intervals_strength_muscles").select("intervals_id, muscles").eq("profile_id", profileId),
    admin
      .from("mobility_sessions")
      .select("series_id, completed_on, minutes")
      .eq("profile_id", profileId)
      .gte("completed_on", from)
      .lte("completed_on", today),
    admin.from("mobility_series").select("id, slug").eq("goal", "kracht"),
  ]);

  const musclesById = new Map<string, string[]>(
    ((muscles.error ? [] : muscles.data) ?? []).map((row: { intervals_id: string; muscles: string[] | null }) => [
      row.intervals_id,
      row.muscles ?? [],
    ]),
  );
  const strengthSeriesIds = new Set<string>(
    ((series.data ?? []) as Array<{ id: string; slug: string }>)
      .filter((row) => !BONE_SERIES_SLUGS.has(row.slug))
      .map((row) => row.id),
  );

  return strengthDaysFrom({
    intervals: (intervals.data ?? []) as IntervalsStrengthRow[],
    musclesById,
    zwb: (sessions.data ?? []) as ZwbStrengthRow[],
    strengthSeriesIds,
  });
}

/**
 * Vangnet na de AI: een sleutelsessie op een krachtdag wordt rustige duur. De
 * prompt verbiedt het al, maar de AI houdt zich niet altijd aan een regel, en
 * deze is van de eigenaar. De dag ná een krachtdag blijft aan de prompt: daar
 * mag het als de week anders niet past.
 */
export function easeKeySessionsOnStrengthDays(
  workouts: readonly GeneratedWorkout[],
  strengthDates: ReadonlySet<string>,
  ftpWatts: number | null,
): { workouts: GeneratedWorkout[]; eased: string[] } {
  const eased: string[] = [];
  const result = workouts.map((workout) => {
    if (!strengthDates.has(workout.date) || !isKeySession(workout)) return workout;
    const minutes = Math.min(Math.round(workout.durationMinutes), STRENGTH_DAY_EASY_MAX_MINUTES);
    const session = buildSession({
      form: "rustige_duur",
      targetMinutes: minutes,
      maxMinutes: minutes,
      ftpWatts,
      level: 0.5,
      variant: dayIndex(workout.date),
    });
    if (!session) return workout;
    eased.push(workout.date);
    return sessionToWorkout(workout.date, session, { note: "Rustig, want je doet vandaag krachttraining." });
  });
  return { workouts: result, eased };
}
