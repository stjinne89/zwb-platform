import { describe, expect, it } from "vitest";
import { mapZwiftEvent } from "@/lib/events/zwift-route";
import { ownRidePrefillFromZwift } from "@/lib/training/own-ride-zwift";

/** Route 2128890027 = Tempus Fugit (17,231 km vlak); zie zwift-route.test.ts. */
const TEMPUS_FUGIT_ROUTE_ID = 2128890027;

function event(overrides: Record<string, unknown>) {
  const info = mapZwiftEvent({
    id: 5683801,
    name: "Testevent",
    eventStart: "2026-12-14T18:00:00.000+0000",
    routeId: TEMPUS_FUGIT_ROUTE_ID,
    laps: 2,
    ...overrides,
  });
  if (!info) throw new Error("geen event");
  return info;
}

describe("ownRidePrefillFromZwift", () => {
  it("zet de start om naar Amsterdamse datum en tijd", () => {
    const prefill = ownRidePrefillFromZwift(event({ eventType: "GROUP_RIDE" }));
    expect(prefill.date).toBe("2026-12-14");
    expect(prefill.time).toBe("19:00");
    expect(prefill.title).toBe("Testevent");
    expect(prefill.zwiftEventId).toBe(5683801);
    expect(prefill.externalUrl).toBe("https://www.zwift.com/events/view/5683801");
  });

  it("neemt in de zomer de zomertijd", () => {
    const prefill = ownRidePrefillFromZwift(
      event({ eventType: "GROUP_RIDE", eventStart: "2026-07-01T17:30:00.000+0000" }),
    );
    expect(prefill.time).toBe("19:30");
  });

  it("neemt de vroegste subgroep als start", () => {
    const prefill = ownRidePrefillFromZwift(
      event({
        eventType: "RACE",
        eventSubgroups: [
          { id: 2, subgroupLabel: "B", eventSubgroupStart: "2026-12-14T18:01:00.000+0000" },
          { id: 1, subgroupLabel: "A", eventSubgroupStart: "2026-12-14T18:00:00.000+0000" },
        ],
      }),
    );
    expect(prefill.time).toBe("19:00");
  });

  it("een groepsrit is duur, met de duur uit de route", () => {
    const prefill = ownRidePrefillFromZwift(event({ eventType: "GROUP_RIDE" }));
    expect(prefill.effort).toBe("duur");
    // Twee ronden Tempus Fugit (~35 km vlak) op ruim 41 km/u: rond de 50 minuten.
    expect(prefill.durationMinutes).toBeGreaterThanOrEqual(45);
    expect(prefill.durationMinutes).toBeLessThanOrEqual(60);
    expect(prefill.durationMinutes! % 5).toBe(0);
  });

  it("een race is zwaar", () => {
    const prefill = ownRidePrefillFromZwift(event({ eventType: "RACE" }));
    expect(prefill.effort).toBe("zwaar");
    expect(prefill.durationMinutes).not.toBeNull();
  });

  it("een opgegeven duur gaat voor de schatting", () => {
    const prefill = ownRidePrefillFromZwift(
      event({ eventType: "GROUP_RIDE", durationInSeconds: 75 * 60 }),
    );
    expect(prefill.durationMinutes).toBe(75);
  });

  it("een groepstraining zonder duur staat op een uur tempo", () => {
    const prefill = ownRidePrefillFromZwift(
      event({ eventType: "GROUP_WORKOUT", routeId: null, laps: null }),
    );
    expect(prefill.effort).toBe("tempo");
    expect(prefill.durationMinutes).toBe(60);
  });

  it("laat de zwaarte open als Zwift het soort niet zegt", () => {
    const prefill = ownRidePrefillFromZwift(event({ eventType: "FONDO" }));
    expect(prefill.effort).toBeNull();
  });

  it("houdt de duur binnen het formulier", () => {
    const prefill = ownRidePrefillFromZwift(
      event({ eventType: "GROUP_RIDE", durationInSeconds: 10 * 3600 }),
    );
    expect(prefill.durationMinutes).toBe(480);
  });

  it("zonder route, afstand of duur blijft de duur open", () => {
    const prefill = ownRidePrefillFromZwift(event({ eventType: "GROUP_RIDE", routeId: null }));
    expect(prefill.durationMinutes).toBeNull();
  });
});
