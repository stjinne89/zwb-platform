import { describe, expect, it } from "vitest";
import { carriedTeams, parseDivisionKey, resolveTeamLabels, type CarriedRow } from "@/lib/zrl-live/team-resolve";

const R3 = "26/27|r3|open|aqua|2|B";

function row(zwiftId: number, label: string, key: string, updatedAt = "2026-11-25T10:00:00Z"): CarriedRow {
  return { zwift_id: zwiftId, team_label: label, league_key: key, updated_at: updatedAt };
}

describe("parseDivisionKey", () => {
  it("leest de nieuwe vorm en weigert de oude", () => {
    expect(parseDivisionKey("26/27|r2|open dev|aqua|2|C")).toEqual({
      season: "26/27",
      round: 2,
      competition: "open dev",
      category: "C",
    });
    expect(parseDivisionKey("26/27|open aqua league|4|B")).toBeNull();
    expect(parseDivisionKey("event:5811085:B")).toBeNull();
  });
});

describe("carriedTeams", () => {
  it("neemt het WTRL-team uit een eerdere ronde van hetzelfde seizoen mee", () => {
    const carried = carriedTeams([row(1, "FCCC Newbees", "26/27|r2|open|aqua|4|B")], R3);
    expect(carried.get(1)).toBe("FCCC Newbees");
  });

  it("houdt open en women, en een ander seizoen, apart", () => {
    const carried = carriedTeams(
      [
        row(1, "ZWB Zwiftladies", "26/27|r2|women|mint|1|B"),
        row(2, "Oud Team", "25/26|r2|open|aqua|4|B"),
        row(3, "Dev Team", "26/27|r2|open dev|aqua|2|B"),
      ],
      R3,
    );
    expect(carried.size).toBe(0);
  });

  it("negeert de huidige sleutel, latere rondes en oude sleutelvormen", () => {
    const carried = carriedTeams(
      [
        row(1, "Al ingedeeld", R3),
        row(2, "Uit de toekomst", "26/27|r4|open|aqua|1|B"),
        row(3, "Oude vorm", "26/27|open aqua league|4|B"),
      ],
      R3,
    );
    expect(carried.size).toBe(0);
  });

  it("kiest de nieuwste ronde, dan dezelfde categorie, dan de laatst bijgewerkte", () => {
    const carried = carriedTeams(
      [
        row(1, "Ronde 1", "26/27|r1|open|aqua|4|B"),
        row(1, "Ronde 2", "26/27|r2|open|aqua|4|B"),
        row(2, "Stratford C1", "26/27|r2|open|aqua|3|C", "2026-11-26T10:00:00Z"),
        row(2, "Stratford B1", "26/27|r2|open|aqua|4|B", "2026-11-25T10:00:00Z"),
        row(3, "Eerder", "26/27|r2|open|aqua|4|B", "2026-11-25T10:00:00Z"),
        row(3, "Later", "26/27|r2|open|aqua|3|B", "2026-11-26T10:00:00Z"),
      ],
      R3,
    );
    expect(carried.get(1)).toBe("Ronde 2");
    expect(carried.get(2)).toBe("Stratford B1");
    expect(carried.get(3)).toBe("Later");
  });

  it("geeft niets voor een divisie zonder nieuwe sleutel", () => {
    expect(carriedTeams([row(1, "X", "26/27|r2|open|aqua|4|B")], "event:1:B").size).toBe(0);
  });
});

describe("resolveTeamLabels", () => {
  const none = new Map<number, string>();

  it("volgt de volgorde indeling, vorig WTRL-team, vertaalde tag, kale tag", () => {
    const labels = resolveTeamLabels({
      entrants: [
        { id: 1, name: "Anna (FCCC)" },
        { id: 2, name: "Bram (FCCC)" },
        { id: 3, name: "Carla [FCCC]" },
        { id: 4, name: "Dirk (KRT)" },
        { id: 5, name: "Eva" },
      ],
      assignments: new Map([[1, "FCCC Newbees"]]),
      carried: new Map([
        [1, "Ander team"],
        [2, "FCCC Newbees"],
      ]),
      own: new Set(),
    });
    expect(labels.get(1)).toBe("FCCC Newbees");
    expect(labels.get(2)).toBe("FCCC Newbees");
    expect(labels.get(3)).toBe("FCCC Newbees");
    expect(labels.get(4)).toBe("KRT");
    expect(labels.get(5)).toBeNull();
  });

  it("vertaalt een tag niet als die in dit veld bij twee teams hoort", () => {
    const labels = resolveTeamLabels({
      entrants: [
        { id: 1, name: "A (BZR)" },
        { id: 2, name: "B (BZR)" },
        { id: 3, name: "C (BZR)" },
      ],
      assignments: none,
      carried: new Map([
        [1, "BZR Lions 13"],
        [2, "BZR Lions 7"],
      ]),
      own: new Set(),
    });
    expect(labels.get(3)).toBe("BZR");
  });

  it("vertaalt bij een duidelijke meerderheid, ook bij een andere spelling van het team", () => {
    const labels = resolveTeamLabels({
      entrants: [
        ...[1, 2, 3, 4].map((id) => ({ id, name: `R${id} (BZR)` })),
        { id: 5, name: "R5 (BZR)" },
        { id: 9, name: "Nieuw (bzr)" },
      ],
      assignments: none,
      carried: new Map([
        [1, "BZR Lions 13"],
        [2, "BZR Lions 13"],
        [3, "bzr lions 13"],
        [4, "BZR LIONS 13"],
        [5, "BZR Lions 7"],
      ]),
      own: new Set(),
    });
    expect(labels.get(9)?.toLowerCase()).toBe("bzr lions 13");
  });

  it("laat eigen renners buiten de vertaling van tags", () => {
    const labels = resolveTeamLabels({
      entrants: [
        { id: 1, name: "Eigen (ZWB)" },
        { id: 2, name: "Ander (ZWB)" },
      ],
      assignments: new Map([[1, "ZWB Cycling B2"]]),
      carried: none,
      own: new Set([1]),
    });
    expect(labels.get(2)).toBe("ZWB");
  });
});
