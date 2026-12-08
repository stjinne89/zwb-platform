// Het deterministische pacingvoorstel.
//
// Twee rollen. Het is het vertrekpunt dat de AI meekrijgt — een model dat met
// een leeg vel begint, verzint een verdeling; een model dat een doorgerekend
// voorstel ziet, verbetert het. En het is de terugval: faalt de generatie of
// staat AI uit, dan is er nog steeds een plan in plaats van een leeg scherm.
//
// De redenering is bewust simpel en navolgbaar: kies een basisintensiteit die
// bij de verwachte duur past, leg daar een opslag op de klimmen bovenop naar
// gelang hun lengte en steilte en het type renner, en laat rebalancePlan het
// resultaat terugschalen tot de anaerobe reserve het houdt.

import type { RiderType } from "@/lib/teams/power-profile";
import type { CpModel, CurvePoint } from "@/lib/pacing/cp";
import type { DurabilityModel } from "@/lib/pacing/durability";
import { segmentEndKms, type PacingAccent, type PacingRoute } from "@/lib/pacing/route-profile";
import type { RidePhysics } from "@/lib/pacing/zwift-setup";
import {
  clampPlan,
  evaluatePlan,
  imposeFixedPieces,
  isFixedPiece,
  RACE_RESERVE_FRACTION,
  rebalancePlan,
  type EvaluateOptions,
  type PlanEffort,
  type PlanEvaluation,
  type PlanSegment,
  type RebalanceResult,
} from "@/lib/pacing/plan";

/**
 * Welk deel van CP een renner over een hele rit volhoudt, naar duur. Boven het
 * uur zakt dat snel; daaronder nadert het CP zelf. Ankerpunten, daartussen
 * lineair over de logaritme van de duur.
 */
const DURATION_ANCHORS: Array<{ seconds: number; fraction: number }> = [
  { seconds: 20 * 60, fraction: 0.98 },
  { seconds: 60 * 60, fraction: 0.9 },
  { seconds: 2 * 3600, fraction: 0.82 },
  { seconds: 3 * 3600, fraction: 0.76 },
  { seconds: 5 * 3600, fraction: 0.68 },
  { seconds: 8 * 3600, fraction: 0.6 },
];

export function durationIntensityFraction(seconds: number): number {
  const first = DURATION_ANCHORS[0];
  const last = DURATION_ANCHORS[DURATION_ANCHORS.length - 1];
  if (seconds <= first.seconds) return first.fraction;
  if (seconds >= last.seconds) return last.fraction;

  for (let i = 1; i < DURATION_ANCHORS.length; i++) {
    const a = DURATION_ANCHORS[i - 1];
    const b = DURATION_ANCHORS[i];
    if (seconds <= b.seconds) {
      const t =
        (Math.log(seconds) - Math.log(a.seconds)) /
        (Math.log(b.seconds) - Math.log(a.seconds));
      return a.fraction + (b.fraction - a.fraction) * t;
    }
  }
  return last.fraction;
}

/**
 * Opslag op een klim, als factor op de basisintensiteit. Een korte steile klim
 * mag harder dan een lange; op een lange klim is een opslag juist een manier om
 * jezelf op te blazen.
 */
function climbBoost(accent: PacingAccent, riderType: RiderType): number {
  const lengthKm = Math.max(0.1, accent.endKm - accent.startKm);
  const gradientPct = accent.avgGradient * 100;

  // Basis: hoe korter, hoe meer ruimte. 1 km → +18 %, 5 km → +8 %, 15 km → +3 %.
  let boost = 0.03 + 0.15 / Math.max(1, lengthKm);
  // Steilte telt mee: onder de 3 % is het geen klim maar een valse vlakte.
  if (gradientPct < 3) boost *= 0.5;
  else if (gradientPct > 8) boost *= 1.2;

  // Rennerstype: een klimmer wint hier, een tijdrijder juist niet.
  const typeFactor: Partial<Record<RiderType, number>> = {
    climber: 1.3,
    puncher: 1.2,
    sprinter: 0.8,
    tter: 0.7,
  };
  boost *= typeFactor[riderType] ?? 1;

  return Math.min(0.3, boost);
}

/** Op een sprintsegment gaat het om een korte piek, niet om een tempo. */
function sprintBoost(riderType: RiderType): number {
  const typeFactor: Partial<Record<RiderType, number>> = {
    sprinter: 1.4,
    puncher: 1.2,
    climber: 0.8,
    tter: 0.9,
  };
  return Math.min(0.45, 0.25 * (typeFactor[riderType] ?? 1));
}

export function effortFor(wkg: number, cpWkg: number): PlanEffort {
  const ratio = cpWkg > 0 ? wkg / cpWkg : 0;
  if (ratio < 0.62) return "rustig";
  if (ratio < 0.8) return "duur";
  if (ratio < 0.94) return "tempo";
  if (ratio <= 1.03) return "drempel";
  return "vol";
}

/**
 * Hoe lang een stuk hoogstens mag zijn voordat het wordt opgeknipt. Zonder deze
 * grens levert een route met één genoemde klim precies drie stukken op, en dan
 * valt er niets te doseren: het hele vlakke deel zit op één schuifregelaar.
 *
 * Een klim wordt anders opgeknipt dan een vlak stuk. Een vlak stuk in gelijke
 * delen is prima: elke plek is even goed om iets bij te schuiven. Een klim in
 * zeven gelijke delen met zeven keer hetzelfde doel zegt niets; die krijgt
 * hoogstens drie delen, elk met een eigen rol (begin, midden, slot).
 */
const MAX_FLAT_PART_KM = 8;
const CLIMB_PART_KM = 5;
const MAX_CLIMB_PARTS = 3;
/** Onder deze lengte heeft opknippen geen zin meer. */
const MIN_PART_KM = 1.5;
/** Bovengrens op het totaal; meer dan dit onthoudt niemand, en de AI mag er 30. */
const MAX_PARTS = 24;

type ClimbRole = "begin" | "midden" | "slot";

/** Per rol een factor op het klimdoel: rustig in, iets erbij op het slot. */
const CLIMB_ROLE_FACTOR: Record<ClimbRole, number> = {
  begin: 0.96,
  midden: 1,
  slot: 1.04,
};

const CLIMB_ROLE_TEXT: Record<ClimbRole, string> = {
  begin: "Begin inhouden, de klim is nog lang.",
  midden: "Gelijkmatig doorrijden.",
  slot: "Op het slot mag er iets bij.",
};

type Part = { startKm: number; endKm: number; accent: PacingAccent | null };

/** Knipt een stuk in `pieces` gelijke delen. */
function chopInto(
  startKm: number,
  endKm: number,
  pieces: number,
): Array<{ startKm: number; endKm: number }> {
  const step = (endKm - startKm) / pieces;
  return Array.from({ length: pieces }, (_, index) => ({
    startKm: startKm + index * step,
    endKm: index === pieces - 1 ? endKm : startKm + (index + 1) * step,
  }));
}

function flatPieces(startKm: number, endKm: number) {
  const lengthKm = endKm - startKm;
  if (lengthKm <= MAX_FLAT_PART_KM || lengthKm < MIN_PART_KM * 2) {
    return [{ startKm, endKm }];
  }
  return chopInto(startKm, endKm, Math.ceil(lengthKm / MAX_FLAT_PART_KM));
}

function climbPieces(startKm: number, endKm: number) {
  const lengthKm = endKm - startKm;
  if (lengthKm < MIN_PART_KM * 2) return [{ startKm, endKm }];
  const pieces = Math.min(MAX_CLIMB_PARTS, Math.ceil(lengthKm / CLIMB_PART_KM));
  return chopInto(startKm, endKm, pieces);
}

/**
 * Het buurpaar dat samen het kortst is en aan `canMerge` voldoet. Steeds het
 * kortste paar samenvoegen spreidt het uitdunnen over de route; het eerste paar
 * nemen smeedde hele stukken vlak aaneen tot één regel van 48 km.
 */
function shortestPair(parts: Part[], canMerge: (a: Part, b: Part) => boolean): number {
  let best = -1;
  let bestKm = Infinity;
  for (let i = 0; i + 1 < parts.length; i++) {
    if (!canMerge(parts[i], parts[i + 1])) continue;
    const km = parts[i + 1].endKm - parts[i].startKm;
    if (km < bestKm) {
      best = i;
      bestKm = km;
    }
  }
  return best;
}

/**
 * Verdeelt de route in stukken: elk accent apart, en het stuk ertussen als
 * "tussenstuk". Lange stukken worden opgeknipt, zodat er genoeg plekken zijn om
 * een accent te leggen zonder dat de lijst onleesbaar wordt.
 */
function splitIntoSegments(route: PacingRoute): Part[] {
  const parts: Part[] = [];
  const accents = [...route.accents].sort((a, b) => a.startKm - b.startKm);

  let cursor = 0;
  for (const accent of accents) {
    const start = Math.max(cursor, accent.startKm);
    const end = Math.min(route.totalKm, accent.endKm);
    if (end <= start) continue;
    if (start > cursor + 0.2) {
      for (const piece of flatPieces(cursor, start)) {
        parts.push({ ...piece, accent: null });
      }
    }
    const pieces = accent.kind === "climb" ? climbPieces(start, end) : [{ startKm: start, endKm: end }];
    for (const piece of pieces) {
      parts.push({ ...piece, accent });
    }
    cursor = end;
  }
  if (route.totalKm > cursor + 0.2) {
    for (const piece of flatPieces(cursor, route.totalKm)) {
      parts.push({ ...piece, accent: null });
    }
  }
  if (parts.length === 0) {
    for (const piece of flatPieces(0, route.totalKm)) {
      parts.push({ ...piece, accent: null });
    }
  }

  // Te veel stukken: eerst vlakke buren samenvoegen, daarna delen van dezelfde
  // klim. Een accent zelf verdwijnt nooit, dat is juist de reden voor de lijst.
  while (parts.length > MAX_PARTS) {
    let index = shortestPair(parts, (a, b) => !a.accent && !b.accent);
    if (index === -1) {
      index = shortestPair(parts, (a, b) => a.accent !== null && a.accent === b.accent);
    }
    if (index === -1) break;
    parts.splice(index, 2, {
      startKm: parts[index].startKm,
      endKm: parts[index + 1].endKm,
      accent: parts[index].accent,
    });
  }

  return parts;
}

/** De rol van een klimdeel, of null als de klim uit één stuk bestaat. */
function climbRole(parts: Part[], index: number): ClimbRole | null {
  const accent = parts[index].accent;
  if (!accent) return null;
  const siblings = parts.filter((part) => part.accent === accent);
  if (siblings.length < 2) return null;
  const position = siblings.indexOf(parts[index]);
  if (position === 0) return "begin";
  if (position === siblings.length - 1) return "slot";
  return "midden";
}

export type BaselineInput = {
  route: PacingRoute;
  model: CpModel;
  riderType?: RiderType;
  curve?: CurvePoint[] | null;
  /** Duurzaamheidsmodel, als het lid vermoeidheidscurves heeft. */
  durability?: DurabilityModel | null;
  /** Zwift: format, fiets en slipstream; zie zwift-setup.ts. */
  ride?: RidePhysics | null;
  /** Buiten in een groep; zie EvaluateOptions.cdaFactor. */
  cdaFactor?: number;
  /** De FTP van het lid; zie FTP_FLOOR_MAX_SECONDS. */
  ftpWatts?: number | null;
};

/**
 * Bij een tijdrit tot zo lang zakt het gemiddelde van het voorstel niet onder
 * de FTP, als CP uit die FTP komt.
 *
 * DURATION_ANCHORS gaan ervan uit dat CP boven het uurvermogen ligt, zoals bij
 * een CP uit intervals.icu of uit de vermogenscurve (2 tot 20 minuten). Komt CP
 * uit de FTP, dan is CP al ongeveer het uurvermogen en trekt de tabel er nog
 * eens 2 tot 10 % af. Bij een lid op de Race of Truth van 2026-12-08 werd het
 * zo 259 W over 34 minuten bij FTP 270 W, met de reserve onaangeroerd. Een
 * tijdrit tot een uur gaat dus minstens op FTP (besluit eigenaar 2026-12-08).
 * Bewust niet: de tabel zelf ophogen bij CP uit FTP; dat gaf voor dat lid
 * ~290 W, ruim boven zijn beste 20 minuten.
 */
export const FTP_FLOOR_MAX_SECONDS = 3600;

/**
 * Bouwt een voorstel en rekent het meteen door. De basisintensiteit hangt van
 * de duur af, maar de duur van de intensiteit — dus schatten we eerst op CP en
 * corrigeren daarna één keer met de gevonden duur. Verder itereren voegt niets
 * toe: het verschil zit in de derde decimaal.
 */
export function buildBaselinePlan(input: BaselineInput): RebalanceResult {
  const { route, model } = input;
  const riderType = input.riderType ?? "allrounder";
  const cpWkg = model.cpWatts / model.weightKg;
  const parts = splitIntoSegments(route);

  const draft = (fraction: number): PlanSegment[] =>
    imposeFixedPieces(draftParts(fraction), route, model, input.ride);

  const draftParts = (fraction: number): PlanSegment[] =>
    parts.map((part, index) => {
      const accent = part.accent;
      const boost = accent
        ? accent.kind === "sprint"
          ? sprintBoost(riderType)
          : climbBoost(accent, riderType)
        : 0;
      const role = climbRole(parts, index);
      // Tussen de accenten iets onder de basis: daar valt tijd te sparen zonder
      // dat het veel kost.
      const factor = accent
        ? fraction * (1 + boost) * (role ? CLIMB_ROLE_FACTOR[role] : 1)
        : fraction * 0.97;
      const wkg = Math.round(cpWkg * factor * 100) / 100;

      const climbText = accent
        ? `Klim van ${(accent.endKm - accent.startKm).toFixed(1)} km à ${(accent.avgGradient * 100).toFixed(1)}%.`
        : "";

      return {
        startKm: part.startKm,
        endKm: part.endKm,
        targetWkg: wkg,
        label: accent
          ? role
            ? `${accent.name} (${role})`
            : accent.name
          : partLabel(index, parts.length),
        effort: effortFor(wkg, cpWkg),
        accentId: accent?.id ?? null,
        rationale: accent
          ? accent.kind === "sprint"
            ? "Korte piek op een sprintsegment."
            : role
              ? `${climbText} ${CLIMB_ROLE_TEXT[role]}`
              : climbText
          : "Tussenstuk: tempo houden, niets forceren.",
      };
    });

  // Eerste schatting op CP-tempo om de duur te leren kennen.
  const options = {
    durability: input.durability ?? null,
    ride: input.ride ?? null,
    cdaFactor: input.cdaFactor,
  };
  const probe = evaluatePlan(draft(1), route, model, options);
  let fraction = durationIntensityFraction(probe.totalSeconds);

  // Tijdrit met CP uit de FTP: het gemiddelde niet onder de FTP. Twee keer
  // bijstellen, want sneller rijden verschuift de tijd per stuk.
  const ftp = input.ftpWatts && input.ftpWatts > 0 ? input.ftpWatts : null;
  if (ftp && input.ride?.format === "tt" && model.source === "ftp") {
    for (let step = 0; step < 2; step++) {
      const current = evaluatePlan(draft(fraction), route, model, options);
      if (current.totalSeconds > FTP_FLOOR_MAX_SECONDS || current.avgWatts >= ftp) break;
      fraction *= ftp / Math.max(1, current.avgWatts);
    }
  }

  const balanced = rebalancePlan(draft(fraction), route, model, input.curve, options);
  return input.ride?.format === "race"
    ? fillRaceAccents(balanced, route, model, input.curve, options)
    : balanced;
}

/** Tot hier mag een wedstrijdplan de reserve vóór de finale gebruiken. */
export const RACE_FILL_DRAW_PCT = (1 - RACE_RESERVE_FRACTION) * 100;
const FILL_MAX_FACTOR = 1.5;
const FILL_STEPS = 8;
/** Minder opslag dan dit is afronding, geen andere verdeling. */
const FILL_MIN_FACTOR = 1.01;

/**
 * Hoe diep de reserve zakt vóór de finale. Met een sprint is dat tot het begin
 * van de sprint, want daar mag hij op; zonder sprint (finish op een klim) over
 * de hele rit.
 */
export function drawBeforeFinalePct(
  evaluation: PlanEvaluation,
  plan: PlanSegment[],
  route: PacingRoute,
  wPrimeJoules: number,
): number {
  const sprint = plan.find((piece) => piece.kind === "sprint");
  if (!sprint || wPrimeJoules <= 0) return evaluation.deepestDrawPct;
  const endKms = segmentEndKms(route.segments);
  let lowest = wPrimeJoules;
  evaluation.wPrime.balanceBySegment.forEach((balance, index) => {
    if (endKms[index] <= sprint.startKm + 1e-9) lowest = Math.min(lowest, balance);
  });
  return ((wPrimeJoules - lowest) / wPrimeJoules) * 100;
}

/**
 * Een Zwift-wedstrijd: hoog de accenten op tot de reserve vóór de finale op
 * RACE_FILL_DRAW_PCT zakt. rebalancePlan schaalt alleen terug; zonder deze stap
 * hield 17 van de 42 wedstrijdplannen meer dan 40 % reserve over (ZRL R2 W2,
 * 2026-11-25). Alleen het basisvoorstel: een eigen of AI-verdeling blijft van
 * het lid of de AI. Tussenstukken blijven staan; in de groep bepaalt de groep
 * daar het tempo.
 */
export function fillRaceAccents(
  base: RebalanceResult,
  route: PacingRoute,
  model: CpModel,
  curve: CurvePoint[] | null | undefined,
  options: EvaluateOptions,
): RebalanceResult {
  const fits = (result: RebalanceResult) =>
    result.evaluation.feasible &&
    drawBeforeFinalePct(result.evaluation, result.plan, route, model.wPrimeJoules) <= RACE_FILL_DRAW_PCT;
  if (!fits(base) || !base.plan.some((piece) => piece.accentId && !isFixedPiece(piece))) return base;

  // Een opslag past als rebalancePlan de stukken niet hoeft terug te schalen.
  // Laat hem dat wel doen, dan schiet hij in stappen van 15 % van het overschot
  // te ver door, en is "meer opslag" niet meer "diepere reserve".
  const scaled = (factor: number): RebalanceResult | null => {
    const plan = base.plan.map((piece) =>
      piece.accentId && !isFixedPiece(piece)
        ? { ...piece, targetWkg: Math.round(piece.targetWkg * factor * 100) / 100 }
        : piece,
    );
    const clamped = clampPlan(plan, route, model, curve, options).plan;
    const result = rebalancePlan(plan, route, model, curve, options);
    const trimmed = result.plan.some(
      (piece, index) => !isFixedPiece(piece) && piece.targetWkg < clamped[index].targetWkg - 1e-9,
    );
    return trimmed ? null : result;
  };

  // Meer opslag trekt de reserve dieper; zoek de grootste die nog past.
  let low = 1;
  let best: RebalanceResult | null = null;
  let high = FILL_MAX_FACTOR;
  for (let step = 0; step < FILL_STEPS; step++) {
    const factor = (low + high) / 2;
    const result = scaled(factor);
    if (result && fits(result)) {
      low = factor;
      best = result;
    } else {
      high = factor;
    }
  }
  if (!best || low < FILL_MIN_FACTOR) return base;

  const cpWkg = model.cpWatts / model.weightKg;
  const plan = best.plan.map((piece) =>
    piece.accentId && !isFixedPiece(piece) ? { ...piece, effort: effortFor(piece.targetWkg, cpWkg) } : piece,
  );
  return {
    ...best,
    plan,
    clampNotes: base.clampNotes,
    adjustments: [
      ...base.adjustments.filter((line) => !line.startsWith("De pieken zijn teruggeschaald")),
      `De klimmen zijn opgehoogd tot je ${Math.round(RACE_RESERVE_FRACTION * 100)} % reserve overhoudt voor de finale.`,
    ],
  };
}

function partLabel(index: number, total: number): string {
  if (index === 0) return "Start";
  if (index === total - 1) return "Naar de finish";
  return `Tussenstuk ${index}`;
}
