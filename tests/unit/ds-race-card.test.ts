import { describe, expect, it } from "vitest";
import { dsRaceCard, dsRaceCardFilename, sauceRouteName } from "@/lib/ds/race-card";
import type { BriefingSegment } from "@/lib/race-briefing/route";

// De kaart moet door de controle van de Director Sportif komen
// (race-card.mjs validateCard/importCard, v0.74.2): een id, een route, items
// met een eindige km, en soorten die de mod kent.
const DS_KINDS = ["sprint", "kom", "climb", "arch", "finish"];

const segment = (over: Partial<BriefingSegment>): BriefingSegment => ({
  kind: "sprint",
  slug: "tower-sprint",
  startKm: 7.7,
  endKm: 8.02,
  name: "Tower Sprint",
  pass: 1,
  passes: 1,
  ...over,
});

const base = {
  eventId: "e1",
  title: "ZRL Week 3",
  startAt: "2026-10-06T18:20:00.000Z",
  routeName: "Urumaze",
  totalKm: 26.8,
  segmentIds: new Map([["tower-sprint", "1065262910"]]),
  arches: [],
};

describe("dsRaceCard", () => {
  it("maakt een kaart die de Director Sportif inleest", () => {
    const card = dsRaceCard({
      ...base,
      format: "points",
      segments: [
        segment({}),
        segment({ kind: "kom", slug: "pain-cavern", name: "Pain Cavern", startKm: 3.2, endKm: 5.3 }),
        segment({ kind: "lap", slug: "urumaze-lap", name: "Urumaze Lap", startKm: 0, endKm: 13 }),
      ],
      arches: [
        { km: 0, label: "start", reward: "aero" },
        { km: 8.02, label: "sprint Tower", reward: null },
      ],
    });
    expect(card).toMatchObject({ cardVersion: "1.1", id: "club-e1", route: "Urumaze", date: "2026-10-06", distanceKm: 26.8 });
    for (const item of card.items) {
      expect(DS_KINDS).toContain(item.kind);
      expect(Number.isFinite(item.km)).toBe(true);
    }
    expect(card.items.map((item) => [item.km, item.kind])).toEqual([
      [0, "arch"],
      [3.2, "kom"],
      [7.7, "sprint"],
      [8.02, "arch"],
      [26.8, "finish"],
    ]);
    expect(card.items[0]).toMatchObject({ name: "Start pens", gives: "AERO" });
    expect(card.items[2]).toMatchObject({ lengthKm: 0.32, scored: true, segmentId: "1065262910" });
    expect(card.items[3]).toMatchObject({ gives: "RANDOM" });
    expect(card.items[1]).not.toHaveProperty("segmentId");
  });

  it("geeft geen punten op sprints bij scratch en TTT, wel op de finish bij scratch", () => {
    const scratch = dsRaceCard({ ...base, format: "scratch", segments: [segment({})] });
    expect(scratch.items.find((item) => item.kind === "sprint")?.scored).toBe(false);
    expect(scratch.items.at(-1)).toMatchObject({ kind: "finish", scored: true });
    const ttt = dsRaceCard({ ...base, format: "ttt", segments: [segment({})] });
    expect(ttt.items.at(-1)?.scored).toBe(false);
  });

  it("nummert een sprint die meer dan eens langskomt, en laat een sprint op de streep aan de finish", () => {
    const card = dsRaceCard({
      ...base,
      format: "points",
      segments: [
        segment({ pass: 1, passes: 2 }),
        segment({ pass: 2, passes: 2, startKm: 26.5, endKm: 26.8 }),
      ],
    });
    expect(card.items.map((item) => item.name)).toEqual(["Tower Sprint (1)", "Finish"]);
  });

  it("vertaalt de powerups naar de namen van de mod", () => {
    const card = dsRaceCard({
      ...base,
      format: "race",
      segments: [],
      arches: [
        { km: 2, label: "a", reward: "draft" },
        { km: 3, label: "b", reward: "feather" },
        { km: 4, label: "c", reward: "xp" },
      ],
    });
    expect(card.items.filter((item) => item.kind === "arch").map((item) => item.gives)).toEqual(["VAN", "FEATHER", "XP"]);
  });
});

describe("dsRaceCardFilename", () => {
  it("maakt een veilige bestandsnaam", () => {
    expect(dsRaceCardFilename("Dos d'Âne Loop", "2026-10-06T18:20:00Z")).toBe("racekaart-2026-10-06-dos-d-ane-loop.json");
    expect(dsRaceCardFilename("", null)).toBe("racekaart-route.json");
  });
});

describe("sauceRouteName", () => {
  it("laat de wereld weg bij Watopia, zoals Sauce de route noemt", () => {
    expect(sauceRouteName("Watopia Figure 8 Reverse", "watopia")).toBe("Figure 8 Reverse");
    expect(sauceRouteName("Watopia's Waistband", "watopia")).toBe("Watopia's Waistband");
    expect(sauceRouteName("London Loop", "london")).toBe("London Loop");
  });
});

describe("sauceRouteName met de namen uit Sauce", () => {
  it("neemt de naam uit Sauce waar zwift-data afwijkt", () => {
    expect(sauceRouteName("Watopia Pretzel", "watopia", 2494975884)).toBe("The Pretzel");
    expect(sauceRouteName("Richmond UCI Worlds", "richmond", 2196019512)).toBe("2015 Worlds Course");
    expect(sauceRouteName("Watopia Figure 8 Reverse", "watopia", 553661379)).toBe("Figure 8 Reverse");
  });
});
