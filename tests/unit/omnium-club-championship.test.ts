import { describe, expect, it } from "vitest";
import { CLUB_CHAMPIONSHIP_LEAGUES, seasonKind, seasonLeagues } from "@/lib/omnium/kinds";
import { OMNIUM_LEAGUES } from "@/lib/omnium/scales";
import { normalizeLeague, parseOmniumResults } from "@/lib/omnium/parse-results";
import { checkResultRows } from "@/lib/omnium/result-input";
import { leagueMapSchemaFor, mapSubgroups } from "@/lib/omnium/zwift-mapping";
import { CLUB_CHAMPIONSHIP_PARTS, generateEdition, validateEditionSpec } from "@/lib/omnium/edition";
import { championshipPens, pickEdition } from "@/lib/omnium/championship";
import { scoreStoredEdition } from "@/lib/omnium/scoring";
import { DEFAULT_SCORING } from "@/lib/omnium/scales";

describe("soort en klassen van een seizoen", () => {
  it("valt zonder kolom terug op het Omnium", () => {
    expect(seasonKind(undefined)).toBe("omnium");
    expect(seasonLeagues({})).toEqual(OMNIUM_LEAGUES);
  });

  it("geeft het clubkampioenschap de pennen A, B, C en Dames", () => {
    expect(seasonLeagues({ kind: "clubkampioenschap" })).toEqual(CLUB_CHAMPIONSHIP_LEAGUES);
    expect(seasonLeagues({ kind: "clubkampioenschap", leagues: ["A", "B"] })).toEqual(["A", "B"]);
  });
});

describe("league herkennen met de klassen van het seizoen", () => {
  it("herkent pennen zonder op hoofdletters te letten", () => {
    expect(normalizeLeague("dames", CLUB_CHAMPIONSHIP_LEAGUES)).toBe("Dames");
    expect(normalizeLeague("b", CLUB_CHAMPIONSHIP_LEAGUES)).toBe("B");
    expect(normalizeLeague("RUBY", CLUB_CHAMPIONSHIP_LEAGUES)).toBeNull();
  });

  it("houdt het Omnium zoals het was", () => {
    expect(normalizeLeague("RUBY")).toBe("DIAMOND-RUBY");
    expect(normalizeLeague("A")).toBeNull();
  });

  it("leest een geplakte pen in de uitslag", () => {
    const { rows } = parseOmniumResults("1 Ada Lovelace Dames 22:01", { mode: "finish", leagues: CLUB_CHAMPIONSHIP_LEAGUES });
    expect(rows[0]).toEqual(expect.objectContaining({ name: "Ada Lovelace", league: "Dames" }));
    expect(() => checkResultRows(rows, CLUB_CHAMPIONSHIP_LEAGUES)).not.toThrow();
    expect(() => checkResultRows(rows)).toThrow(/league/);
  });
});

describe("Zwift-subgroepen bij het clubkampioenschap", () => {
  const event = { eventSubgroups: [{ id: 11, subgroupLabel: "A" }, { id: 12, subgroupLabel: "A", name: "Women" }] };

  it("raadt geen pen uit het label", () => {
    const groups = mapSubgroups(event, {}, { leagues: CLUB_CHAMPIONSHIP_LEAGUES, guess: false });
    expect(groups.map((g) => g.league)).toEqual([null, null]);
  });

  it("neemt de bevestigde indeling over", () => {
    const map = leagueMapSchemaFor(CLUB_CHAMPIONSHIP_LEAGUES).parse({ "11": "A", "12": "Dames" });
    const groups = mapSubgroups(event, map, { leagues: CLUB_CHAMPIONSHIP_LEAGUES, guess: false });
    expect(groups.map((g) => g.league)).toEqual(["A", "Dames"]);
  });

  it("weigert een vELO-league in een kampioenschapsindeling", () => {
    expect(leagueMapSchemaFor(CLUB_CHAMPIONSHIP_LEAGUES).safeParse({ "11": "DIAMOND-RUBY" }).success).toBe(false);
  });
});

describe("editie van het clubkampioenschap", () => {
  const spec = {
    kind: "clubkampioenschap" as const,
    seasonSlug: "ck",
    number: 1,
    slug: "kampioenschap",
    title: "Kampioenschap",
    dateKey: "2027-01-17",
    firstStartLocal: "19:30",
    parts: CLUB_CHAMPIONSHIP_PARTS,
  };

  it("heeft een scratch en een puntenrace", () => {
    expect(validateEditionSpec(spec)).toEqual([]);
    const edition = generateEdition(spec)!;
    expect(edition.parts.map((p) => [p.discipline, p.title])).toEqual([
      ["scratch", "Scratch"],
      ["crit", "Puntenrace"],
    ]);
    // Scratch 20 min + 10 pauze, dan de puntenrace om 20:00 lokaal (wintertijd).
    expect(edition.parts[1].startAtIso).toBe("2027-01-17T19:00:00.000Z");
  });

  it("weigert de Omnium-onderdelen", () => {
    const errors = validateEditionSpec({
      ...spec,
      parts: [...CLUB_CHAMPIONSHIP_PARTS, { discipline: "sprint", title: "Sprint", durationMinutes: 10, breakMinutes: 0 }],
    });
    expect(errors.join(" ")).toMatch(/hoort niet bij/);
  });

  it("vraagt bij het Omnium nog steeds vier onderdelen", () => {
    expect(validateEditionSpec({ ...spec, kind: "omnium" }).join(" ")).toMatch(/ontbreekt: prologue/);
  });
});

describe("definitieve stand", () => {
  it("is definitief als de onderdelen van de editie binnen zijn", () => {
    const done = ["scratch", "crit"] as const;
    expect(scoreStoredEdition([], [...done], DEFAULT_SCORING, done).isProvisional).toBe(false);
    expect(scoreStoredEdition([], ["scratch"], DEFAULT_SCORING, done).isProvisional).toBe(true);
    // Het Omnium vraagt nog steeds alle vier.
    expect(scoreStoredEdition([], [...done], DEFAULT_SCORING).isProvisional).toBe(true);
  });
});

describe("weergave per pen", () => {
  const parts = [
    { id: "s", discipline: "scratch" as const, title: "Scratch" },
    { id: "p", discipline: "crit" as const, title: "Puntenrace" },
  ];

  it("zet de pennen in de volgorde van het seizoen en sorteert de uitslag", () => {
    const pens = championshipPens({
      leagues: CLUB_CHAMPIONSHIP_LEAGUES,
      parts,
      entrants: [
        { partId: "s", riderId: "r2", name: "Zoë", zwiftId: "2", league: "Dames" },
        { partId: "s", riderId: "r1", name: "Bram", zwiftId: "1", league: "B" },
        { partId: "p", riderId: "r1", name: "Bram", zwiftId: "1", league: "B" },
        { partId: "s", riderId: "r3", name: "Anna", zwiftId: "3", league: "B" },
      ],
      results: [
        { partId: "s", riderId: "r1", name: "Bram", zwiftId: "1", league: "B", status: "dnf", position: null, points: 0, timeText: null },
        { partId: "s", riderId: "r3", name: "Anna", zwiftId: "3", league: "B", status: "finished", position: 1, points: 40, timeText: "20:01" },
      ],
      standings: [],
    });
    expect(pens.map((p) => p.league)).toEqual(["B", "Dames"]);
    expect(pens[0].startlist.map((r) => r.name)).toEqual(["Anna", "Bram"]);
    expect(pens[0].results[0].rows.map((r) => r.name)).toEqual(["Anna", "Bram"]);
    expect(pens[0].results[1].rows).toEqual([]);
  });

  it("kiest de eerstvolgende editie, anders de laatste", () => {
    const editions = [{ startsAt: "2027-01-10T19:00:00Z" }, { startsAt: "2027-02-10T19:00:00Z" }];
    expect(pickEdition(editions, Date.parse("2027-01-10T22:00:00Z"))).toBe(editions[0]);
    expect(pickEdition(editions, Date.parse("2027-01-20T00:00:00Z"))).toBe(editions[1]);
    expect(pickEdition(editions, Date.parse("2027-03-01T00:00:00Z"))).toBe(editions[1]);
    expect(pickEdition([], 0)).toBeNull();
  });
});
