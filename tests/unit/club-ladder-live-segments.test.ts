import { describe, expect, it } from "vitest";
import { ladderLive } from "@/lib/club-ladder/live";
import { ladderSegmentRules, segmentBonus, type LadderSegmentRule } from "@/lib/club-ladder/live-segment-rules";
import { ladderSauceJson } from "@/lib/club-ladder/live-sauce";
import type { Passage } from "@/lib/zrl-live/scoring";

const INNSBRUCKRING = 2592027600;
const START = Date.parse("2026-12-03T18:00:00Z");
const s = (seconds: number) => START + seconds * 1000;
const own = (id: number) => id % 2 === 1;

describe("ladderSegmentRules", () => {
  it("geldt alleen op 3 december op Innsbruckring", () => {
    expect(ladderSegmentRules(START, INNSBRUCKRING)?.map((r) => r.kind)).toEqual(["fal", "team-time", "fts", "fts", "team-fal", "team-time"]);
    expect(ladderSegmentRules(START, String(INNSBRUCKRING))).not.toBeNull();
    expect(ladderSegmentRules(Date.parse("2026-12-04T18:00:00Z"), INNSBRUCKRING)).toBeNull();
    expect(ladderSegmentRules(START, 123)).toBeNull();
    expect(ladderSegmentRules(START, null)).toBeNull();
  });
});

describe("segmentBonus", () => {
  const rule = (kind: LadderSegmentRule["kind"], points: number[]): LadderSegmentRule => ({ label: "x", kind, points });
  const c = (athleteId: number, ts: number, elapsed: number) => ({ athleteId, ts, elapsed });

  it("FAL: eerste over de streep, 3-2-1", () => {
    const bonus = segmentBonus(rule("fal", [3, 2, 1]), [c(2, 10, 50), c(1, 11, 40), c(3, 12, 45), c(4, 13, 30)], own);
    expect([...bonus.riders]).toEqual([[2, 3], [1, 2], [3, 1]]);
    expect([bonus.ours, bonus.theirs]).toEqual([3, 3]);
  });

  it("FTS: snelste tijd, ook van wie later over de streep komt", () => {
    const bonus = segmentBonus(rule("fts", [5, 4, 3, 2, 1]), [c(2, 10, 50), c(1, 11, 40), c(3, 12, 45), c(4, 13, 30)], own);
    expect([...bonus.riders]).toEqual([[4, 5], [1, 4], [3, 3], [2, 2]]);
    expect([bonus.ours, bonus.theirs]).toEqual([7, 7]);
  });

  it("ploegtijd: de laagste gemiddelde tijd krijgt 5, de ander niets", () => {
    const bonus = segmentBonus(rule("team-time", [5]), [c(1, 10, 20), c(3, 11, 22), c(2, 10, 21), c(4, 12, 22)], own);
    expect([bonus.ours, bonus.theirs]).toEqual([5, 0]);
    expect(bonus.riders.size).toBe(0);
    // Pas als beide ploegen langs zijn.
    expect(segmentBonus(rule("team-time", [5]), [c(1, 10, 20)], own).ours).toBe(0);
  });

  it("beste per ploeg: wie het eerst boven is, 5 voor de ploeg", () => {
    const bonus = segmentBonus(rule("team-fal", [5]), [c(2, 10, 50), c(1, 11, 40)], own);
    expect([bonus.ours, bonus.theirs]).toEqual([0, 5]);
  });
});

describe("ladderLive met segmentregels", () => {
  const riders = [
    { zwiftId: 1, name: "Anna", own: true },
    { zwiftId: 2, name: "Bram", own: false },
  ];
  const route = [
    { segmentId: "k", name: "Leg Snapper KOM" },
    { segmentId: "s", name: "SPRINT" },
  ];
  let nextId = 0;
  const pass = (athleteId: number, segmentId: string, seconds: number, elapsed: number): Passage => ({
    id: String(++nextId),
    athleteId,
    segmentId,
    ts: s(seconds),
    elapsed,
  });

  it("telt de segmentpunten op bij de tussenstand", () => {
    const live = ladderLive({
      riders,
      route,
      passages: [pass(1, "k", 300, 60), pass(2, "k", 301, 58), pass(2, "s", 420, 20), pass(1, "s", 420.5, 19)],
      startAt: START,
      results: [],
      final: false,
      challenger: true,
      segmentRules: ladderSegmentRules(START, INNSBRUCKRING),
    });
    const [kom, sprint] = live.checkpoints;
    // KOM 1 FAL: Anna 3, Bram 2; plek 10–9.
    expect(kom.bonus).toEqual({ label: "KOM 1 · FAL 3-2-1", kind: "fal", ours: 3, theirs: 2 });
    expect(kom.places.map((p) => [p.zwiftId, p.bonus])).toEqual([[1, 3], [2, 2]]);
    expect(kom.score).toEqual({ ours: 13, theirs: 11, win: true });
    // Sprint 1 ploegtijd: Anna 19 s tegen Bram 20 s, 5 voor ons; Bram eerst over de streep.
    expect(sprint.bonus).toEqual({ label: "Sprint 1 · ploegtijd", kind: "team-time", ours: 5, theirs: 0 });
    expect(sprint.segmentScore).toEqual({ ours: 8, theirs: 2 });
    expect(sprint.score).toEqual({ ours: 17, theirs: 12, win: true });
  });

  it("laat de stand zoals hij was zonder segmentregels", () => {
    const live = ladderLive({
      riders,
      route,
      passages: [pass(1, "k", 300, 60), pass(2, "k", 301, 58)],
      startAt: START,
      results: [],
      final: false,
      challenger: true,
    });
    expect(live.checkpoints[0].bonus).toBeNull();
    expect(live.checkpoints[0].segmentScore).toBeNull();
    expect(live.checkpoints[0].score).toEqual({ ours: 10, theirs: 9, win: true });
  });
});

describe("ladderSauceJson", () => {
  const riders = [
    { zwiftId: 1, name: "Anna", own: true },
    { zwiftId: 2, name: "Bram", own: false },
  ];
  const route = [
    { segmentId: "k", name: "Leg Snapper KOM" },
    { segmentId: "s", name: "SPRINT" },
    { segmentId: "k", name: "Leg Snapper KOM" },
  ];
  let nextId = 100;
  const pass = (athleteId: number, segmentId: string, seconds: number, elapsed: number): Passage => ({
    id: String(++nextId),
    athleteId,
    segmentId,
    ts: s(seconds),
    elapsed,
  });

  it("geeft de stand in het formaat van de mod, met FAL, FTS en de finishplek per renner", () => {
    const live = ladderLive({
      riders,
      route,
      passages: [
        pass(1, "k", 300, 60), pass(2, "k", 301, 58),
        pass(2, "s", 420, 20), pass(1, "s", 420.5, 21),
        pass(2, "k", 900, 59), pass(1, "k", 901, 62),
      ],
      startAt: START,
      results: [],
      final: false,
      challenger: true,
      segmentRules: ladderSegmentRules(START, INNSBRUCKRING),
    });
    const json = ladderSauceJson({ eventId: "e1", title: "Club Ladder: A – B", ours: "A", theirs: "B", startAt: START, fetchedAt: s(905), live });
    // KOM 1 FAL: Anna 3, Bram 2. Sprint 1 ploegtijd: Bram 5. KOM 2 FTS: Bram 5, Anna 4. Plek nu: Bram 10, Anna 9.
    expect(json.riders.map((r) => [r.name, r.fal, r.fts, r.fin, r.total])).toEqual([
      ["Bram", 2, 5, 10, 17],
      ["Anna", 3, 4, 9, 16],
    ]);
    expect(json.teams.map((t) => [t.rank, t.team, t.total, t.own])).toEqual([
      [1, "B", 22, false],
      [2, "A", 16, true],
    ]);
    expect(json.standing).toBe("na Leg Snapper KOM 2");
    expect(json.lastPass?.name).toBe("KOM 2 · FTS");
    expect(json.lastPass?.top.map((c) => c.name)).toEqual(["Bram", "Anna"]);
    expect(json.subgroup).toBe("Ladder");
  });

  it("geeft vóór de start een lege stand", () => {
    const json = ladderSauceJson({
      eventId: "e1", title: "x", ours: "", theirs: "", startAt: START, fetchedAt: START - 60_000,
      live: { starters: 0, finished: 0, final: false, checkpoints: [], current: null },
    });
    expect(json.teams).toEqual([]);
    expect(json.riders).toEqual([]);
    expect(json.lastPass).toBeNull();
  });
});

describe("ladderSauceJson voor een onderlinge wedstrijd", () => {
  it("heeft geen eigen ploeg en heet Friendly", () => {
    const live = ladderLive({
      riders: [
        { zwiftId: 1, name: "Anna", own: true },
        { zwiftId: 2, name: "Bram", own: false },
      ],
      route: [],
      passages: [],
      startAt: START,
      results: [
        { zwiftId: 2, durationMs: 1_000_000 },
        { zwiftId: 1, durationMs: 1_001_000 },
      ],
      final: true,
      challenger: null,
      points: [2, 1],
    });
    const json = ladderSauceJson({ eventId: "e", title: "A vs B", ours: "A", theirs: "B", startAt: START, fetchedAt: START, live, friendly: true });
    expect(json.subgroup).toBe("Friendly");
    expect(json.ownTeam).toBeNull();
    expect(json.teams.map((t) => [t.team, t.total, t.own])).toEqual([
      ["B", 2, false],
      ["A", 1, false],
    ]);
  });
});
