// Het voorprogramma van een stream bij een ladderrace of onderlinge wedstrijd
// (eigenaar 2026-12-08). Puur: geen I/O; preshow-load.ts laadt.
//
// Eerst de thumbnail met de aftelklok. Vanaf vijf minuten voor de start een
// reeks die in een lus herhaalt tot één minuut voor de start (eigenaar: "tot 1
// minuut voor de start blijft herhalen in een loop"): de loting (als die er
// is), dan elke renner met foto en vermogen, dan de verwachte uitslag. Daarna
// het gewone kader. Alles volgt de klok, want de overlay ververst elke 15
// seconden en moet daarna op hetzelfde punt verder.

import type { DrawPower, DrawTeam } from "@/lib/team-draw/draw";

export type PreshowRider = {
  key: string;
  name: string;
  team: DrawTeam;
  zmap: number | null;
  /** Foto of kopman; null: initialen. */
  avatar: string | null;
  power: DrawPower | null;
  /** Pot van de loting; null zonder loting. */
  pot: number | null;
};

export type PreshowForecastRow = { key: string; name: string; team: DrawTeam; place: number; points: number };

export type PreshowForecast = {
  rows: PreshowForecastRow[];
  points: Record<DrawTeam, number>;
  /** Verwachte winnaar; null bij gelijke stand. */
  winner: DrawTeam | null;
};

export type Preshow = {
  startAt: number;
  teamA: string;
  teamB: string;
  /** "Friendly" of "Club Ladder". */
  label: string;
  /** Speel de loting af: alleen bij een onderlinge wedstrijd met geloot teams. */
  draw: boolean;
  /** In potvolgorde bij een loting, anders per team op sterkte. */
  riders: PreshowRider[];
  forecast: PreshowForecast | null;
  thumbnail: string;
};

/** Vanaf hier de reeks, tot UNTIL_MS voor de start. */
export const PRESHOW_LOOP_MS = 5 * 60 * 1000;
export const PRESHOW_UNTIL_MS = 60 * 1000;
/** Eerder dan dit voor de start geen voorprogramma (de stream begint op tien minuten). */
export const PRESHOW_FROM_MS = 60 * 60 * 1000;

/** Duur van de delen van de reeks. */
export const DRAW_INTRO_MS = 3000;
export const DRAW_POT_MS = 5500;
export const DRAW_FINAL_MS = 8000;
export const RIDERS_INTRO_MS = 3500;
export const RIDER_MS = 6500;
export const FORECAST_MS = 15000;

/** Steeds trager wisselen, zoals de show op de lotingpagina; samen ruim twee seconden. */
const SHUFFLE_STEPS = [110, 110, 120, 130, 150, 170, 200, 240, 290, 350, 430];
const SHUFFLE_END = SHUFFLE_STEPS.reduce((sum, step) => sum + step, 0);
/** Na het landen schuiven de renners naar hun team. */
export const POT_LAND_MS = SHUFFLE_END + 250;
export const POT_SETTLE_MS = POT_LAND_MS + 1400;

export type PreshowPart = "draw" | "riders" | "forecast";
export type PreshowSegment = { part: PreshowPart; ms: number };

export function preshowSegments(input: { pots: number; riders: number; forecast: boolean }): PreshowSegment[] {
  const segments: PreshowSegment[] = [];
  if (input.pots > 0) segments.push({ part: "draw", ms: DRAW_INTRO_MS + input.pots * DRAW_POT_MS + DRAW_FINAL_MS });
  if (input.riders > 0) segments.push({ part: "riders", ms: RIDERS_INTRO_MS + input.riders * RIDER_MS });
  if (input.forecast) segments.push({ part: "forecast", ms: FORECAST_MS });
  return segments;
}

export type PreshowFrame =
  | { part: "thumbnail"; untilLoop: number }
  | { part: PreshowPart; at: number; ms: number; untilStart: number };

/**
 * Wat er op `now` te zien is; null: het gewone kader. Elke lus begint op een
 * vast punt na het begin van de reeks, dus een herlaadbeurt valt er precies in.
 */
export function preshowFrame(startAt: number, now: number, segments: PreshowSegment[]): PreshowFrame | null {
  const untilStart = startAt - now;
  if (untilStart > PRESHOW_FROM_MS || untilStart <= PRESHOW_UNTIL_MS) return null;
  if (untilStart > PRESHOW_LOOP_MS || segments.length === 0) return { part: "thumbnail", untilLoop: untilStart - PRESHOW_LOOP_MS };
  const cycle = segments.reduce((sum, segment) => sum + segment.ms, 0);
  let at = (PRESHOW_LOOP_MS - untilStart) % cycle;
  for (const segment of segments) {
    if (at < segment.ms) return { part: segment.part, at, ms: segment.ms, untilStart };
    at -= segment.ms;
  }
  return null;
}

export type DrawFrame =
  | { stage: "intro" }
  | {
      stage: "pot";
      /** Index van de pot die nu getrokken wordt. */
      index: number;
      /** Kaarten wisselen, geland, of al bij hun team. */
      step: "shuffle" | "land" | "settled";
      /** De eerste kaart staat rechts (team b). */
      flip: boolean;
      /** Zoveel potten staan al in de teams. */
      revealed: number;
    }
  | { stage: "final"; revealed: number };

/** De loting op tijd `at` in zijn deel; `firstToB` per pot: de sterkste ging naar team b. */
export function drawFrame(at: number, firstToB: boolean[]): DrawFrame {
  const pots = firstToB.length;
  if (at < DRAW_INTRO_MS) return { stage: "intro" };
  const t = at - DRAW_INTRO_MS;
  const index = Math.floor(t / DRAW_POT_MS);
  if (index >= pots) return { stage: "final", revealed: pots };
  const inPot = t - index * DRAW_POT_MS;
  if (inPot < POT_LAND_MS) {
    let passed = 0;
    let sum = 0;
    for (const step of SHUFFLE_STEPS) {
      sum += step;
      if (inPot >= sum) passed += 1;
    }
    return { stage: "pot", index, step: "shuffle", flip: passed % 2 === 1, revealed: index };
  }
  const settled = inPot >= POT_SETTLE_MS;
  return { stage: "pot", index, step: settled ? "settled" : "land", flip: firstToB[index], revealed: settled ? index + 1 : index };
}

/**
 * Verwachte uitslag: op sterkte (op dit parcours), punten per plek. Zonder
 * sterkte achteraan en zonder punten, zoals in het racebriefje van de ladder.
 */
export function preshowForecast(
  riders: Array<Pick<PreshowRider, "key" | "name" | "team">>,
  ratings: Map<string, number | null>,
  points: readonly number[],
): PreshowForecast | null {
  const rated = riders.filter((rider) => ratings.get(rider.key) != null);
  if (rated.length < 2) return null;
  const sorted = [...riders].sort((a, b) => {
    const ra = ratings.get(a.key) ?? null;
    const rb = ratings.get(b.key) ?? null;
    if (ra === null && rb === null) return a.name.localeCompare(b.name, "nl");
    if (ra === null) return 1;
    if (rb === null) return -1;
    return rb - ra;
  });
  const total: Record<DrawTeam, number> = { a: 0, b: 0 };
  const rows = sorted.map((rider, index) => {
    const value = ratings.get(rider.key) == null ? 0 : (points[index] ?? 0);
    total[rider.team] += value;
    return { key: rider.key, name: rider.name, team: rider.team, place: index + 1, points: value };
  });
  return { rows, points: total, winner: total.a === total.b ? null : total.a > total.b ? "a" : "b" };
}

/** "4:05" */
export function clockLabel(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
