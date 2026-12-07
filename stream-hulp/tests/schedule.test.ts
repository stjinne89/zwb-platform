import { describe, expect, it } from "vitest";
import { parsePlan } from "../src/protocol.ts";
import { dueSteps, newScheduleMemory, planChanges } from "../src/schedule.ts";

const START = 1_800_000_000_000;
const ITEM = { id: "s1", startAt: START, title: "ZRL" };

describe("OBS vanzelf starten (0386)", () => {
  it("kijkt een minuut voor de start nog eens, en start op de tijd, elk één keer", () => {
    const memory = newScheduleMemory();
    expect(dueSteps([ITEM], START - 120_000, memory)).toEqual([]);
    expect(dueSteps([ITEM], START - 60_000, memory)).toEqual([{ kind: "recheck", item: ITEM }]);
    expect(dueSteps([ITEM], START - 30_000, memory)).toEqual([]);
    expect(dueSteps([ITEM], START, memory)).toEqual([{ kind: "start", item: ITEM }]);
    expect(dueSteps([ITEM], START + 1000, memory)).toEqual([]);
  });

  it("start niet meer als hij meer dan een minuut te laat is", () => {
    expect(dueSteps([ITEM], START + 61_000, newScheduleMemory())).toEqual([{ kind: "missed", item: ITEM }]);
    expect(dueSteps([ITEM], START + 59_000, newScheduleMemory())).toEqual([{ kind: "start", item: ITEM }]);
  });

  it("start niet als de stream voor de tijd uit de planning viel", () => {
    const memory = newScheduleMemory();
    dueSteps([ITEM], START - 60_000, memory);
    expect(dueSteps([], START, memory)).toEqual([]);
  });

  it("ziet wat er bij kwam en wat er wegviel", () => {
    const later = { ...ITEM, id: "s2", startAt: START + 3_600_000 };
    expect(planChanges([ITEM], [ITEM, later])).toEqual({ added: [later], removed: [] });
    expect(planChanges([ITEM, later], [later])).toEqual({ added: [], removed: [ITEM] });
  });

  it("leest de planning uit het antwoord van de app, zonder rommel", () => {
    expect(parsePlan({ ok: true, plan: [ITEM, { id: 3 }, null, { id: "x", startAt: "nu" }] })).toEqual([ITEM]);
    expect(parsePlan({ ok: true, plan: [{ id: "s3", startAt: START }] })).toEqual([{ id: "s3", startAt: START, title: "Stream" }]);
    // Een oude app stuurt geen planning: dan blijft de vorige staan.
    expect(parsePlan({ ok: true })).toBeNull();
    expect(parsePlan(null)).toBeNull();
  });
});
