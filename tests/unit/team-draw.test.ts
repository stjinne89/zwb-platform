import { describe, expect, it } from "vitest";
import {
  drawMeanGap,
  drawPots,
  drawTeams,
  friendlyPoints,
  parseDrawRiders,
  parseManualZmap,
  potsFor,
  teamNamesFromTitle,
  teamSummary,
  withManualZmap,
  type DrawCandidate,
} from "@/lib/team-draw/draw";

// Teamloting voor de onderlinge ladderwedstrijd van 9 december 2026 (0387).

const rider = (name: string, zmap: number | null, n: number): DrawCandidate => ({
  profileId: `p${n}`,
  zwiftId: String(1000 + n),
  name,
  zmap,
});

const field = [
  rider("Anna", 4.1, 1),
  rider("Bram", 5.2, 2),
  rider("Cas", 4.9, 3),
  rider("Dirk", null, 4),
  rider("Eva", 4.4, 5),
];

describe("potsFor", () => {
  it("zet de renners per twee op zMAP in een pot, zonder zMAP achteraan", () => {
    const pots = potsFor(field);
    expect(pots.map((r) => [r.name, r.pot])).toEqual([
      ["Bram", 1],
      ["Cas", 1],
      ["Eva", 2],
      ["Anna", 2],
      ["Dirk", 3],
    ]);
  });
});

describe("drawTeams", () => {
  // De zes aanmeldingen van 9 december, met 3,5 voor wie geen zMAP had.
  const six = [
    rider("Gonda", 4.91, 1),
    rider("Harmen", 4.39, 2),
    rider("Femke", 4.35, 3),
    rider("Maarten", 3.9, 4),
    rider("Niels", 3.51, 5),
    rider("Nick", 3.5, 6),
  ];
  const teamOf = (riders: ReturnType<typeof drawTeams>, name: string) => riders.find((r) => r.name === name)?.team;

  it("verdeelt elke pot over beide teams", () => {
    for (const value of [0, 0.3, 0.6, 0.99]) {
      const riders = drawTeams(six, () => value);
      for (const pot of drawPots(riders)) {
        expect(new Set(pot.riders.map((r) => r.team))).toEqual(new Set(["a", "b"]));
      }
    }
  });

  it("kiest de uitkomst met het kleinste verschil in gemiddeld zMAP", () => {
    // Pure muntworpen konden Gonda, Femke en Niels samen zetten: 0,32 verschil.
    for (const value of [0, 0.3, 0.6, 0.99]) {
      const riders = drawTeams(six, () => value, 0);
      expect(drawMeanGap(riders)).toBeCloseTo(0.02, 2);
      expect(teamOf(riders, "Gonda")).toBe(teamOf(riders, "Maarten"));
      expect(teamOf(riders, "Gonda")).toBe(teamOf(riders, "Nick"));
    }
  });

  it("laat het lot bepalen welk team welke helft krijgt", () => {
    const teams = new Set([0, 0.99].map((value) => teamOf(drawTeams(six, () => value, 0), "Gonda")));
    expect(teams).toEqual(new Set(["a", "b"]));
  });

  it("loot binnen de marge ook tussen bijna even eerlijke indelingen", () => {
    // 0,02 en 0,027 liggen binnen 0,05; de rest niet.
    const gaps = new Set([0, 0.2, 0.4, 0.6, 0.8, 0.99].map((value) => drawMeanGap(drawTeams(six, () => value))!.toFixed(3)));
    expect(gaps).toEqual(new Set(["0.020", "0.027"]));
  });

  it("zet de losse laatste renner waar het gemiddelde het best uitkomt", () => {
    const riders = drawTeams(field, () => 0.1, 0);
    expect(drawPots(riders).at(-1)?.riders).toHaveLength(1);
    expect(drawMeanGap(riders)).toBeLessThan(0.3);
  });

  it("rekent de zMAP-som en het gemiddelde zonder onbekende waarden", () => {
    const riders = drawTeams(field, () => 0.1, 0);
    const summaries = [teamSummary(riders, "a"), teamSummary(riders, "b")];
    expect(summaries.map((t) => t.riders.length).sort()).toEqual([2, 3]);
    for (const team of summaries) {
      const known = team.riders.filter((r) => r.zmap != null);
      expect(team.zmapMean).toBeCloseTo(known.reduce((sum, r) => sum + (r.zmap ?? 0), 0) / known.length);
    }
  });
});

describe("withManualZmap", () => {
  it("vult alleen ontbrekende zMAP aan en markeert die", () => {
    const filled = withManualZmap(field, { p4: 3.8, p1: 9 });
    expect(filled.find((r) => r.name === "Dirk")).toMatchObject({ zmap: 3.8, manual: true });
    expect(filled.find((r) => r.name === "Anna")).toMatchObject({ zmap: 4.1 });
    expect(filled.find((r) => r.name === "Anna")?.manual).toBeUndefined();
  });

  it("leest een komma en weigert onzin", () => {
    expect(parseManualZmap("4,25")).toBe(4.25);
    expect(parseManualZmap("")).toBeNull();
    expect(parseManualZmap("42")).toBeNull();
  });
});

describe("teamNamesFromTitle", () => {
  it("haalt de twee teams uit de titel van het event", () => {
    expect(teamNamesFromTitle("Beautiful Bandits vs A Band of Beauty's")).toEqual({
      a: "Beautiful Bandits",
      b: "A Band of Beauty's",
    });
    expect(teamNamesFromTitle("Clubrit")).toEqual({ a: "Team A", b: "Team B" });
  });
});

describe("friendlyPoints", () => {
  it("telt door tot de laatste renner", () => {
    expect(friendlyPoints(4)).toEqual([4, 3, 2, 1]);
    expect(friendlyPoints(0)).toEqual([]);
  });
});

describe("parseDrawRiders", () => {
  it("laat rijen zonder profiel, Zwift-ID of pot weg", () => {
    expect(
      parseDrawRiders([
        { profileId: "p1", zwiftId: "1001", name: "Anna", zmap: 4.1, pot: 1, team: "a" },
        { profileId: "p2", zwiftId: "x", name: "Bram", zmap: 5, pot: 1, team: "b" },
        { profileId: "p3", zwiftId: "1003", name: "Cas", zmap: "4.9", pot: 2, team: "c" },
      ]),
    ).toEqual([
      { profileId: "p1", zwiftId: "1001", name: "Anna", zmap: 4.1, pot: 1, team: "a" },
      { profileId: "p3", zwiftId: "1003", name: "Cas", zmap: null, pot: 2, team: null },
    ]);
  });

  it("houdt een rosterregel zonder account als rosterrenner", () => {
    expect(
      parseDrawRiders([
        { profileId: "r1", zwiftId: "2001", name: "Roos", zmap: 3.9, pot: 1, team: "b", roster: true },
        { profileId: "p1", zwiftId: "1001", name: "Anna", zmap: 4.1, pot: 1, team: "a", roster: "ja" },
      ]),
    ).toEqual([
      { profileId: "r1", zwiftId: "2001", name: "Roos", zmap: 3.9, pot: 1, team: "b", roster: true },
      { profileId: "p1", zwiftId: "1001", name: "Anna", zmap: 4.1, pot: 1, team: "a" },
    ]);
  });
});
