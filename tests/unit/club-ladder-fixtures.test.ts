import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/training/events", () => ({
  syncEventWorkout: vi.fn(async (_admin: unknown, _profile: string, _event: string, status: string) => ({
    inserted: status === "yes",
    removed: status === "no",
    pushed: false,
  })),
}));
vi.mock("@/lib/training/replan", () => ({ requestReplan: vi.fn(async () => ({ started: false })) }));
// Geen echte Zwift-verzoeken: zonder eigen stub kent Zwift het event niet.
vi.mock("@/lib/events/zwift-route", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/events/zwift-route")>()),
  fetchZwiftPublicEvent: vi.fn(async () => ({ ok: false, error: "test" })),
}));

import {
  activeLadderTeamIds,
  ladderEventFields,
  ladderFixtureMatches,
  ladderLineup,
  ladderOpponentFromTitle,
} from "@/lib/club-ladder/fixture-events";
import { LadderLoginError, parseLadderFixturePage } from "@/lib/club-ladder/fixture-page";
import { ladderRaceLinks } from "@/lib/events/race-links";
import type { ZwiftEventInfo } from "@/lib/events/zwift-route";
import { syncLadderFixtures } from "@/lib/club-ladder/fixture-sync";
import { parseClubLadderSummary, type ClubLadderFixture, type ClubLadderSummary } from "@/lib/club-ladder/summary";
import { clubLadderResultFromSummary } from "@/lib/team-results/sync";
import { parseLadderTeamResults, recentRacedResults, routeNameFromMatchlist } from "@/lib/club-ladder/team-history";
import {
  dayRow,
  fixturePage,
  fixtureRow,
  ladderRow,
  ladderSection,
  summaryPage,
  teamResultRow,
  teamResultsPage,
} from "../fixtures/club-ladder";

const stay = { cls: "staticMove" } as const;
const MUCKLE_YIN = 3662705581;
const INNSBRUCKRING = 2592027600;

const zwiftEvent = (laps: number, routeId: number) => ({ eventId: 5821766, laps, routeId, subgroups: [] }) as unknown as ZwiftEventInfo;

function fixture(overrides: Partial<ClubLadderFixture> = {}): ClubLadderFixture {
  return {
    fixtureId: 17729,
    date: "2026-11-06",
    time: "18:30",
    startsAt: "2026-11-06T18:30:00Z",
    home: "ZWBeasts",
    away: "Galaxy Avengers",
    homeId: 164,
    awayId: 567,
    route: "The Muckle Yin",
    powerups: ["FEATHER", "DRAFT"],
    ...overrides,
  };
}

const page = (home: Array<[number, string, number | null]>) =>
  parseLadderFixturePage(
    fixturePage({
      route: "The Muckle Yin",
      laps: 1,
      km: 23.57,
      home: home.map(([zwiftId, name, position]) => ({ zwiftId, name, position })),
      away: [{ zwiftId: 3327689, name: "Marnix van Zetten [GXY]", position: 1 }],
    }),
  );

describe("ladderwedstrijden lezen", () => {
  it("leest wedstrijdnummer en team-ID's uit de stand", () => {
    const html = summaryPage(
      [dayRow("2026-11-06"), fixtureRow("18:30", "ZWBeasts", "Galaxy Avengers", "The Muckle Yin", ["FEATHER"], false, { fixtureId: 17729, homeId: 164, awayId: 567 })],
      [ladderSection("EMEA", [ladderRow(1, "Galaxy Avengers", [], stay)])],
    );
    expect(parseClubLadderSummary(html).fixtures[0]).toMatchObject({
      fixtureId: 17729,
      homeId: 164,
      awayId: 567,
      startsAt: "2026-11-06T18:30:00Z",
    });
  });

  it("leest route, rondes en aanmeldingen per ploeg, zonder de samengevoegde tabel", () => {
    const parsed = page([
      [619970, "T ako [ZWB]", 1],
      [2650151, "Bart de Groot [ZWB]", 2],
      [555, "Reserve [ZWB]", null],
    ]);
    expect(parsed).toMatchObject({ zwiftEventId: 5772909, routeName: "The Muckle Yin", laps: 1, km: 23.57 });
    expect(parsed.home.map((rider) => rider.zwiftId)).toEqual([619970, 2650151, 555]);
    expect(parsed.away).toEqual([{ zwiftId: 3327689, name: "Marnix van Zetten [GXY]", position: 1 }]);
    expect(ladderLineup(parsed, "home").map((rider) => rider.name)).toEqual(["T ako [ZWB]", "Bart de Groot [ZWB]"]);
  });
});

describe("wedstrijd naar event", () => {
  const teams = [
    { id: "beasts", name: "ZWBeasts" },
    { id: "bullets", name: "ZWBullets" },
  ];

  it("leest de uitslagen van één team met datum, route zonder rondes en fase", () => {
    const html = teamResultsPage([
      {
        label: "Wednesday, October 28, 2026",
        rows: [teamResultRow({ id: 17777, time: "19:15", home: "DIRTy Beasts", homeScore: 33, awayScore: 22, away: "Galaxy Avengers", route: "Park Perimeter Reverse 2 laps" })],
      },
      {
        label: "Friday, October 3, 2026",
        rows: [
          teamResultRow({ id: 17190, time: "9:30", home: "Galaxy Avengers", homeScore: 0, awayScore: 1, away: "X", route: "Coastal Crown Loop 1 lap", stage: "Forfeit" }),
          teamResultRow({ id: 17158, time: "20:00", home: "Galaxy Avengers", homeScore: 28, awayScore: 27, away: "Y", route: "Legends and Lava 24.66 kms" }),
        ],
      },
    ]);
    const results = parseLadderTeamResults(html);
    expect(results).toEqual([
      { resultId: 17777, date: "2026-10-28", time: "19:15", route: "Park Perimeter Reverse", challenger: "DIRTy Beasts", challengerScore: 33, opponent: "Galaxy Avengers", opponentScore: 22, stage: "Finished" },
      { resultId: 17190, date: "2026-10-03", time: "09:30", route: "Coastal Crown Loop", challenger: "Galaxy Avengers", challengerScore: 0, opponent: "X", opponentScore: 1, stage: "Forfeit" },
      { resultId: 17158, date: "2026-10-03", time: "20:00", route: "Legends and Lava", challenger: "Galaxy Avengers", challengerScore: 28, opponent: "Y", opponentScore: 27, stage: "Finished" },
    ]);
    expect(recentRacedResults(results, 1).map((r) => r.resultId)).toEqual([17777]);
    expect(recentRacedResults(results).map((r) => r.resultId)).toEqual([17777, 17158]);
    expect(routeNameFromMatchlist("Astoria Line 8 2 laps")).toBe("Astoria Line 8");
  });

  it("koppelt een wedstrijd aan elk ZWB-team dat meedoet", () => {
    const matches = ladderFixtureMatches(
      [fixture(), fixture({ fixtureId: 2, home: "ZWBullets", away: "ZWBeasts" }), fixture({ fixtureId: null }), fixture({ fixtureId: 3, home: "A", away: "B" })],
      teams,
    );
    expect(matches.map((match) => `${match.fixture.fixtureId}:${match.team.id}:${match.side}`)).toEqual([
      "17729:beasts:home",
      "2:bullets:home",
      "2:beasts:away",
    ]);
  });

  it("vult route, rondes en powerups in", () => {
    const [match] = ladderFixtureMatches([fixture()], teams);
    expect(ladderEventFields(match, null)).toEqual({
      title: "Club Ladder: ZWBeasts – Galaxy Avengers",
      start_at: "2026-11-06T18:30:00.000Z",
      location: "Zwift · Scotland",
      description: "Powerups: Feather, Draft",
      external_url: "https://ladder.cycleracing.club/fixture/17729",
      zwift_route_id: MUCKLE_YIN,
      laps: 1,
      distance_km: 23.7,
      elevation_m: 282,
      club_ladder_opponent: "Galaxy Avengers",
    });
    const [, away] = ladderFixtureMatches([fixture({ fixtureId: 2, home: "ZWBullets", away: "ZWBeasts" })], teams);
    expect(ladderEventFields(away, null).club_ladder_opponent).toBe("ZWBullets");
    // Events van vóór 0302: de tegenstander uit de titel.
    expect(ladderOpponentFromTitle("Club Ladder: ZWBeasts – Galaxy Avengers", "ZWBeasts")).toBe("Galaxy Avengers");
    expect(ladderOpponentFromTitle("Club Ladder: ZWBullets – ZWBeasts", "ZWBeasts")).toBe("ZWBullets");
    expect(ladderOpponentFromTitle("Club Ladder: A – B", "ZWBeasts")).toBeNull();
    expect(ladderEventFields(match, page([]))).toMatchObject({ laps: 1, distance_km: 23.57, zwift_event_id: 5772909 });
  });

  it("neemt de rondes van het Zwift-event en gokt ze niet", () => {
    const [match] = ladderFixtureMatches([fixture({ route: "Innsbruckring" })], teams);
    // Zonder wedstrijdpagina geen rondes: het kleinste rondental binnen de regel (2) was fout.
    expect(ladderEventFields(match, null)).toMatchObject({ zwift_route_id: INNSBRUCKRING, laps: null, distance_km: null, elevation_m: null });
    const innsbruck = parseLadderFixturePage(fixturePage({ route: "Innsbruckring", laps: 2, km: 17.8, home: [], away: [] }));
    expect(ladderEventFields(match, innsbruck)).toMatchObject({ laps: 2, distance_km: 17.8 });
    // Het Zwift-event wordt gereden en gaat voor; de afstand van de pagina hoort dan niet meer.
    const fields = ladderEventFields(match, innsbruck, zwiftEvent(3, INNSBRUCKRING));
    expect(fields.laps).toBe(3);
    expect(fields.distance_km).toBeGreaterThan(25);
    // Een Zwift-event op een andere route telt niet.
    expect(ladderEventFields(match, innsbruck, zwiftEvent(3, MUCKLE_YIN)).laps).toBe(2);
  });

  it("geeft een ladderrace de wedstrijd op de ladder en de route op ZwiftInsider", () => {
    const event = { external_url: "https://ladder.cycleracing.club/fixture/17729", zwift_route_id: MUCKLE_YIN };
    expect(ladderRaceLinks(event, []).map((link) => [link.kind, link.url])).toEqual([
      ["ladder", "https://ladder.cycleracing.club/fixture/17729"],
      ["zwiftinsider", "https://zwiftinsider.com/route/the-muckle-yin"],
    ]);
    const own = [{ key: "x", kind: "zwiftinsider" as const, label: "ZwiftInsider", url: "https://zwiftinsider.com/eigen/" }];
    expect(ladderRaceLinks(event, own).map((link) => link.kind)).toEqual(["ladder"]);
  });

  it("telt een team als actief in de stand of met een wedstrijd", () => {
    const active = activeLadderTeamIds(teams, [{ position: 1, name: "ZWBullets", ladderTeamId: 1, region: "EMEA", form: [], move: null }], [fixture()]);
    expect([...active].sort()).toEqual(["beasts", "bullets"]);
  });

  it("slaat een team van het kerkhof met een geplande wedstrijd over in plaats van een fout", () => {
    const summary = { standings: [], world: [], fixtures: [fixture()], results: [], fetchedAt: "", sourceUrl: "" };
    const source = { id: "s", team_id: "beasts", provider: "club_ladder", source_url: "", match_name: "ZWBeasts", teams: { name: "ZWBeasts", type: "ladder", division: null, is_graveyard: false } };
    expect(() => clubLadderResultFromSummary(source as never, summary)).toThrow(/Wel een wedstrijd gepland/);
  });
});

// Kleine nep-Supabase: genoeg voor select/insert/update/delete/upsert met filters.
type Row = Record<string, unknown>;
function fakeDb(tables: Record<string, Row[]>) {
  let seq = 0;
  class Query {
    private filters: Array<(row: Row) => boolean> = [];
    private op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
    private payload: Row | Row[] | null = null;
    private conflict: string[] = [];
    private one = false;
    constructor(private table: string) {
      tables[table] ??= [];
    }
    select() {
      return this;
    }
    eq(column: string, value: unknown) {
      this.filters.push((row) => String(row[column]) === String(value));
      return this;
    }
    in(column: string, values: unknown[]) {
      this.filters.push((row) => values.map(String).includes(String(row[column])));
      return this;
    }
    not(column: string) {
      this.filters.push((row) => row[column] != null);
      return this;
    }
    gte(column: string, value: string) {
      this.filters.push((row) => Date.parse(String(row[column])) >= Date.parse(value));
      return this;
    }
    insert(payload: Row | Row[]) {
      this.op = "insert";
      this.payload = payload;
      return this;
    }
    update(payload: Row) {
      this.op = "update";
      this.payload = payload;
      return this;
    }
    delete() {
      this.op = "delete";
      return this;
    }
    upsert(payload: Row | Row[], options: { onConflict: string; ignoreDuplicates?: boolean }) {
      this.op = "upsert";
      this.payload = payload;
      this.conflict = options.onConflict.split(",");
      this.ignoreDuplicates = Boolean(options.ignoreDuplicates);
      return this;
    }
    private ignoreDuplicates = false;
    single() {
      this.one = true;
      return this;
    }
    maybeSingle() {
      return this.single();
    }
    private run() {
      const rows = tables[this.table];
      const match = (row: Row) => this.filters.every((filter) => filter(row));
      let data: Row[] = [];
      if (this.op === "select") data = rows.filter(match);
      if (this.op === "insert") {
        data = [this.payload].flat().map((row) => ({ id: `${this.table}-${++seq}`, ...row }) as Row);
        rows.push(...data);
      }
      if (this.op === "update") {
        data = rows.filter(match);
        for (const row of data) Object.assign(row, this.payload);
      }
      if (this.op === "delete") {
        data = rows.filter(match);
        tables[this.table] = rows.filter((row) => !match(row));
      }
      if (this.op === "upsert") {
        for (const payload of [this.payload as Row | Row[]].flat()) {
          const existing = rows.find((row) => this.conflict.every((key) => row[key] === payload[key]));
          if (existing && !this.ignoreDuplicates) Object.assign(existing, payload);
          else if (!existing) rows.push({ ...payload });
        }
      }
      return { data: this.one ? (data[0] ?? null) : data, error: null };
    }
    then<T>(resolve: (value: { data: unknown; error: null }) => T) {
      return Promise.resolve(this.run()).then(resolve);
    }
  }
  return { tables, from: (table: string) => new Query(table) };
}

describe("syncLadderFixtures", () => {
  const now = new Date("2026-11-02T18:00:00Z");
  let db: ReturnType<typeof fakeDb>;
  const summary = (fixtures: ClubLadderFixture[]): ClubLadderSummary => ({
    standings: Array.from({ length: 25 }, (_, i) => ({
      position: i + 1,
      name: i === 0 ? "ZWBeauties" : `Team ${i + 1}`,
      ladderTeamId: i + 1,
      region: "EMEA",
      form: [],
      move: null,
    })),
    world: [],
    fixtures,
    results: [],
    fetchedAt: now.toISOString(),
    sourceUrl: "",
  });

  beforeEach(() => {
    db = fakeDb({
      teams: [
        { id: "beasts", name: "ZWBeasts", type: "ladder", is_graveyard: true },
        { id: "bullets", name: "ZWBullets", type: "ladder", is_graveyard: false },
        { id: "beauties", name: "ZWBeauties", type: "ladder", is_graveyard: true },
      ],
      team_members: [{ team_id: "beasts", profile_id: "bart", role: "captain" }],
      profiles: [
        { id: "tako", zwift_id: "619970" },
        { id: "bart", zwift_id: "2650151" },
      ],
      roster_entries: [{ id: "gast", zwift_id: "777", team_id: "beasts" }],
      zwift_routes: [{ route_id: MUCKLE_YIN }],
      events: [
        { id: "afgezegd", club_ladder_fixture_id: 999, team_id: "beasts", start_at: "2026-11-05T18:00:00Z" },
        { id: "gereden", club_ladder_fixture_id: 998, team_id: "beasts", start_at: "2026-11-02T16:00:00Z" },
      ],
      team_event_lineups: [],
      event_rsvps: [],
    });
  });

  it("zet de wedstrijd met opstelling in de kalender en ruimt een afgezegde op", async () => {
    const asked: string[] = [];
    const result = await syncLadderFixtures(db, summary([fixture()]), {
      cookie: "connect.sid=x",
      now,
      fetchPage: async () => page([[619970, "T ako [ZWB]", 1], [2650151, "Bart de Groot [ZWB]", 2], [777, "Gast", 3], [555, "Reserve", null]]),
      fetchTeamResults: async (team) => {
        asked.push(team);
        return parseLadderTeamResults(
          teamResultsPage([
            {
              label: "Wednesday, October 28, 2026",
              rows: [
                teamResultRow({ id: 17777, time: "19:15", home: "DIRTy Beasts", homeScore: 33, awayScore: 22, away: team, route: "Park Perimeter Reverse 2 laps" }),
                teamResultRow({ id: 17776, time: "18:00", home: team, homeScore: 0, awayScore: 1, away: "Iemand", route: "Castle Crit 6 laps", stage: "Forfeit" }),
              ],
            },
          ]),
        );
      },
    });
    // Geschiedenis van beide ploegen; een opgegeven wedstrijd niet.
    expect(asked).toEqual(["ZWBeasts", "Galaxy Avengers"]);
    expect(result.historyMatches).toBe(2);
    expect(db.tables.club_ladder_matches.map((row) => [row.result_id, row.raced_on, row.route_name])).toEqual([
      [17777, "2026-10-28", "Park Perimeter Reverse"],
    ]);

    expect(result).toMatchObject({ created: 1, removed: 1, lineupRiders: 3, lineupError: null, archived: ["ZWBullets"] });
    expect(result.reactivated.sort()).toEqual(["ZWBeasts", "ZWBeauties"]);
    const event = db.tables.events.find((row) => row.club_ladder_fixture_id === 17729)!;
    expect(event).toMatchObject({ type: "ladder", team_id: "beasts", created_by: "bart", laps: 1, distance_km: 23.57, zwift_route_id: MUCKLE_YIN, zwift_event_id: 5772909 });
    expect(db.tables.events.map((row) => row.id)).not.toContain("afgezegd");
    expect(db.tables.events.map((row) => row.id)).toContain("gereden");
    expect(db.tables.team_event_lineups.map((row) => [row.profile_id ?? row.roster_entry_id, row.slot, row.parent_team_id])).toEqual([
      ["tako", 1, "beasts"],
      ["bart", 2, "beasts"],
      ["gast", 3, "beasts"],
    ]);
    expect(db.tables.event_rsvps.map((row) => [row.profile_id, row.status])).toEqual([
      ["tako", "yes"],
      ["bart", "yes"],
    ]);
    // Voor de matchup: de tegenstander en de aanmeldingen van beide ploegen.
    expect(event.club_ladder_opponent).toBe("Galaxy Avengers");
    expect(db.tables.club_ladder_fixture_signups.map((row) => [row.zwift_id, row.team, row.position])).toEqual([
      [619970, "ZWBeasts", 1],
      [2650151, "ZWBeasts", 2],
      [777, "ZWBeasts", 3],
      [555, "ZWBeasts", null],
      [3327689, "Galaxy Avengers", 1],
    ]);
  });

  it("volgt een gewijzigde opstelling en laat het event staan zonder sessie", async () => {
    const options = { cookie: "connect.sid=x", now, fetchTeamResults: async () => [] };
    await syncLadderFixtures(db, summary([fixture()]), { ...options, fetchPage: async () => page([[619970, "T ako", 1], [2650151, "Bart", 2]]) });
    const second = await syncLadderFixtures(db, summary([fixture()]), { ...options, fetchPage: async () => page([[2650151, "Bart", 1]]) });

    expect(second).toMatchObject({ created: 0, updated: 0, lineupRiders: 1 });
    expect(db.tables.team_event_lineups.map((row) => [row.profile_id, row.slot])).toEqual([["bart", 1]]);
    expect(db.tables.event_rsvps.map((row) => row.profile_id)).toEqual(["bart"]);
    // Aanmeldingen worden vervangen, niet aangevuld.
    expect(db.tables.club_ladder_fixture_signups.map((row) => row.zwift_id)).toEqual([2650151, 3327689]);

    const expired = await syncLadderFixtures(db, summary([fixture()]), {
      ...options,
      fetchPage: async () => {
        throw new LadderLoginError("Ladder-sessie verlopen.");
      },
    });
    expect(expired.lineupError).toMatch(/verlopen/);
    expect(db.tables.events.filter((row) => row.club_ladder_fixture_id === 17729)).toHaveLength(1);
    // Zonder wedstrijdpagina blijven Zwift-event en gelezen afstand staan.
    expect(expired.updated).toBe(0);
    expect(db.tables.events.find((row) => row.club_ladder_fixture_id === 17729)).toMatchObject({ zwift_event_id: 5772909, distance_km: 23.57 });
    expect(db.tables.team_event_lineups).toHaveLength(1);
    expect(db.tables.club_ladder_fixture_signups).toHaveLength(2);

    // Zonder cookie meldt de sync dat de aanmeldingen niet gelezen zijn.
    const noCookie = await syncLadderFixtures(db, summary([fixture()]), { ...options, cookie: null });
    expect(noCookie.lineupError).toMatch(/Geen ladder-sessie/);
  });

  it("haalt de rondes van het bekende Zwift-event, ook zonder sessie", async () => {
    db.tables.zwift_routes.push({ route_id: INNSBRUCKRING });
    db.tables.events.push({
      id: "bullets-race",
      club_ladder_fixture_id: 17729,
      team_id: "beasts",
      start_at: "2026-11-06T18:30:00Z",
      zwift_route_id: INNSBRUCKRING,
      zwift_event_id: 5821766,
      laps: 2,
      distance_km: 17.8,
      elevation_m: 155,
    });
    const asked: number[] = [];
    const result = await syncLadderFixtures(db, summary([fixture({ route: "Innsbruckring" })]), {
      cookie: null,
      now,
      fetchTeamResults: async () => [],
      fetchZwiftEvent: async (id) => {
        asked.push(id);
        return { ok: true, event: zwiftEvent(3, INNSBRUCKRING) };
      },
    });
    expect(asked).toEqual([5821766]);
    expect(result.updated).toBe(1);
    const event = db.tables.events.find((row) => row.id === "bullets-race")!;
    expect(event).toMatchObject({ laps: 3, zwift_event_id: 5821766 });
    expect(Number(event.distance_km)).toBeGreaterThan(25);
  });

  it("logt één keer opnieuw in als de sessie verlopen is", async () => {
    const renewals: Array<string | null> = [];
    const used: string[] = [];
    const result = await syncLadderFixtures(db, summary([fixture()]), {
      cookie: "connect.sid=oud",
      now,
      renewCookie: async (stale) => {
        renewals.push(stale);
        return "connect.sid=nieuw";
      },
      fetchPage: async (_id, cookie) => {
        used.push(cookie);
        if (cookie !== "connect.sid=nieuw") throw new LadderLoginError("Ladder-sessie verlopen.");
        return page([[2650151, "Bart", 1]]);
      },
      fetchTeamResults: async (_team, cookie) => {
        used.push(cookie);
        return [];
      },
    });
    expect(renewals).toEqual(["connect.sid=oud"]);
    expect(used).toEqual(["connect.sid=oud", "connect.sid=nieuw", "connect.sid=nieuw", "connect.sid=nieuw"]);
    expect(result.lineupError).toBeNull();
    expect(result.lineupRiders).toBe(1);
  });

  it("logt zonder bewaarde sessie eerst in, en stopt als dat mislukt", async () => {
    let fetched = 0;
    const ok = await syncLadderFixtures(db, summary([fixture()]), {
      cookie: null,
      now,
      renewCookie: async () => "connect.sid=vers",
      fetchPage: async (_id, cookie) => {
        expect(cookie).toBe("connect.sid=vers");
        return page([[2650151, "Bart", 1]]);
      },
      fetchTeamResults: async () => [],
    });
    expect(ok.lineupError).toBeNull();

    let tries = 0;
    const failed = await syncLadderFixtures(db, summary([fixture()]), {
      cookie: null,
      now,
      renewCookie: async () => {
        tries += 1;
        throw new LadderLoginError("Inloggen op de ladder mislukt: e-mail of wachtwoord klopt niet.");
      },
      fetchPage: async () => {
        fetched += 1;
        return page([]);
      },
      fetchTeamResults: async () => {
        fetched += 1;
        return [];
      },
    });
    expect(tries).toBe(1);
    expect(fetched).toBe(0);
    expect(failed.lineupError).toMatch(/wachtwoord/);
  });

  it("laat de selectie van een captain staan tot de ladder een opstelling heeft", async () => {
    const options = { cookie: "connect.sid=x", now, fetchTeamResults: async () => [] };
    await syncLadderFixtures(db, summary([fixture()]), { ...options, fetchPage: async () => page([[555, "Reserve", null]]) });
    const eventId = db.tables.events.find((row) => row.club_ladder_fixture_id === 17729)!.id;
    db.tables.team_event_lineups.push({ id: "keuze", event_id: eventId, parent_team_id: "beasts", team_id: "beasts", profile_id: "tako", roster_entry_id: null, slot: null, selected_by: "bart" });

    await syncLadderFixtures(db, summary([fixture()]), { ...options, fetchPage: async () => page([[555, "Reserve", null]]) });
    expect(db.tables.team_event_lineups.map((row) => row.profile_id)).toEqual(["tako"]);

    await syncLadderFixtures(db, summary([fixture()]), { ...options, fetchPage: async () => page([[2650151, "Bart", 1]]) });
    expect(db.tables.team_event_lineups.map((row) => [row.profile_id, row.slot])).toEqual([["bart", 1]]);
  });

  it("zet een route die zwift-data nog niet kent op het event (Crit Cross, 2026-11-30)", async () => {
    const CRIT_CROSS = 3464446734;
    // Zoals in productie: het event staat er al, met Zwift-event maar zonder route.
    db.tables.events.push({
      id: "bandits-race",
      club_ladder_fixture_id: 17729,
      team_id: "beasts",
      start_at: "2026-11-06T18:30:00Z",
      zwift_route_id: null,
      zwift_event_id: 5825887,
      laps: null,
    });
    const result = await syncLadderFixtures(db, summary([fixture({ route: "Crit Cross" })]), {
      now,
      fetchTeamResults: async () => [],
      fetchZwiftEvent: async () => ({ ok: true, event: zwiftEvent(2, CRIT_CROSS) }),
    });
    expect(result.warnings).toEqual([]);
    const event = db.tables.events.find((row) => row.id === "bandits-race")!;
    // Zonder route bleef het parcoursadvies op het event staan.
    expect(event).toMatchObject({ zwift_route_id: CRIT_CROSS, location: "Zwift · Watopia", laps: 2, distance_km: 28.8 });
    expect(db.tables.zwift_routes).toContainEqual(
      expect.objectContaining({ route_id: CRIT_CROSS, slug: "crit-cross", name: "Crit Cross", world: "watopia" }),
    );
  });

  it("doet niets met een stand die niet gelezen is", async () => {
    const result = await syncLadderFixtures(db, { ...summary([]), standings: [] }, { now });
    expect(result.warnings).toHaveLength(1);
    expect(db.tables.events).toHaveLength(2);
    expect(db.tables.teams.find((team) => team.id === "bullets")?.is_graveyard).toBe(false);
  });
});
