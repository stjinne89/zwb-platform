// Het pacingplan als persoonlijk racebriefje (tab "Mijn plan" op de racebriefing).
//
// Puur: uit het opgeslagen plan, zonder opnieuw door te rekenen. De stukken zijn
// die van de planner, in dezelfde volgorde en met dezelfde namen; duur en
// doorkomst van een klim of sprint komen uit `summary.accents`, zoals het plan
// ze bewaarde. Zo staat op het briefje precies wat het lid in de planner zag.

import { effortFor } from "@/lib/pacing/baseline";
import type { PlanEffort, PlanSegment } from "@/lib/pacing/plan";
import type { StoredPlan } from "@/lib/pacing/store";
import type { PowerupId, RaceFormat, RidePosition } from "@/lib/pacing/zwift-setup";
import type { SketchMark } from "@/lib/race-briefing/sheet";

export const EFFORT_LABELS: Record<PlanEffort, string> = {
  rustig: "Rustig",
  duur: "Duur",
  tempo: "Tempo",
  drempel: "Drempel",
  vol: "Vol",
};

/** Bij een tijdrit start je hooguit zoveel boven je gemiddelde (prompt.ts). */
export const TT_START_MARGIN = 0.05;

export type PacingSheetRow = {
  label: string;
  startKm: number;
  endKm: number;
  kind: PlanSegment["kind"] | null;
  targetWkg: number;
  watts: number;
  effort: string;
  /** Klim of sprint: hoe lang en wanneer je er bent, in seconden vanaf de start. */
  durationS: number | null;
  arrivalS: number | null;
  /** Alleen in een wedstrijd: in de groep of alleen. */
  position: RidePosition | null;
  powerup: PowerupId | null;
  rationale: string | null;
};

export type PacingSheet = {
  format: RaceFormat | null;
  rows: PacingSheetRow[];
  marks: SketchMark[];
  strategy: string | null;
  risks: string[];
  avgWatts: number | null;
  avgWkg: number | null;
  totalSeconds: number | null;
  /** Tijdrit: niet harder wegrijden dan dit. */
  startCapWatts: number | null;
  bike: { frame: string | null; wheels: string | null } | null;
};

const nl1 = new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 1 });

/** "282 W"; uitrollen als "rol". */
function markText(row: PacingSheetRow): string {
  if (row.kind === "descent" && row.targetWkg === 0) return "rol";
  if (row.kind === "neutral") return "neutraal";
  return `${row.watts} W`;
}

function markStyle(row: PacingSheetRow, accentKinds: Map<string, string>, accentId: string | null): SketchMark["style"] {
  if (row.kind === "sprint") return "sprint";
  const accent = accentId ? accentKinds.get(accentId) : null;
  if (accent === "sprint") return "sprint";
  if (accent === "climb") return "markeer";
  return "label";
}

export function buildPacingSheet(
  plan: Pick<StoredPlan, "segments" | "summary" | "assumptions">,
  fallbackWeightKg: number,
): PacingSheet {
  const weightKg = plan.assumptions?.weightKg ?? fallbackWeightKg;
  const cpWkg = plan.summary?.cpWkg ?? (plan.assumptions ? plan.assumptions.cpWatts / weightKg : 0);
  const timings = new Map((plan.summary?.accents ?? []).map((accent) => [accent.id, accent]));
  const accentKinds = new Map((plan.summary?.accents ?? []).map((accent) => [accent.id, accent.kind as string]));
  const format = plan.assumptions?.setup?.format ?? null;

  const rows: PacingSheetRow[] = plan.segments.map((segment) => {
    const timing = segment.accentId ? timings.get(segment.accentId) : undefined;
    return {
      label: segment.label,
      startKm: segment.startKm,
      endKm: segment.endKm,
      kind: segment.kind ?? null,
      targetWkg: segment.targetWkg,
      watts: Math.round(segment.targetWkg * weightKg),
      effort: EFFORT_LABELS[effortFor(segment.targetWkg, cpWkg)],
      durationS: timing && timing.durationS > 0 ? timing.durationS : null,
      arrivalS: timing ? timing.startS : null,
      position: format === "race" ? (segment.position ?? null) : null,
      powerup: segment.powerup ?? null,
      rationale: segment.rationale?.trim() || null,
    };
  });

  const marks: SketchMark[] = rows
    .map((row, index) => ({ row, accentId: plan.segments[index].accentId ?? null }))
    .filter(({ row }) => row.endKm > row.startKm)
    .map(({ row, accentId }) => ({
      fromKm: row.startKm,
      toKm: row.endKm,
      text: markText(row),
      style: markStyle(row, accentKinds, accentId),
    }));

  const avgWatts = plan.summary?.avgWatts ?? null;
  return {
    format,
    rows,
    marks,
    strategy: plan.summary?.strategy?.trim() || null,
    risks: (plan.summary?.risks ?? []).map((risk) => risk.trim()).filter(Boolean),
    avgWatts,
    avgWkg: plan.summary?.avgWkg ?? null,
    totalSeconds: plan.summary?.totalSeconds ?? null,
    startCapWatts: format === "tt" && avgWatts ? Math.round(avgWatts * (1 + TT_START_MARGIN)) : null,
    bike: plan.assumptions?.setup
      ? { frame: plan.assumptions.setup.frame, wheels: plan.assumptions.setup.wheels }
      : null,
  };
}

/** "km 6,5–8,1" */
export function kmRange(row: Pick<PacingSheetRow, "startKm" | "endKm">): string {
  return `km ${nl1.format(row.startKm)}–${nl1.format(row.endKm)}`;
}

/** "34 min", "1u 05m", "1:31" voor korter dan tien minuten. */
export function sheetDuration(seconds: number): string {
  const rounded = Math.round(seconds);
  if (rounded < 600) return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
  const total = Math.round(rounded / 60);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return hours > 0 ? `${hours}u ${String(minutes).padStart(2, "0")}m` : `${minutes} min`;
}
