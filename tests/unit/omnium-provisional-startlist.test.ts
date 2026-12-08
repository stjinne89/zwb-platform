import { describe, expect, it } from "vitest";
import {
  highestCategory,
  NO_CATEGORY,
  NOT_ENTERED,
  provisionalPen,
  provisionalStartlist,
  sortStartlist,
  type ProvisionalMember,
} from "@/lib/omnium/provisional-startlist";
import { CLUB_CHAMPIONSHIP_LEAGUES } from "@/lib/omnium/kinds";
import type { DevRow } from "@/lib/omnium/development";

const member = (id: string, extra: Partial<ProvisionalMember> = {}): ProvisionalMember => ({
  key: id,
  name: `Renner ${id}`,
  profileId: id,
  power: null,
  wtrl: null,
  zwiftId: id,
  sex: "man",
  zwiftCategory: null,
  wtrlCategory: null,
  override: null,
  development: null,
  ...extra,
});

describe("voorlopige startlijst", () => {
  it("zet vrouwen in Dames en de rest op de Zwift-categorie", () => {
    expect(provisionalPen({ sex: "vrouw", zwiftCategory: "A" })).toBe("Dames");
    expect(provisionalPen({ sex: "man", zwiftCategory: "A+" })).toBe("A");
    expect(provisionalPen({ sex: "man", zwiftCategory: "b" })).toBe("B");
    expect(provisionalPen({ sex: null, zwiftCategory: "D" })).toBe("C");
    expect(provisionalPen({ sex: null, zwiftCategory: "E" })).toBe("C");
    expect(provisionalPen({ sex: "man", zwiftCategory: null })).toBeNull();
  });

  it("geeft per pen een blok op zFTP, en wie geen categorie heeft apart", () => {
    const blocks = provisionalStartlist(
      [
        // B Dev: zFTP < 3,74 en zMAP < 4,53 (WTRL-plafond); WTRL-waarden zonder vermogen.
        member("1", { zwiftCategory: "B", wtrl: { zftpWkg: 3.2, zmapWkg: 3.9 } }),
        member("2", { zwiftCategory: "B", wtrl: { zftpWkg: 3.9, zmapWkg: 4.8 } }),
        member("3", { zwiftCategory: "C" }),
        member("4", { sex: "vrouw", zwiftCategory: "C" }),
        member("5", { sex: "vrouw", zwiftCategory: "B" }),
        member("6"),
      ],
      CLUB_CHAMPIONSHIP_LEAGUES,
      null,
    );
    expect(blocks.map((b) => [b.name, b.riders.map((r) => r.zwiftId)])).toEqual([
      ["A", []],
      ["B", ["2", "1"]],
      ["C", ["3"]],
      ["Dames", ["4", "5"]],
      [NO_CATEGORY, ["6"]],
    ]);
    const b = blocks[1].riders;
    expect(b.map((r) => [r.zwiftId, r.dev, r.devSource])).toEqual([
      ["2", false, "estimate"],
      ["1", true, "estimate"],
    ]);
    expect(blocks[2].riders[0].dev).toBeNull();
    expect(blocks[3].riders.map((r) => r.dev)).toEqual([true, false]);
  });

  it("neemt de hoogste van Zwift en WTRL", () => {
    expect(highestCategory("B", "A")).toBe("A");
    expect(highestCategory("A+", "A")).toBe("A+");
    expect(highestCategory(null, "c")).toBe("C");
    expect(highestCategory(null, undefined)).toBeNull();
    expect(provisionalPen({ sex: "man", zwiftCategory: "B", wtrlCategory: "A" })).toBe("A");
    expect(provisionalPen({ sex: null, zwiftCategory: null, wtrlCategory: "B" })).toBe("B");
    expect(provisionalPen({ sex: "vrouw", zwiftCategory: "B", wtrlCategory: "A" })).toBe("Dames");
  });

  it("volgt vóór de inschrijving de handmatige pen, met Dev voor die pen", () => {
    const blocks = provisionalStartlist(
      [
        member("1", { zwiftCategory: "B", override: "Dames" }),
        member("2", { zwiftCategory: "B", override: "Z" }), // geen pen van het seizoen
        member("3", { zwiftCategory: "C", wtrl: { zftpWkg: 3.2, zmapWkg: 3.9 }, override: "B" }),
      ],
      CLUB_CHAMPIONSHIP_LEAGUES,
      null,
    );
    const pen = (name: string) => blocks.find((b) => b.name === name)!.riders;
    expect(pen("Dames").map((r) => [r.zwiftId, r.autoPen, r.override])).toEqual([["1", "B", "Dames"]]);
    expect(pen("B").map((r) => [r.zwiftId, r.override, r.dev])).toEqual([
      ["3", "B", true],
      ["2", null, null],
    ]);
  });

  it("neemt een vastgelegd oordeel over de schatting", () => {
    const known: DevRow = {
      zwiftId: "1", league: "B", zftpWkg: 3.9, zmapWkg: 4.8, zwiftCategory: null, source: "board",
      selfZftpWkg: null, selfZmapWkg: null, development: true, frozenAt: null,
    };
    const [, b] = provisionalStartlist(
      [member("1", { zwiftCategory: "B", wtrl: { zftpWkg: 3.9, zmapWkg: 4.8 }, development: known })],
      CLUB_CHAMPIONSHIP_LEAGUES,
      null,
    );
    expect(b.riders[0]).toEqual(expect.objectContaining({ dev: true, devSource: "board" }));
  });

  it("volgt na de inschrijving de startlijst", () => {
    const blocks = provisionalStartlist(
      [member("1", { zwiftCategory: "B" }), member("2", { zwiftCategory: "B" })],
      CLUB_CHAMPIONSHIP_LEAGUES,
      new Map([["1", "A"]]),
    );
    // Na de inschrijving telt een handmatige pen niet meer.
    expect(
      provisionalStartlist([member("1", { zwiftCategory: "B", override: "C" })], CLUB_CHAMPIONSHIP_LEAGUES, new Map([["1", "B"]]))
        .find((b) => b.name === "B")?.riders[0].override,
    ).toBeNull();
    expect(blocks.find((b) => b.name === "A")?.riders.map((r) => r.zwiftId)).toEqual(["1"]);
    expect(blocks.find((b) => b.name === NOT_ENTERED)?.riders.map((r) => r.zwiftId)).toEqual(["2"]);
  });

  it("kent geen twijfelgevallen: net onder het plafond is Dev, erop niet", () => {
    // B Dev: zFTP < 3,74 en zMAP < 4,53. Vroeger "krap" binnen de foutmarge.
    const [, b] = provisionalStartlist(
      [
        member("1", { zwiftCategory: "B", wtrl: { zftpWkg: 3.73, zmapWkg: 4.52 } }),
        member("2", { zwiftCategory: "B", wtrl: { zftpWkg: 3.74, zmapWkg: 4.0 } }),
        member("3", { zwiftCategory: "B", wtrl: { zftpWkg: 3.5, zmapWkg: null } }),
      ],
      CLUB_CHAMPIONSHIP_LEAGUES,
      null,
    );
    const devOf = Object.fromEntries(b.riders.map((r) => [r.zwiftId, r.dev]));
    expect(devOf).toEqual({ "1": true, "2": false, "3": null });
  });

  it("sorteert op elke kolom, zonder waarde onderaan", () => {
    const [a] = provisionalStartlist(
      [
        member("1", { name: "Cor", zwiftCategory: "A", wtrlCategory: "A", zrs: 700, wtrl: { zftpWkg: 4.6, zmapWkg: 5.5 } }),
        member("2", { name: "Ada", zwiftCategory: "A+", zrs: 900, wtrl: { zftpWkg: 4.3, zmapWkg: 5.2 } }),
        member("3", { name: "Bob", zwiftCategory: "A", wtrlCategory: "B", zrs: null }),
      ],
      CLUB_CHAMPIONSHIP_LEAGUES,
      null,
    );
    const ids = (key: Parameters<typeof sortStartlist>[1], reverse = false) =>
      sortStartlist(a.riders, key, reverse).map((r) => r.zwiftId);
    expect(ids("zftp")).toEqual(["1", "2", "3"]);
    expect(ids("name")).toEqual(["2", "3", "1"]);
    expect(ids("name", true)).toEqual(["1", "3", "2"]);
    expect(ids("zrs")).toEqual(["2", "1", "3"]);
    expect(ids("zrs", true)).toEqual(["1", "2", "3"]);
    expect(ids("zwift")).toEqual(["2", "1", "3"]);
    expect(ids("wtrl")).toEqual(["1", "3", "2"]);
    expect(ids("dev")).toEqual(["2", "1", "3"]);
  });
});
