import { describe, expect, it } from "vitest";
import { racedPerTeam, zrlSeasonOfTitle, type RacedRace } from "@/lib/teams/zrl-raced";

const race = (eventId: string, teamId: string, title: string, startAt: string, zwiftEventId: string | null): RacedRace => ({
  eventId,
  teamId,
  title,
  startAt,
  zwiftEventId,
});

describe("zrlSeasonOfTitle", () => {
  it("leest het seizoen uit de titel", () => {
    expect(zrlSeasonOfTitle("ZRL 2026/27 · R2 · W1 · B1 — Team Time Trial")).toBe("2026/27");
    expect(zrlSeasonOfTitle("Clubrit")).toBeNull();
  });
});

describe("racedPerTeam", () => {
  it("telt per team uit de Zwift-uitslag, een renner één keer per race", () => {
    const counts = racedPerTeam({
      races: [
        race("e1", "b1", "ZRL 2026/27 · R1 · W1 · B1", "2026-09-22T18:00:00Z", "100"),
        race("e2", "b1", "ZRL 2026/27 · R1 · W2 · B1", "2026-09-29T18:00:00Z", "101"),
        race("e3", "dev", "ZRL 2026/27 · R1 · W2 · Bdev", "2026-09-29T18:00:00Z", "102"),
      ],
      snapshots: new Map([
        ["100", ["1", "2", "1"]],
        ["101", ["1"]],
        ["102", ["2"]],
      ]),
      wtrl: [],
      wtrlTeamOf: new Map(),
    });
    expect(counts.get("1")).toEqual({ b1: { races: 2, wtrl: null } });
    expect(counts.get("2")).toEqual({ b1: { races: 1, wtrl: null }, dev: { races: 1, wtrl: null } });
  });

  it("vult een race zonder Zwift-uitslag uit WTRL, op Zwift-event of op week in de laatste ronde", () => {
    const counts = racedPerTeam({
      races: [
        race("e1", "a1", "ZRL 2026/27 · R1 · W1 · A1", "2026-09-22T18:00:00Z", null),
        race("e2", "a1", "ZRL 2026/27 · R2 · W1 · A1", "2026-11-17T19:00:00Z", null),
        race("e3", "a1", "ZRL 2026/27 · R2 · W2 · A1", "2026-11-24T19:00:00Z", "200"),
        race("e4", "a1", "ZRL 2026/27 · R2 · W3 · A1", "2026-12-01T19:00:00Z", null),
      ],
      snapshots: new Map(),
      wtrl: [
        { race: 1, importedAt: "2026-11-25T10:00:00Z", teams: [{ name: "ZWB Cycling A", riders: [{ zwiftId: 7 }] }] },
        {
          race: 2,
          importedAt: "2026-11-25T10:00:00Z",
          teams: [
            { name: "ZWB Cycling A", zwiftEventId: "200", riders: [{ zwiftId: "7" }, { zwiftId: null }] },
            { name: "Ander team", zwiftEventId: "200", riders: [{ zwiftId: "8" }] },
          ],
        },
        // Race 3 van de ronde staat nog niet in de import: W3 telt niet.
      ],
      wtrlTeamOf: new Map([["ZWB Cycling A", "a1"]]),
    });
    // R1 W1 hoort niet bij de ingelezen ronde; R2 W1 op week, R2 W2 op Zwift-event.
    expect(counts.get("7")).toEqual({ a1: { races: 2, wtrl: null } });
    expect(counts.has("8")).toBe(false);
  });

  it("gebruikt geen Zwift-uitslag van een event dat twee ZWB-teams delen", () => {
    const counts = racedPerTeam({
      races: [
        race("e1", "a", "ZRL 2026/27 · R2 · W1 · A", "2026-11-17T19:00:00Z", "300"),
        race("e2", "b2", "ZRL 2026/27 · R2 · W1 · B2", "2026-11-17T19:00:00Z", "300"),
      ],
      snapshots: new Map([["300", ["1", "2"]]]),
      wtrl: [
        {
          race: 1,
          importedAt: "2026-11-25T10:00:00Z",
          teams: [
            { name: "ZWB A", zwiftEventId: "300", riders: [{ zwiftId: "1" }] },
            { name: "ZWB B2", zwiftEventId: "300", riders: [{ zwiftId: "2" }] },
          ],
        },
      ],
      wtrlTeamOf: new Map([
        ["ZWB A", "a"],
        ["ZWB B2", "b2"],
      ]),
    });
    expect(counts.get("1")).toEqual({ a: { races: 1, wtrl: null } });
    expect(counts.get("2")).toEqual({ b2: { races: 1, wtrl: null } });
  });

  it("neemt het WTRL-aantal voor wie op het roster staat, plus races na de import", () => {
    const counts = racedPerTeam({
      races: [
        // De Race of Truth: wel in de Zwift-uitslag, niet bij WTRL.
        race("e1", "b1", "ZRL 2026/27 · R1 · W1 · B1", "2026-09-22T18:00:00Z", "100"),
        race("e2", "b1", "ZRL 2026/27 · R1 · W2 · B1", "2026-09-29T18:00:00Z", "101"),
        race("e3", "b1", "ZRL 2026/27 · R2 · W3 · B1", "2026-12-01T19:00:00Z", "102"),
      ],
      snapshots: new Map([
        ["100", ["1", "9"]],
        ["101", ["1", "9"]],
        ["102", ["1"]],
      ]),
      wtrl: [],
      wtrlTeamOf: new Map(),
      official: new Map([["b1", { importedAt: "2026-11-25T10:00:00Z", riders: new Map([["1", 1], ["5", 0]]) }]]),
    });
    expect(counts.get("1")).toEqual({ b1: { races: 2, wtrl: 1 } });
    expect(counts.get("5")).toEqual({ b1: { races: 0, wtrl: 0 } });
    // Niet (meer) op het WTRL-roster: de eigen telling.
    expect(counts.get("9")).toEqual({ b1: { races: 2, wtrl: null } });
  });
});
