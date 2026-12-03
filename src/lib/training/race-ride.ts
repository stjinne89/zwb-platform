// Welke rit is de race? Gedeeld door de koppeling vanuit de training
// (compliance.ts) en die vanuit de rit (strava-summary.ts).
//
// Waarom (2026-12-03): wie in Zwift warming-up, race en cooling-down als drie
// losse ritten rijdt, kreeg de warming-up aan het raceblok. De koppeling keek
// alleen naar de dag en de duur, en de training van 09:00 mocht als eerste
// kiezen: bij Femke pakte "Openers 45 min" de ZRL-race van 47 minuten, en het
// raceblok kreeg de warming-up van 14 minuten. Een rit draagt in de naam meestal
// wel wat hij was: "Zwift - Race: …", of de titel van het blok als het lid de
// workout uit het schema in Zwift reed ("ZWBeter Worden - Club Ladder: …").

/**
 * Een rit zonder race-naam telt alleen als race als hij zo dicht bij de
 * geplande start begint.
 */
export const RACE_START_WINDOW_HOURS = 3;

/** Een rit die zo kort voor of na de race ligt, hoort bij die race. */
export const RACE_ADJACENT_MINUTES = 30;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Zwift noemt een race "Race: …"; ook "Racing" en "ZRL" tellen. */
const RACE_WORD = /\b(race|racing|zrl|wedstrijd)\b/;

/**
 * Hoe sterk wijst de naam van de rit op dit raceblok? 2: de bloktitel staat in de
 * ritnaam. 1: de rit heet een race. 0: niets in de naam.
 */
export function raceNameScore(rideName: string | null | undefined, workoutTitle: string | null | undefined): number {
  const name = normalize(rideName ?? "");
  if (!name) return 0;
  const title = normalize(workoutTitle ?? "");
  if (title.length >= 6 && name.includes(title)) return 2;
  return RACE_WORD.test(name) ? 1 : 0;
}

export function isRaceWorkout(workout: { intensity?: string | null }): boolean {
  return workout.intensity === "race";
}

type TimedRide = { start_date: string; moving_time_seconds: number | null };

function span(ride: TimedRide): [number, number] {
  const start = Date.parse(ride.start_date);
  return [start, start + (ride.moving_time_seconds ?? 0) * 1000];
}

/**
 * Ligt deze rit vlak voor of na de race (warming-up of cooling-down)? Zo'n rit
 * hoort bij de race en mag niet de training van die dag zijn.
 */
export function isRaceAdjacent(ride: TimedRide, race: TimedRide): boolean {
  const [rideStart, rideEnd] = span(ride);
  const [raceStart, raceEnd] = span(race);
  if (!Number.isFinite(rideStart) || !Number.isFinite(raceStart)) return false;
  const margin = RACE_ADJACENT_MINUTES * 60_000;
  const before = rideEnd <= raceStart + 60_000 && raceStart - rideEnd <= margin;
  const after = rideStart >= raceEnd - 60_000 && rideStart - raceEnd <= margin;
  return before || after;
}
