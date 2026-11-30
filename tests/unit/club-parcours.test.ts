import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchZwiftPublicEvent = vi.fn();
const registerZwiftRoute = vi.fn();

vi.mock("@/lib/events/zwift-route", () => ({
  fetchZwiftPublicEvent: (...args: unknown[]) => fetchZwiftPublicEvent(...args),
}));
vi.mock("@/lib/events/zwift-event-fields", () => ({
  // Het opgehaalde event is in deze tests al de set velden.
  zwiftEventFields: (event: unknown) => event,
}));
vi.mock("@/lib/events/zrl-route-sync", () => ({
  registerZwiftRoute: (...args: unknown[]) => registerZwiftRoute(...args),
}));

const { normalizeParcours, parcoursChange, refreshClubParcours } = await import(
  "@/lib/events/club-parcours"
);

// De Monday Ride van 30 november 2026: op ZWB nog het parcours van de week ervoor.
const LONDON = {
  zwift_route_id: 2836167073,
  laps: 1,
  distance_km: 31.69,
  elevation_m: 211,
  location: "Zwift · London",
};
const BON_VOYAGE = {
  zwift_route_id: 2143464829,
  laps: 1,
  distance_km: 42.1,
  elevation_m: 300,
  location: "Zwift · France",
};
const event = (parcours: typeof LONDON, gpx_path: string | null = null) => ({ ...parcours, gpx_path });

describe("normalizeParcours", () => {
  it("maakt van de tekst van numeric en bigint een getal", () => {
    expect(
      normalizeParcours({ zwift_route_id: "2836167073", laps: 1, distance_km: "31.69", elevation_m: 211, location: "" }),
    ).toEqual({ ...LONDON, location: null });
  });
});

describe("parcoursChange", () => {
  it("zet een veranderd parcours op Zwift over het event heen", () => {
    expect(parcoursChange(event(LONDON), LONDON, BON_VOYAGE)).toEqual({ update: BON_VOYAGE, store: true });
  });

  it("werkt een event van vóór het ijkpunt bij als het afwijkt", () => {
    expect(parcoursChange(event(LONDON), null, BON_VOYAGE)).toEqual({ update: BON_VOYAGE, store: true });
  });

  it("laat een aanpassing met de hand staan zolang Zwift niet verandert", () => {
    expect(parcoursChange(event(BON_VOYAGE), LONDON, LONDON)).toEqual({ update: null, store: false });
  });

  it("bewaart alleen het ijkpunt als het event al klopt", () => {
    expect(parcoursChange(event(BON_VOYAGE), LONDON, BON_VOYAGE)).toEqual({ update: null, store: true });
  });

  it("laat alles staan als Zwift geen bekende route geeft", () => {
    const unknown = { zwift_route_id: null, laps: null, distance_km: null, elevation_m: null, location: null };
    expect(parcoursChange(event(LONDON), LONDON, unknown)).toEqual({ update: null, store: false });
  });

  it("houdt de afstand en hoogtemeters van een geüploade GPX", () => {
    expect(parcoursChange(event(LONDON, "gpx/rit.gpx"), LONDON, BON_VOYAGE)).toEqual({
      update: { zwift_route_id: 2143464829, laps: 1, location: "Zwift · France" },
      store: true,
    });
  });
});

type Call = { table: string; op: string; values?: unknown; filters: Array<[string, unknown]> };

function fakeAdmin(events: Array<Record<string, unknown>>) {
  const calls: Call[] = [];
  const admin = {
    from: (table: string) => ({
      select: () => ({ in: async () => ({ data: events, error: null }) }),
      update: (values: unknown) => {
        const call: Call = { table, op: "update", values, filters: [] };
        calls.push(call);
        const chain = {
          eq: (column: string, value: unknown) => {
            call.filters.push([column, value]);
            return chain;
          },
          then: (resolve: (value: { error: null }) => void) => resolve({ error: null }),
        };
        return chain;
      },
    }),
  } as never;
  return { admin, calls };
}

describe("refreshClubParcours", () => {
  const NOW = new Date("2026-11-30T16:40:00Z");

  beforeEach(() => {
    fetchZwiftPublicEvent.mockReset();
    registerZwiftRoute.mockReset();
  });

  it("zet de Monday Ride van vanavond op het parcours van Zwift", async () => {
    fetchZwiftPublicEvent.mockResolvedValue({
      ok: true,
      event: { ...BON_VOYAGE, route: { routeId: 2143464829, name: "Bon Voyage" } },
    });
    const { admin, calls } = fakeAdmin([
      { id: "e1", title: "ZWB Cycling - Monday Ride", start_at: "2026-11-30T18:35:00Z", gpx_path: null, ...LONDON },
    ]);

    const result = await refreshClubParcours(
      admin,
      [{ external_id: "5815454", published_event_id: "e1", zwift_parcours: null }],
      NOW,
    );

    expect(fetchZwiftPublicEvent).toHaveBeenCalledWith(5815454);
    expect(registerZwiftRoute).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ checked: 1, updated: ["ZWB Cycling - Monday Ride → Bon Voyage"], notes: [] });
    expect(calls).toEqual([
      { table: "events", op: "update", values: BON_VOYAGE, filters: [["id", "e1"]] },
      {
        table: "external_event_candidates",
        op: "update",
        values: { zwift_parcours: BON_VOYAGE },
        filters: [
          ["source", "zwift"],
          ["external_id", "5815454"],
        ],
      },
    ]);
  });

  it("laat een begonnen rit liggen", async () => {
    const { admin, calls } = fakeAdmin([
      { id: "e1", title: "Rit", start_at: "2026-11-30T16:00:00Z", gpx_path: null, ...LONDON },
    ]);

    const result = await refreshClubParcours(
      admin,
      [{ external_id: "5815454", published_event_id: "e1", zwift_parcours: null }],
      NOW,
    );

    expect(fetchZwiftPublicEvent).not.toHaveBeenCalled();
    expect(result.checked).toBe(0);
    expect(calls).toEqual([]);
  });

  it("meldt het als Zwift het event niet geeft", async () => {
    fetchZwiftPublicEvent.mockResolvedValue({ ok: false, error: "Zwift gaf status 500." });
    const { admin, calls } = fakeAdmin([
      { id: "e1", title: "Rit", start_at: "2026-12-07T18:35:00Z", gpx_path: null, ...LONDON },
    ]);

    const result = await refreshClubParcours(
      admin,
      [{ external_id: "1", published_event_id: "e1", zwift_parcours: LONDON }],
      NOW,
    );

    expect(result).toEqual({ checked: 0, updated: [], notes: ["Rit: Zwift gaf status 500."] });
    expect(calls).toEqual([]);
  });
});
