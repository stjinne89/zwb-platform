import { describe, expect, it } from "vitest";
import {
  NO_CATEGORY,
  NOT_ENTERED,
  provisionalPen,
  provisionalStartlist,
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
    expect(b.map((r) => [r.zwiftId, r.devStatus, r.devSource])).toEqual([
      ["2", "over", "estimate"],
      ["1", "ok", "estimate"],
    ]);
    expect(blocks[2].riders[0].devStatus).toBeNull();
    expect(blocks[3].riders.map((r) => r.devStatus)).toEqual(["ok", "over"]);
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
    expect(b.riders[0]).toEqual(expect.objectContaining({ devStatus: "ok", devSource: "board" }));
  });

  it("volgt na de inschrijving de startlijst", () => {
    const blocks = provisionalStartlist(
      [member("1", { zwiftCategory: "B" }), member("2", { zwiftCategory: "B" })],
      CLUB_CHAMPIONSHIP_LEAGUES,
      new Map([["1", "A"]]),
    );
    expect(blocks.find((b) => b.name === "A")?.riders.map((r) => r.zwiftId)).toEqual(["1"]);
    expect(blocks.find((b) => b.name === NOT_ENTERED)?.riders.map((r) => r.zwiftId)).toEqual(["2"]);
  });
});
