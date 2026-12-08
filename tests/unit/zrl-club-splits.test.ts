import { describe, expect, it } from "vitest";
import { clubSplitTables, type SplitRace } from "@/lib/zrl-live/club-splits";
import { DEFAULT_SPLIT_SORT, formatGap, formatSplit, nextSplitSort, sortSplitRows } from "@/lib/zrl-live/club-splits-view";

// No Sleep Till Brooklyn: Manhattan Sprint, Center Sprint Rev., Manhattan Sprint
// Rev. en de Brooklyn Bridge KOM, die op de finish ligt.
const NSTB = "104170948";
const SEGMENTS = ["48298920509", "-9223372035799170891", "-9223371988555855299", "1057289440"];
const START = Date.UTC(2026, 11, 8, 19, 3);

function passages(athleteId: number, start: number, seconds: number[]) {
  return seconds.map((s, i) => ({ id: `${athleteId}-${i}`, athleteId, segmentId: SEGMENTS[i], ts: start + s * 1000, elapsed: 60 }));
}

function race(zwiftEventId: string, teams: SplitRace["teams"], riders: Array<{ id: number; label?: string; finish: number; splits: number[]; routeId?: string }>): SplitRace {
  const labels = [...new Set(riders.map((r) => r.label ?? "B"))];
  return {
    zwiftEventId,
    teams,
    data: {
      subgroups: labels.map((label) => ({
        label,
        startAt: START,
        routeId: riders.find((r) => (r.label ?? "B") === label)?.routeId ?? NSTB,
        laps: 1,
        results: riders
          .filter((r) => (r.label ?? "B") === label)
          .map((r) => ({ profileId: r.id, durationMs: r.finish * 1000, finishedAt: START + r.finish * 1000 })),
      })),
      passages: riders.flatMap((r) => [
        // Inrijden over hetzelfde segment vóór de start telt niet.
        { id: `warm-${r.id}`, athleteId: r.id, segmentId: SEGMENTS[0], ts: START - 600_000, elapsed: 50 },
        ...passages(r.id, START, r.splits),
      ]),
    },
  };
}

const members = new Map([
  ["1", { profileId: "p1", name: "Casper" }],
  ["2", { profileId: "p2", name: "Rick" }],
  ["3", { profileId: "p3", name: "Remco" }],
  ["4", { profileId: "p4", name: "Daan" }],
]);

describe("clubSplitTables", () => {
  it("zet ZWB'ers uit verschillende events op dezelfde route in één ranglijst", () => {
    const tables = clubSplitTables({
      races: [
        race("100", [{ id: "tA1", name: "A1" }], [
          { id: 1, label: "A", finish: 2694.3, splits: [485.9, 1009.5, 1639.9, 2694.3] },
          { id: 99, label: "A", finish: 2600, splits: [480, 1000, 1600, 2600] },
        ]),
        race("200", [{ id: "tB1", name: "B1" }], [{ id: 2, finish: 2836.2, splits: [512.2, 1062.7, 1723.4, 2836.2] }]),
      ],
      members,
    });
    expect(tables).toHaveLength(1);
    const [table] = tables;
    // De KOM op de finish vervalt; de renner van een andere club (99) staat er niet in.
    expect(table.columns.map((c) => c.name)).toEqual(["Manhattan Sprint", "Center Sprint Reverse", "Manhattan Sprint Reverse"]);
    expect(table.rows.map((r) => [r.name, r.team, r.finish])).toEqual([
      ["Casper", "A1", 2694.3],
      ["Rick", "B1", 2836.2],
    ]);
    expect(table.rows[0].splits).toEqual([485.9, 1009.5, 1639.9]);
  });

  it("splitst per route en kiest bij een gedeeld event het team uit de opstelling, anders de categorie", () => {
    const tables = clubSplitTables({
      races: [
        race(
          "300",
          [
            { id: "tA2", name: "A2" },
            { id: "tB2", name: "B2" },
          ],
          [
            { id: 3, label: "A", finish: 3184, splits: [587, 1217, 1968, 3184] },
            { id: 4, label: "B", finish: 2946.3, splits: [530.4, 1097.9, 1789, 2946.3] },
          ],
        ),
        race("400", [{ id: "tC", name: "ZRL C" }], [{ id: 2, label: "C", finish: 1950, splits: [400], routeId: "3314406972" }]),
      ],
      members,
      lineupTeams: new Map([["p4", ["tB2"]]]),
    });
    expect(tables.map((t) => t.routeId)).toEqual([NSTB, "3314406972"]);
    expect(tables[0].rows.map((r) => [r.name, r.team])).toEqual([
      ["Daan", "B2"],
      ["Remco", "A2"],
    ]);
  });

  it("laat een ontbrekende passage leeg", () => {
    const [table] = clubSplitTables({
      races: [
        race("100", [{ id: "tA1", name: "A1" }], [
          { id: 1, finish: 2694.3, splits: [485.9, 1009.5, 1639.9, 2694.3] },
          { id: 2, finish: 2836.2, splits: [512.2] },
        ]),
      ],
      members,
    });
    expect(table.rows[1].splits).toEqual([512.2, null, null]);
  });
});

describe("sortSplitRows", () => {
  const rows = [
    { zwiftId: "1", profileId: "p1", name: "Casper", team: "A1", splits: [490, null], finish: 2694 },
    { zwiftId: "2", profileId: "p2", name: "Bart", team: "B1", splits: [480, 1000], finish: 2836 },
    { zwiftId: "3", profileId: "p3", name: "Anna", team: null, splits: [500, 990], finish: 2900 },
  ];

  it("sorteert op eindtijd, een tussentijd of naam, met lege waarden onderaan", () => {
    expect(sortSplitRows(rows, DEFAULT_SPLIT_SORT).map((r) => r.name)).toEqual(["Casper", "Bart", "Anna"]);
    expect(sortSplitRows(rows, { key: 0, direction: "asc" }).map((r) => r.name)).toEqual(["Bart", "Casper", "Anna"]);
    expect(sortSplitRows(rows, { key: 1, direction: "desc" }).map((r) => r.name)).toEqual(["Bart", "Anna", "Casper"]);
    expect(sortSplitRows(rows, { key: "name", direction: "asc" }).map((r) => r.name)).toEqual(["Anna", "Bart", "Casper"]);
    expect(sortSplitRows(rows, { key: "team", direction: "desc" }).map((r) => r.name)).toEqual(["Bart", "Casper", "Anna"]);
  });

  it("draait dezelfde kolom om en begint een nieuwe oplopend", () => {
    expect(nextSplitSort(DEFAULT_SPLIT_SORT, "finish")).toEqual({ key: "finish", direction: "desc" });
    expect(nextSplitSort({ key: "finish", direction: "desc" }, 2)).toEqual({ key: 2, direction: "asc" });
  });
});

describe("formatSplit", () => {
  it("toont minuten en tienden, met uren vanaf een uur", () => {
    expect(formatSplit(2694.3)).toBe("44:54.3");
    expect(formatSplit(485.94)).toBe("8:05.9");
    expect(formatSplit(3725)).toBe("1:02:05.0");
    expect(formatGap(18.8)).toBe("+18.8");
    expect(formatGap(69.2)).toBe("+1:09.2");
  });
});
