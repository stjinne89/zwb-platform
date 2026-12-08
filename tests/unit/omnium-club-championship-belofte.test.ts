import { describe, expect, it } from "vitest";
import { beloftePerPen, developmentVerdict, parseWkg, resolveDevelopment, type DevRow } from "@/lib/omnium/development";
import {
  activeSprintPasses,
  liveStandings,
  routeSprintPasses,
  sprintRows,
  type RaceGroup,
} from "@/lib/omnium/championship-race";
import { prepareResultInput } from "@/lib/omnium/result-input";
import { CLUB_CHAMPIONSHIP_LEAGUES } from "@/lib/omnium/kinds";
import { DEFAULT_SCORING } from "@/lib/omnium/scales";
import type { ParsedResultRow } from "@/lib/omnium/parse-results";

describe("development per pen", () => {
  it("gebruikt het WTRL Dev-plafond van de pen, op zFTP én zMAP", () => {
    // C Dev: zFTP < 3.08 en zMAP < 3.68.
    expect(developmentVerdict("C", { zftpWkg: 3.0, zmapWkg: 3.6, zwiftCategory: null })).toBe(true);
    expect(developmentVerdict("C", { zftpWkg: 3.0, zmapWkg: 3.7, zwiftCategory: null })).toBe(false);
    expect(developmentVerdict("C", { zftpWkg: 3.0, zmapWkg: null, zwiftCategory: null })).toBeNull();
    expect(developmentVerdict("A", { zftpWkg: 4.3, zmapWkg: 5.2, zwiftCategory: null })).toBe(true);
  });

  it("neemt bij de dames de Zwift-categorie: C of lager", () => {
    expect(developmentVerdict("Dames", { zftpWkg: null, zmapWkg: null, zwiftCategory: "C" })).toBe(true);
    expect(developmentVerdict("Dames", { zftpWkg: null, zmapWkg: null, zwiftCategory: "D" })).toBe(true);
    expect(developmentVerdict("Dames", { zftpWkg: 2, zmapWkg: 2, zwiftCategory: "B" })).toBe(false);
    expect(developmentVerdict("Dames", { zftpWkg: 2, zmapWkg: 2, zwiftCategory: null })).toBeNull();
  });

  const empty: DevRow = {
    zwiftId: "1", league: "B", zftpWkg: null, zmapWkg: null, zwiftCategory: null, source: null,
    selfZftpWkg: null, selfZmapWkg: null, development: null, frozenAt: null,
  };

  it("kiest beheer, dan WTRL, dan de eigen opgave", () => {
    const self = { ...empty, selfZftpWkg: 3.5, selfZmapWkg: 4.2 };
    expect(resolveDevelopment({ zwiftId: "1", league: "B", existing: self, wtrl: null, zwiftCategory: null }))
      .toEqual(expect.objectContaining({ source: "self", zftpWkg: 3.5, development: true }));
    expect(resolveDevelopment({ zwiftId: "1", league: "B", existing: self, wtrl: { zftpWkg: 3.9, zmapWkg: 4.6 }, zwiftCategory: null }))
      .toEqual(expect.objectContaining({ source: "wtrl", zftpWkg: 3.9, development: false, selfZftpWkg: 3.5 }));
    const board = { ...self, source: "board" as const, zftpWkg: 3.1, zmapWkg: 4.0 };
    expect(resolveDevelopment({ zwiftId: "1", league: "B", existing: board, wtrl: { zftpWkg: 3.9, zmapWkg: 4.6 }, zwiftCategory: null }))
      .toEqual(expect.objectContaining({ source: "board", development: true }));
  });

  it("negeert een WTRL-regel zonder zMAP", () => {
    expect(resolveDevelopment({ zwiftId: "1", league: "B", existing: null, wtrl: { zftpWkg: 3.0, zmapWkg: null }, zwiftCategory: null }))
      .toEqual(expect.objectContaining({ source: null, development: null }));
  });

  it("geeft de dames de categorie uit Zwift", () => {
    expect(resolveDevelopment({ zwiftId: "1", league: "Dames", existing: null, wtrl: { zftpWkg: 2, zmapWkg: 3 }, zwiftCategory: "C" }))
      .toEqual(expect.objectContaining({ source: "zwift", zwiftCategory: "C", zftpWkg: null, development: true }));
  });

  it("kiest per pen de best geklasseerde development-renner", () => {
    const standings = [
      { league: "B", rank: 1, zwiftId: "1" },
      { league: "B", rank: 2, zwiftId: "2" },
      { league: "B", rank: 3, zwiftId: "3" },
      { league: "Dames", rank: 1, zwiftId: "4" },
    ];
    const best = beloftePerPen(standings, (id) => id === "2" || id === "3");
    expect(best.get("B")?.zwiftId).toBe("2");
    expect(best.has("Dames")).toBe(false);
  });

  it("leest W/kg met komma of punt", () => {
    expect(parseWkg("3,456", 15)).toBe(3.46);
    expect(parseWkg("4.1", 15)).toBe(4.1);
    expect(parseWkg("0", 15)).toBeNull();
    expect(parseWkg("16", 15)).toBeNull();
    expect(parseWkg("", 15)).toBeNull();
  });
});

describe("tussensprints per segmentdoorkomst", () => {
  // Twee ronden: sprint en KOM per ronde, de sprint twee keer.
  const route = [
    { segmentId: "s", name: "Sprint" },
    { segmentId: "k", name: "KOM" },
    { segmentId: "s", name: "Sprint" },
    { segmentId: "k", name: "KOM" },
  ];
  const start = 1_000_000;
  const passage = (athleteId: number, segmentId: string, seconds: number) => ({
    id: `${athleteId}-${segmentId}-${seconds}`,
    athleteId,
    segmentId,
    ts: start + seconds * 1000,
    elapsed: 10,
  });
  const group: RaceGroup = {
    league: "B",
    startAt: start,
    route,
    entrants: [
      { zwiftId: "1", name: "Ada" },
      { zwiftId: "2", name: "Bram" },
    ],
    results: [
      { profileId: 2, rank: 1, durationMs: 400_000 },
      { profileId: 1, rank: 2, durationMs: 401_000 },
    ],
  };
  const passages = [
    passage(1, "s", 100), passage(2, "s", 101), passage(9, "s", 99), // 9 is een gast
    passage(2, "k", 200), passage(1, "k", 202),
    passage(1, "s", 300), passage(2, "s", 301),
    passage(2, "k", 380), passage(1, "k", 381),
    passage(1, "s", 500), // na de finish: telt niet
    passage(1, "s", 50 - 1000), // vóór de start: telt niet
  ];

  it("telt elke doorkomst als tussensprint, met nummering per segment", () => {
    expect(routeSprintPasses(route).map((p) => [p.index, p.name, p.lap])).toEqual([
      [0, "Sprint", 1], [1, "KOM", 1], [2, "Sprint", 2], [3, "KOM", 2],
    ]);
    expect(activeSprintPasses(route, [1, 3]).map((p) => p.index)).toEqual([0, 2]);
  });

  it("maakt per actieve doorkomst een sprintblok, zonder gasten", () => {
    const rows = sprintRows([group], passages, [1]);
    const byBlock = (block: string) => rows.filter((r) => r.block === block).map((r) => [r.name, r.position]);
    expect(byBlock("sprint 1")).toEqual([["Ada", 1], ["Bram", 2]]);
    expect(byBlock("sprint 2")).toEqual([["Ada", 1], ["Bram", 2]]);
    expect(byBlock("sprint 3")).toEqual([["Bram", 1], ["Ada", 2]]);
    expect(rows.some((r) => r.block === "sprint 4")).toBe(false);
  });

  it("geeft live de punten per sprint en de finish", () => {
    const [pen] = liveStandings({ discipline: "crit", groups: [group], passages, excluded: [1], scoring: DEFAULT_SCORING });
    const ada = pen.rows.find((r) => r.name === "Ada")!;
    const bram = pen.rows.find((r) => r.name === "Bram")!;
    expect(ada.sprints).toEqual([10, 10, 9]);
    expect(bram.sprints).toEqual([9, 9, 10]);
    expect(bram.finishPoints).toBe(20);
    expect(ada.finishPoints).toBe(19);
    expect(ada.points).toBe(48);
    expect(bram.points).toBe(48);
    expect(pen.rows[0].name).toBe("Bram"); // gelijk: de betere finish eerst
  });

  it("geeft bij de scratch alleen de finish", () => {
    const [pen] = liveStandings({ discipline: "scratch", groups: [group], passages, excluded: [], scoring: DEFAULT_SCORING });
    expect(pen.rows.map((r) => [r.name, r.points])).toEqual([["Bram", 40], ["Ada", 38]]);
  });

  it("toont wie nog onderweg is zonder punten", () => {
    const riding = { ...group, results: [] };
    const [pen] = liveStandings({ discipline: "crit", groups: [riding], passages: passages.slice(0, 3), excluded: [], scoring: DEFAULT_SCORING });
    expect(pen.rows.map((r) => [r.name, r.points, r.finished])).toEqual([["Ada", 10, false], ["Bram", 9, false]]);
  });
});

describe("de uitslagimport bewaart de tussensprints uit Zwift", () => {
  const row = (name: string, zwiftId: string, block: string, position: number): ParsedResultRow => ({
    lineNumber: 1, raw: "Zwift", name, teamName: null, league: "B", zwiftId, position, timeText: null,
    timeSeconds: block === "finish" ? 600 : null, segmentSeconds: null, points: null, deltaSeconds: null,
    status: "finished", block,
  });

  it("laat sprintblokken staan en maakt de rest finish", () => {
    const rows = [row("Ada", "1", "finish", 1), { ...row("Ada", "1", "sprint 1", 1), lineNumber: 2 }, { ...row("Bram", "2", "x", 2), lineNumber: 3, block: null }];
    const { rows: prepared } = prepareResultInput({ raw: "", mode: "crit_detailed", parsedRows: rows }, "crit", CLUB_CHAMPIONSHIP_LEAGUES);
    expect(prepared.map((r) => r.block)).toEqual(["finish", "sprint 1", "finish"]);
  });

  it("weigert geplakte tussensprints als Zwift ze al gaf", () => {
    const rows = [row("Ada", "1", "finish", 1), { ...row("Ada", "1", "sprint 1", 1), lineNumber: 2 }];
    expect(() =>
      prepareResultInput({ raw: "Sprint 1\n1 Ada B", mode: "crit_detailed", parsedRows: rows }, "crit", CLUB_CHAMPIONSHIP_LEAGUES),
    ).toThrow(/al uit Zwift/);
  });
});
