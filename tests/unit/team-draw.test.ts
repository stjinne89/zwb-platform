import { describe, expect, it } from "vitest";
import {
  drawPots,
  drawTeams,
  friendlyPoints,
  parseDrawRiders,
  potsFor,
  teamNamesFromTitle,
  teamSummary,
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

const sequence = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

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
  it("verdeelt elke pot over beide teams", () => {
    const riders = drawTeams(field, sequence([0.1, 0.9]));
    for (const pot of drawPots(riders).filter((p) => p.riders.length === 2)) {
      expect(new Set(pot.riders.map((r) => r.team))).toEqual(new Set(["a", "b"]));
    }
    expect(riders.find((r) => r.name === "Bram")?.team).toBe("a");
    expect(riders.find((r) => r.name === "Eva")?.team).toBe("b");
  });

  it("geeft de laatste losse renner aan het team met de laagste zMAP-som", () => {
    // Bram (5,2) en Eva (4,4) naar a = 9,6; Cas (4,9) en Anna (4,1) naar b = 9,0.
    const riders = drawTeams(field, sequence([0.1, 0.1]));
    expect(riders.find((r) => r.name === "Dirk")?.team).toBe("b");
    expect(teamSummary(riders, "a").riders).toHaveLength(2);
    expect(teamSummary(riders, "b").riders).toHaveLength(3);
  });

  it("rekent de zMAP-som en het gemiddelde zonder onbekende waarden", () => {
    const riders = drawTeams(field, sequence([0.1, 0.1]));
    const b = teamSummary(riders, "b");
    expect(b.zmapSum).toBeCloseTo(9.0);
    expect(b.zmapMean).toBeCloseTo(4.5);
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
});
