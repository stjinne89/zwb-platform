// Wat de race-analyse van een DS-opname bewaart: alleen de eigen uitkomsten,
// nooit de opname zelf of de (anonieme) renners eromheen. De browser rekent
// (capture-race.mjs, capture-draft.mjs), de server controleert de vorm en
// bewaart (0383 `race_ds_rides`).

import { z } from "zod";
import type { RiderSegment } from "@/lib/zrl-analysis/race";

export const DS_SITUATIONS = ["alleen", "op kop", "in de box", "rand van de box", "achter het wiel", "naast de lijn"] as const;
export type DsSituation = (typeof DS_SITUATIONS)[number];

const count = z.number().int().min(0).max(100000);
const place = z.object({ place: count, size: count });
const num = z.number().finite();
const maybe = num.nullable();

const summarySchema = z.object({
  v: z.literal(1),
  subgroupId: z.string().max(20).nullable(),
  startedAt: z.number().int().positive(),
  totalS: num.min(0).max(6 * 3600),
  seconds: z.object(Object.fromEntries(DS_SITUATIONS.map((s) => [s, num.min(0).max(6 * 3600)])) as Record<DsSituation, z.ZodNumber>),
  boxKj: num.min(0).max(5000),
  segments: z
    .array(
      z.object({
        name: z.string().max(120),
        kind: z.enum(["sprint", "kom"]),
        km: num.min(0).max(1000),
        scored: z.boolean(),
        segmentId: z.string().max(30).nullable(),
        before: place.extend({ situation: z.enum(DS_SITUATIONS) }).nullable(),
        banner: place,
        line: place.nullable(),
        watts: maybe,
        seconds: count,
      }),
    )
    .max(100),
  drops: z
    .array(
      z.object({
        minute: num.min(0).max(600),
        km: maybe,
        groupSize: count,
        watts30: maybe,
        draft30: maybe,
        grade: maybe,
        backAfterS: count.nullable(),
      }),
    )
    .max(100),
  powerups: z
    .array(
      z.object({
        powerup: z.string().max(30),
        minute: num.min(0).max(600),
        km: maybe,
        before: place.extend({ situation: z.enum(DS_SITUATIONS) }),
        after: place.nullable(),
      }),
    )
    .max(100),
  draft: z
    .object({
      cda: num.min(0.1).max(1),
      near: z.object({ seconds: count, shown: num, got: num }).nullable(),
      far: z.object({ seconds: count, shown: num, got: num }).nullable(),
      boxLostW: maybe,
    })
    .nullable(),
});

export type DsRideSummary = z.infer<typeof summarySchema>;

export function parseDsRideSummary(value: unknown): DsRideSummary | null {
  const parsed = summarySchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// --- Van de uitkomst van de rekenmodules naar de samenvatting --------------

type Place = { place: number; size: number };
type RaceResult = {
  total: number;
  seconds: Record<string, number>;
  boxKj: number;
  segments: Array<{
    name: string;
    kind: string;
    km: number;
    scored: boolean;
    segmentId: string | null;
    before: (Place & { situation: string }) | null;
    banner: Place;
    line: Place | null;
    watts: number | null;
    seconds: number;
  }>;
  drops: Array<{ minute: number; km: number | null; groupSize: number; watts30: number | null; draft30: number | null; grade: number | null; backAfterS: number | null }>;
  powerups: Array<{ powerup: string; minute: number; km: number | null; before: Place & { situation: string }; after: Place | null }>;
  subgroupId: string | null;
  startedAt: number | null;
};
type DraftResult = {
  cda: number | null;
  rows: Array<{ label: string; seconds: number; shown: number | null; got: number | null }>;
  box: { seconds: number; meanLostW: number | null };
};

/** Dicht op het wiel (overlap tot 2 m) en vrij van de box (3–6 m). */
const NEAR = ["overlap (<0 m)", "0–1 m", "1–2 m"];
const FAR = ["3–4 m", "4–6 m"];
/** Minder seconden dan dit zegt niets over de draft. */
const MIN_DRAFT_S = 60;

function pooled(rows: DraftResult["rows"], labels: string[]) {
  const use = rows.filter((r) => labels.includes(r.label) && r.seconds > 0 && r.shown !== null && r.got !== null);
  const seconds = use.reduce((sum, r) => sum + r.seconds, 0);
  if (seconds < MIN_DRAFT_S) return null;
  const mean = (key: "shown" | "got") => use.reduce((sum, r) => sum + (r[key] as number) * r.seconds, 0) / seconds;
  return { seconds, shown: round(mean("shown"), 3), got: round(mean("got"), 3) };
}

const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const roundOrNull = (value: number | null, digits = 1) => (value === null || !Number.isFinite(value) ? null : round(value, digits));

export function summariseCapture(race: RaceResult, draft: DraftResult): DsRideSummary | null {
  if (!race.startedAt || race.total < 60) return null;
  const situation = (s: string) => (DS_SITUATIONS as readonly string[]).includes(s) ? (s as DsSituation) : "naast de lijn";
  return {
    v: 1,
    subgroupId: race.subgroupId,
    startedAt: Math.round(race.startedAt),
    totalS: Math.round(race.total),
    seconds: Object.fromEntries(DS_SITUATIONS.map((s) => [s, Math.round(race.seconds[s] ?? 0)])) as Record<DsSituation, number>,
    boxKj: round(race.boxKj),
    segments: race.segments
      .filter((s): s is typeof s & { kind: "sprint" | "kom" } => s.kind === "sprint" || s.kind === "kom")
      .map((s) => ({
        name: s.name,
        kind: s.kind,
        km: round(s.km, 2),
        scored: s.scored,
        segmentId: s.segmentId,
        before: s.before ? { place: s.before.place, size: s.before.size, situation: situation(s.before.situation) } : null,
        banner: s.banner,
        line: s.line,
        watts: roundOrNull(s.watts, 0),
        seconds: s.seconds,
      })),
    drops: race.drops.map((d) => ({
      minute: round(d.minute, 2),
      km: roundOrNull(d.km, 2),
      groupSize: d.groupSize,
      watts30: roundOrNull(d.watts30, 0),
      draft30: roundOrNull(d.draft30, 0),
      grade: roundOrNull(d.grade, 3),
      backAfterS: d.backAfterS,
    })),
    powerups: race.powerups.map((p) => ({
      powerup: p.powerup,
      minute: round(p.minute, 2),
      km: roundOrNull(p.km, 2),
      before: { place: p.before.place, size: p.before.size, situation: situation(p.before.situation) },
      after: p.after,
    })),
    draft: draft.cda
      ? {
          cda: round(draft.cda, 3),
          near: pooled(draft.rows, NEAR),
          far: pooled(draft.rows, FAR),
          boxLostW: draft.box.seconds >= MIN_DRAFT_S ? roundOrNull(draft.box.meanLostW, 0) : null,
        }
      : null,
  };
}

// --- Naast de uitslag: punten per sprint ------------------------------------

export type DsSegmentRow = DsRideSummary["segments"][number] & {
  /** De eigen passage in de uitslag van Zwift, als die te vinden is. */
  result: Pick<RiderSegment, "falRank" | "of" | "falPoints" | "ftsPoints" | "watts"> | null;
};

/**
 * Legt elke sprint en KOM van de opname naast de eigen passage in de uitslag:
 * zelfde Zwift-segment, de n-de keer dat je erlangs kwam.
 */
export function withResults(segments: DsRideSummary["segments"], own: RiderSegment[]): DsSegmentRow[] {
  const passes = new Map<string, RiderSegment[]>();
  for (const s of [...own].sort((a, b) => a.index - b.index)) passes.set(s.segmentId, [...(passes.get(s.segmentId) ?? []), s]);
  const seen = new Map<string, number>();
  return segments.map((s) => {
    if (!s.segmentId) return { ...s, result: null };
    const n = seen.get(s.segmentId) ?? 0;
    seen.set(s.segmentId, n + 1);
    const pass = passes.get(s.segmentId)?.[n];
    return {
      ...s,
      result: pass ? { falRank: pass.falRank, of: pass.of, falPoints: pass.falPoints, ftsPoints: pass.ftsPoints, watts: pass.watts } : null,
    };
  });
}

/** Past de opname bij deze race? Zelfde startgroep als die bekend is, anders binnen een kwartier van de start. */
export function captureMatchesRace(summary: Pick<DsRideSummary, "subgroupId" | "startedAt">, race: { subgroupIds: string[]; startAt: number }): boolean {
  if (summary.subgroupId && race.subgroupIds.length) return race.subgroupIds.includes(summary.subgroupId);
  return Math.abs(summary.startedAt - race.startAt) <= 15 * 60 * 1000;
}
