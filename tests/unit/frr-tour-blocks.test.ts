// Een ja op het FRR-tourevent zet elke komende etappe als blok in het schema;
// een slot laat het etappeblok wijken (2026-12-01).

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./fake-db";

vi.mock("@/lib/club", () => ({
  getClub: async () => ({ texts: { shortName: "ZWB" } }),
}));
vi.mock("@/lib/training/active-plan", () => ({
  activeBasePlan: async () => ({ id: "plan-1", trainer_id: null }),
}));
vi.mock("@/lib/training/publish", () => ({
  pushWorkoutToIntervals: async () => ({ connected: false, ok: false }),
  clearHardSessionsForEvent: async () => 0,
}));
vi.mock("@/lib/training/race-pace", () => ({
  loadRacePaceFactor: async () => 1,
}));
vi.mock("@/lib/training/zrl-reservation", () => ({
  syncZrlReservation: async () => null,
}));

const { applyEventBlock, syncEventWorkout } = await import("@/lib/training/events");

const day = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString();
const ME = "lid-1";

function frrEvent(over: Record<string, unknown>) {
  return {
    type: "flamme_rouge",
    end_at: null,
    distance_km: 36,
    elevation_m: 291,
    frr_tour_id: "tour-1",
    frr_stage: null,
    zwift_event_id: null,
    parent_event_id: null,
    ...over,
  };
}

let db: ReturnType<typeof fakeDb>;

beforeEach(() => {
  db = fakeDb({
    events: [
      frrEvent({ id: "tour", title: "FRR Erupt", start_at: day(-1) }),
      frrEvent({ id: "e1", title: "FRR Erupt · Etappe 1", start_at: day(-1), frr_stage: 1, parent_event_id: "tour" }),
      frrEvent({ id: "e2", title: "FRR Erupt · Etappe 2", start_at: day(1), frr_stage: 2, parent_event_id: "tour" }),
      frrEvent({ id: "e3", title: "FRR Erupt · Etappe 3", start_at: day(2), frr_stage: 3, parent_event_id: "tour" }),
      frrEvent({
        id: "e2-1900",
        title: "FRR Erupt · Etappe 2 · 19:00",
        start_at: day(1),
        frr_stage: 2,
        zwift_event_id: 5100001,
        parent_event_id: "e2",
      }),
    ],
    event_rsvps: [],
    training_workouts: [],
    intervals_connections: [],
  });
});

const admin = () => db as unknown as Parameters<typeof applyEventBlock>[0];
/** Zoals de database: een nieuw blok staat op `planned` (kolomdefault). */
const plannedByDefault = () => {
  for (const row of db.tables.training_workouts as Array<{ status?: string }>) row.status ??= "planned";
};
const blockEvents = () =>
  (db.tables.training_workouts as Array<{ event_id: string }>).map((row) => row.event_id).sort();

describe("ja op het FRR-tourevent", () => {
  it("zet elke komende etappe in het schema, niet de tour en geen gereden etappe", async () => {
    const result = await syncEventWorkout(admin(), ME, "tour", "yes");
    expect(result.inserted).toBe(true);
    expect(blockEvents()).toEqual(["e2", "e3"]);
  });

  it("slaat een etappe over waarvoor het lid al een slot heeft", async () => {
    db.tables.event_rsvps.push({ event_id: "e2-1900", profile_id: ME, status: "yes" });
    await syncEventWorkout(admin(), ME, "tour", "yes");
    expect(blockEvents()).toEqual(["e3"]);
  });

  it("laat het etappeblok wijken als het slot later komt", async () => {
    await syncEventWorkout(admin(), ME, "tour", "yes");
    plannedByDefault();
    await applyEventBlock(admin(), ME, "e2-1900", true);
    expect(blockEvents()).toEqual(["e2-1900", "e3"]);
  });

  it("haalt bij nee de etappeblokken weg, maar niet het slotblok", async () => {
    await syncEventWorkout(admin(), ME, "tour", "yes");
    plannedByDefault();
    await applyEventBlock(admin(), ME, "e2-1900", true);
    const result = await syncEventWorkout(admin(), ME, "tour", "no");
    expect(result.removed).toBe(true);
    expect(blockEvents()).toEqual(["e2-1900"]);
  });

  it("geeft geen tweede blok bij een tweede ja", async () => {
    await syncEventWorkout(admin(), ME, "tour", "yes");
    const again = await syncEventWorkout(admin(), ME, "tour", "yes");
    expect(again.inserted).toBe(false);
    expect(blockEvents()).toEqual(["e2", "e3"]);
  });
});
