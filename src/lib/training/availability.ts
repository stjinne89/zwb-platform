// Beschikbaarheid van een lid: hoeveel minuten het per weekdag kan trainen.
//
// Tot 0115 zat dat in training_goals.available_days — een lijst weekdagen zonder
// tijd, één keer ingevuld bij het doel. De planner wist daardoor wél dat dinsdag
// kon, maar niet of dat 45 of 120 minuten was.
//
// Er zijn drie bronnen, in deze volgorde: de rij voor die specifieke week, de
// standaardrij van het lid, en anders het oude available_days. Die laatste kent
// geen minuten; een aangevinkte dag blijft daar dus onbeperkt.
//
// Sinds 0385 staan er per rij ook krachtdagen bij (strength_days): de weekdagen
// waarop het lid krachttraining doet. Het schema plant daar geen sleutelsessie
// en liefst ook niet de dag erna (strength-plan.ts). De loaders lezen met "*",
// zodat de beschikbaarheid blijft werken zolang 0385 nog niet is toegepast.

import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export const WEEKDAY_SLUGS = ["ma", "di", "wo", "do", "vr", "za", "zo"] as const;
export type WeekdaySlug = (typeof WEEKDAY_SLUGS)[number];

export const WEEKDAY_LABELS: Record<WeekdaySlug, string> = {
  ma: "Maandag",
  di: "Dinsdag",
  wo: "Woensdag",
  do: "Donderdag",
  vr: "Vrijdag",
  za: "Zaterdag",
  zo: "Zondag",
};

/** De schuifbalk loopt per 5 minuten tot zes uur; daarboven is het geen dagritje meer. */
export const AVAILABILITY_STEP_MINUTES = 5;
export const AVAILABILITY_MAX_MINUTES = 360;

export type MinutesByDay = Partial<Record<WeekdaySlug, number>>;

export type AvailabilitySource = "week" | "default" | "goal";

export type Availability = {
  /** Maandag van de week, of null bij het standaardpatroon. */
  weekStart: string | null;
  minutesByDay: MinutesByDay;
  /** Weekdagen met krachttraining (0385). */
  strengthDays: WeekdaySlug[];
  source: AvailabilitySource;
};

/** Eén week die het lid apart heeft ingevuld. */
export type AvailabilityWeekMinutes = {
  /** Maandag van de week. */
  weekStart: string;
  minutesByDay: MinutesByDay;
  /** Leeg als het lid die week geen krachtdag aanvinkte; ontbreekt alleen buiten de loaders. */
  strengthDays?: WeekdaySlug[];
};

/**
 * De beschikbaarheid over een heel planvenster: de weken met een eigen rij, plus
 * het standaardpatroon dat voor alle andere weken geldt.
 */
export type AvailabilityPlan = {
  default: MinutesByDay | null;
  /** Krachtdagen van het standaardpatroon. */
  defaultStrengthDays?: WeekdaySlug[];
  weeks: AvailabilityWeekMinutes[];
};

/**
 * Maandag van de week waarin `dayKey` valt, als "YYYY-MM-DD". Spiegelbeeld van
 * endOfWeekKey() in zwbeterworden.ts, inclusief de UTC-truc op 12:00 zodat een
 * zomertijdgrens de dag niet laat verspringen.
 */
export function mondayKey(dayKey: string): string {
  const date = new Date(`${dayKey}T12:00:00Z`);
  // getUTCDay(): 0 = zondag. Maandag telt als dag 1, dus zondag is dag 7.
  const daysSinceMonday = (date.getUTCDay() || 7) - 1;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString().slice(0, 10);
}

/** Dezelfde weekdag, `weeks` weken verder (of terug bij een negatief getal). */
export function shiftWeeks(dayKey: string, weeks: number): string {
  const date = new Date(`${dayKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + weeks * 7);
  return date.toISOString().slice(0, 10);
}

/** Weekdag-slug van een datum ("2026-08-10" → "ma"). */
export function weekdayOf(dayKey: string): WeekdaySlug {
  const date = new Date(`${dayKey}T12:00:00Z`);
  return WEEKDAY_SLUGS[(date.getUTCDay() || 7) - 1];
}

/** Rondt af op de stap van de schuifbalk en houdt de waarde binnen de grenzen van de schuifbalk. */
export function clampMinutes(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const stepped = Math.round(n / AVAILABILITY_STEP_MINUTES) * AVAILABILITY_STEP_MINUTES;
  return Math.min(AVAILABILITY_MAX_MINUTES, stepped);
}

export function normalizeMinutesByDay(value: unknown): MinutesByDay {
  const raw = (value ?? {}) as Record<string, unknown>;
  const result: MinutesByDay = {};
  for (const day of WEEKDAY_SLUGS) {
    if (raw[day] == null) continue;
    result[day] = clampMinutes(raw[day]);
  }
  return result;
}

/** Alleen bekende weekdagen, elk één keer, in de volgorde van de week. */
export function normalizeStrengthDays(value: unknown): WeekdaySlug[] {
  const chosen = new Set(Array.isArray(value) ? value.map(String) : []);
  return WEEKDAY_SLUGS.filter((day) => chosen.has(day));
}

/** De aangevinkte krachtdagen uit een formulier (`strength_ma` t/m `strength_zo`). */
export function strengthDaysFromForm(formData: FormData): WeekdaySlug[] {
  return WEEKDAY_SLUGS.filter((day) => {
    const value = formData.get(`strength_${day}`);
    return value === "1" || value === "on" || value === "true";
  });
}

/** Uit het oude available_days: aangevinkt = beschikbaar zonder minutenlimiet. */
function fromAvailableDays(days: string[] | null | undefined): MinutesByDay {
  const available = new Set(days ?? []);
  const result: MinutesByDay = {};
  for (const day of WEEKDAY_SLUGS) {
    if (!available.has(day)) result[day] = 0;
  }
  return result;
}

/**
 * De beschikbaarheid die geldt voor een bepaalde week. `weekStart` mag elke dag
 * uit die week zijn; hij wordt naar de maandag getrokken.
 */
export async function loadAvailability(
  admin: Admin,
  profileId: string,
  weekStart: string | null,
): Promise<Availability> {
  const week = weekStart ? mondayKey(weekStart) : null;

  const { data: rows } = await admin
    .from("training_availability")
    .select("*")
    .eq("profile_id", profileId)
    .or(week ? `week_start.eq.${week},week_start.is.null` : "week_start.is.null");

  const forWeek = week ? (rows ?? []).find((row) => row.week_start === week) : undefined;
  if (forWeek) {
    return {
      weekStart: week,
      minutesByDay: normalizeMinutesByDay(forWeek.minutes_by_day),
      strengthDays: normalizeStrengthDays(forWeek.strength_days),
      source: "week",
    };
  }

  const fallback = (rows ?? []).find((row) => row.week_start == null);
  if (fallback) {
    return {
      weekStart: week,
      minutesByDay: normalizeMinutesByDay(fallback.minutes_by_day),
      strengthDays: normalizeStrengthDays(fallback.strength_days),
      source: "default",
    };
  }

  const { data: goal } = await admin
    .from("training_goals")
    .select("available_days")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return {
    weekStart: week,
    minutesByDay: fromAvailableDays(goal?.available_days as string[] | null),
    strengthDays: [],
    source: "goal",
  };
}

/**
 * Alle beschikbaarheid die in een planvenster geldt: elke week met een eigen rij
 * plus het standaardpatroon voor de rest.
 *
 * Deze functie bestond eerst niet, en dat was precies het probleem: de planner
 * kreeg via loadAvailability() alleen de week van vandaag mee en legde die over
 * elke week tot de doeldatum. Vulde een lid volgende week in, dan zag het schema
 * daar niets van terug.
 */
export async function loadAvailabilityRange(
  admin: Admin,
  profileId: string,
  from: string,
  to: string,
): Promise<AvailabilityPlan> {
  const firstWeek = mondayKey(from);
  const lastWeek = mondayKey(to);

  const { data: rows } = await admin
    .from("training_availability")
    .select("*")
    .eq("profile_id", profileId)
    .or(`and(week_start.gte.${firstWeek},week_start.lte.${lastWeek}),week_start.is.null`)
    .order("week_start", { ascending: true });

  const weeks: AvailabilityWeekMinutes[] = [];
  let fallback: MinutesByDay | null = null;
  let fallbackStrength: WeekdaySlug[] = [];

  for (const row of rows ?? []) {
    if (row.week_start == null) {
      fallback = normalizeMinutesByDay(row.minutes_by_day);
      fallbackStrength = normalizeStrengthDays(row.strength_days);
      continue;
    }
    // Ook hier filteren en niet alleen in de query: een week buiten het venster
    // hoort de planner niet te zien, wat de kolom ook teruggeeft.
    const week = String(row.week_start).slice(0, 10);
    if (week < firstWeek || week > lastWeek) continue;
    weeks.push({
      weekStart: week,
      minutesByDay: normalizeMinutesByDay(row.minutes_by_day),
      strengthDays: normalizeStrengthDays(row.strength_days),
    });
  }

  weeks.sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  return { default: fallback, defaultStrengthDays: fallbackStrength, weeks };
}

/**
 * Beschikbaarheid in de vorm die de AI-prompt verwacht, voor het hele bereik dat
 * gepland wordt. Heeft het lid niets ingevuld — geen weekrij en geen standaard —
 * dan geven we niets mee: dan geldt het oude available_days, dat zit al in
 * goal.availableDays, en als minutenlijst zou het een harde limiet worden.
 */
export async function availabilityForAi(
  admin: Admin,
  profileId: string,
  from: string,
  to: string,
) {
  const plan = await loadAvailabilityRange(admin, profileId, from, to).catch(() => null);
  if (!plan) return null;
  if (!plan.default && plan.weeks.length === 0) return null;
  return {
    default: (plan.default ?? null) as Record<string, number> | null,
    weeks: plan.weeks.map((week) => ({
      weekStart: week.weekStart,
      minutesByDay: week.minutesByDay as Record<string, number>,
    })),
    strengthDays: strengthDatesInRange(plan, from, to),
  };
}

/**
 * De datums in het bereik waarop het lid krachttraining doet: de krachtdagen
 * van de eigen rij van die week, anders die van de standaard. Een week met een
 * eigen rij volgt alleen die rij, ook als daar geen krachtdag in staat.
 */
export function strengthDatesInRange(plan: AvailabilityPlan, from: string, to: string): string[] {
  const dates: string[] = [];
  for (let day = from; day <= to; day = shiftDay(day, 1)) {
    const week = plan.weeks.find((row) => row.weekStart === mondayKey(day));
    const days = week ? (week.strengthDays ?? []) : (plan.defaultStrengthDays ?? []);
    if (days.includes(weekdayOf(day))) dates.push(day);
  }
  return dates;
}

function shiftDay(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * De minuten die op een dag beschikbaar zijn: de eigen rij van die week, anders
 * de standaard. null betekent dat er geen grens bekend is.
 */
export function minutesForDate(plan: AvailabilityPlan, dayKey: string): number | null {
  const week = plan.weeks.find((row) => row.weekStart === mondayKey(dayKey));
  const byDay = week?.minutesByDay ?? plan.default;
  const value = byDay?.[weekdayOf(dayKey)];
  return value == null ? null : value;
}

/**
 * Dagen waar de AI niets meer bij zet, ook als hij het voorstelt:
 * - een dag met een test. Die gaat als vast blok mee in de input, maar de AI zette
 *   er soms toch een training naast.
 * - een dag waarvan het lid een training heeft geschrapt (status 'skipped'). Zonder
 *   deze regel vulde de volgende herziening die dag gewoon weer.
 */
export function dropWorkoutsOnBlockedDays<T extends { date: string }>(
  workouts: T[],
  blockedDays: ReadonlySet<string>,
): T[] {
  return workouts.filter((workout) => !blockedDays.has(workout.date));
}

/**
 * Wat er in een bereik vastligt: ritten die het lid zelf heeft ingepland,
 * clubevents die het heeft toegezegd en ingeplande tests. De planner mag ze niet
 * vervangen of verplaatsen, alleen de rest eromheen zetten.
 *
 * Een test uit de workout-bibliotheek draagt origin 'ai'; die telt via
 * test_type toch mee. Voorheen zag de planner zo'n test niet en zette hij er
 * gewoon een training naast.
 */
export async function loadFixedWorkouts(
  admin: Admin,
  profileId: string,
  from: string,
  to: string,
) {
  const { data } = await admin
    .from("training_workouts")
    .select("scheduled_at, title, duration_minutes, intensity, origin, test_type")
    .eq("profile_id", profileId)
    .or("origin.in.(member,event),test_type.not.is.null")
    .eq("status", "planned")
    .is("superseded_at", null)
    .gte("scheduled_at", `${from}T00:00:00`)
    .lte("scheduled_at", `${to}T23:59:59`)
    .order("scheduled_at", { ascending: true });

  return (data ?? []).map((workout) => ({
    date: String(workout.scheduled_at).slice(0, 10),
    title: workout.title as string,
    durationMinutes: Number(workout.duration_minutes ?? 0),
    intensity: workout.intensity as string,
    kind: workout.test_type
      ? ("ftp_test" as const)
      : workout.origin === "event"
        ? ("clubevent" as const)
        : ("eigen_rit" as const),
  }));
}

/**
 * De duur die het lid per dag zelf koos ("Duur aanpassen"). Geen vaste
 * afspraak: de planner mag de training van die dag vervangen, maar houdt de
 * duur aan. insertPlanWorkouts() dwingt dat daarna ook af.
 */
export async function loadDurationWishes(
  admin: Admin,
  profileId: string,
  from: string,
  to: string,
) {
  const { data } = await admin
    .from("training_workouts")
    .select("scheduled_at, member_duration_minutes")
    .eq("profile_id", profileId)
    .eq("status", "planned")
    .is("superseded_at", null)
    .not("member_duration_minutes", "is", null)
    .gte("scheduled_at", `${from}T00:00:00`)
    .lte("scheduled_at", `${to}T23:59:59`)
    .order("scheduled_at", { ascending: true });

  return (data ?? []).map((workout) => ({
    date: String(workout.scheduled_at).slice(0, 10),
    durationMinutes: Number(workout.member_duration_minutes),
  }));
}
