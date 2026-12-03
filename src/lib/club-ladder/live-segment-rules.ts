// Segmentpunten in de live ladderstand, voor één avond: de Club Ladder Advent
// Road Book 2026 zet op 3 december op Innsbruckring zes segmenten met punten
// (eigenaar, 2026-12-03: "Het is alleen voor vanavond"). Op elke andere avond
// telt de ladder alleen de finish en geeft dit null. Puur: geen I/O.

export type LadderSegmentRule = {
  /** "KOM 1 · FAL" */
  label: string;
  /**
   * fal: eerste over de streep, per renner; fts: snelste tijd, per renner;
   * team-time: gemiddelde tijd per ploeg (bij gelijke aantallen gelijk aan de som);
   * team-fal: wie van de ploeg het eerst boven is.
   */
  kind: "fal" | "fts" | "team-time" | "team-fal";
  /** Per renner op plek; bij een ploegsegment alleen het eerste getal, voor de betere ploeg. */
  points: number[];
};

const INNSBRUCKRING = 2592027600;

/** Per passage in routevolgorde (KOM, sprint, KOM, sprint, KOM, sprint). */
const ADVENT_2026_12_03: LadderSegmentRule[] = [
  { label: "KOM 1 · FAL 3-2-1", kind: "fal", points: [3, 2, 1] },
  { label: "Sprint 1 · ploegtijd", kind: "team-time", points: [5] },
  { label: "KOM 2 · FTS", kind: "fts", points: [5, 4, 3, 2, 1] },
  { label: "Sprint 2 · FTS", kind: "fts", points: [5, 4, 3, 2, 1] },
  { label: "KOM 3 · beste per ploeg", kind: "team-fal", points: [5] },
  { label: "Sprint 3 · ploegtijd", kind: "team-time", points: [5] },
];

const amsterdamDay = (ms: number) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });

/** De regels per passage van de route, of null als de ladder alleen de finish telt. */
export function ladderSegmentRules(startAt: number, routeId: number | string | null | undefined): LadderSegmentRule[] | null {
  if (Number(routeId) === INNSBRUCKRING && amsterdamDay(startAt) === "2026-12-03") return ADVENT_2026_12_03;
  return null;
}

export type SegmentBonus = {
  label: string;
  kind: LadderSegmentRule["kind"];
  ours: number;
  theirs: number;
  /** Punten per renner op dit segment; leeg bij een ploegsegment. */
  riders: Map<number, number>;
};

/** Punten op één segment uit de passages tot nu toe; zolang niet iedereen langs is, een tussenstand. */
export function segmentBonus(
  rule: LadderSegmentRule,
  crossings: Array<{ athleteId: number; ts: number; elapsed: number }>,
  own: (zwiftId: number) => boolean,
): SegmentBonus {
  const riders = new Map<number, number>();
  let ours = 0;
  let theirs = 0;
  const give = (isOwn: boolean, points: number) => {
    if (isOwn) ours += points;
    else theirs += points;
  };
  if (rule.kind === "fal" || rule.kind === "fts") {
    const order = [...crossings].sort((a, b) => (rule.kind === "fal" ? a.ts - b.ts : a.elapsed - b.elapsed || a.ts - b.ts));
    order.forEach((crossing, i) => {
      const points = rule.points[i] ?? 0;
      if (points <= 0) return;
      riders.set(crossing.athleteId, points);
      give(own(crossing.athleteId), points);
    });
  } else if (rule.kind === "team-fal") {
    const first = [...crossings].sort((a, b) => a.ts - b.ts)[0];
    if (first) give(own(first.athleteId), rule.points[0] ?? 0);
  } else {
    const mean = (rows: typeof crossings) => (rows.length ? rows.reduce((sum, row) => sum + row.elapsed, 0) / rows.length : null);
    const a = mean(crossings.filter((c) => own(c.athleteId)));
    const b = mean(crossings.filter((c) => !own(c.athleteId)));
    if (a !== null && b !== null && a !== b) give(a < b, rule.points[0] ?? 0);
  }
  return { label: rule.label, kind: rule.kind, ours, theirs, riders };
}
