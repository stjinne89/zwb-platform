import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

// Migratie 0388: het clubkampioenschap in de Omnium-tabellen, alleen voor leden.

let db: PGlite;
let converted: Array<{ zwift_id: string; league: string }> = [];
const member = "00000000-0000-0000-0000-000000000001";
const pending = "00000000-0000-0000-0000-000000000002";
const omniumSeason = "10000000-0000-0000-0000-000000000001";
const clubSeason = "10000000-0000-0000-0000-000000000002";
const omniumEdition = "20000000-0000-0000-0000-000000000001";
const clubEdition = "20000000-0000-0000-0000-000000000002";
const omniumPart = "30000000-0000-0000-0000-000000000001";
const clubScratch = "30000000-0000-0000-0000-000000000002";
const clubPoints = "30000000-0000-0000-0000-000000000003";
const omniumRider = "40000000-0000-0000-0000-000000000001";
const clubRider = "40000000-0000-0000-0000-000000000002";
const bothRider = "40000000-0000-0000-0000-000000000003";

beforeAll(async () => {
  db = new PGlite();
  await db.exec([
    "create role anon; create role authenticated; create role service_role;",
    "create schema auth;",
    "create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;",
    "create function public.touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;",
    "create function public.current_user_has_permission(p text) returns boolean language sql stable as $$ select false $$;",
    "create table public.profiles(id uuid primary key, is_approved boolean default true, zwift_id text);",
    "create table public.events(id uuid primary key default gen_random_uuid(), type text not null, title text, start_at timestamptz, end_at timestamptz, created_by uuid references profiles(id));",
    "create table public.club_modules(module_key text primary key, enabled boolean not null default true, label text);",
    "grant usage on schema public,auth to anon,authenticated,service_role;",
  ].join("\n"));
  for (const migration of [
    "0126_omnium_seasons_editions.sql",
    "0127_omnium_riders_entrants.sql",
    "0128_omnium_results_standings.sql",
    "0129_omnium_prizes.sql",
    "0134_omnium_result_time_precision.sql",
    "0157_omnium_entrants_results.sql",
    "0158_omnium_award_kit.sql",
    "0174_omnium_manage_read_drafts.sql",
    "0388_club_championship.sql",
    "0389_club_championship_belofte.sql",
    "0390_club_championship_provisional_pens.sql",
  ]) {
    await db.exec(await readFile(`supabase/migrations/${migration}`, "utf8"));
  }
  // 0391 zet een handmatige pen om van profiel naar Zwift-ID.
  await db.query("insert into profiles(id,zwift_id) values($1,' 4242 '),($2,null)", [member, pending]);
  await db.query("insert into omnium_seasons(id,slug,name,kind) values($1,'oud','Oud','clubkampioenschap')", [clubSeason]);
  await db.query(
    "insert into omnium_provisional_pens(season_id,profile_id,league) values($1,$2,'Dames'),($1,$3,'A')",
    [clubSeason, member, pending],
  );
  await db.exec(await readFile("supabase/migrations/0391_club_championship_provisional_pens_zwift_id.sql", "utf8"));
  converted = (await db.query<{ zwift_id: string; league: string }>("select zwift_id, league from omnium_provisional_pens")).rows;
  await db.exec("truncate omnium_provisional_pens, omnium_seasons, profiles cascade;");
  await db.exec("grant select on all tables in schema public to anon,authenticated; revoke all on omnium_kit_codes from anon,authenticated;");
}, 30_000);

afterAll(async () => {
  await db?.close();
});

async function as(role: "anon" | "authenticated", userId: string | null) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? ""]);
  await db.exec(`set role ${role}`);
}

async function count(sql: string): Promise<number> {
  return Number((await db.query<{ n: number | string }>(sql)).rows[0].n);
}

beforeEach(async () => {
  await db.exec("reset role; truncate omnium_development,omnium_kit_codes,omnium_prize_awards,omnium_prizes,omnium_season_standings,omnium_edition_standings,omnium_results,omnium_entrants,omnium_rider_links,omnium_riders,omnium_edition_events,omnium_editions,omnium_seasons,events,profiles cascade;");
  await db.query("select set_config('request.jwt.claim.sub', '', false)");
  await db.query("insert into profiles(id,is_approved) values($1,true),($2,false)", [member, pending]);
  await db.query(
    "insert into omnium_seasons(id,slug,name,kind,published_at) values($1,'2026-27','Omnium','omnium',now()),($2,'ck-2027','Clubkampioenschap','clubkampioenschap',now())",
    [omniumSeason, clubSeason],
  );
  await db.query(
    "insert into omnium_editions(id,season_id,number,slug,title,starts_at,published_at) values($1,$2,1,'editie-1','Editie 1',now(),now()),($3,$4,1,'editie-1','Kampioenschap',now(),now())",
    [omniumEdition, omniumSeason, clubEdition, clubSeason],
  );
  await db.query(
    "insert into omnium_edition_events(id,edition_id,discipline,order_index,title,starts_at) values($1,$2,'scratch',1,'Scratch',now()),($3,$4,'scratch',1,'Scratch',now()),($5,$4,'crit',2,'Puntenrace',now())",
    [omniumPart, omniumEdition, clubScratch, clubEdition, clubPoints],
  );
  await db.query(
    "insert into omnium_riders(id,name_key,display_name) values($1,'ada','Ada'),($2,'grace','Grace'),($3,'linus','Linus')",
    [omniumRider, clubRider, bothRider],
  );
  await db.query("update omnium_riders set zwift_id = '100' where id = $1", [clubRider]);
  await db.query("update omnium_riders set zwift_id = '200' where id = $1", [bothRider]);
  await db.query(
    "insert into omnium_results(edition_id,edition_event_id,rider_id,league,position) values($1,$2,$3,'DIAMOND-RUBY',1),($1,$2,$4,'DIAMOND-RUBY',2),($5,$6,$7,'A',1),($5,$6,$4,'A',2)",
    [omniumEdition, omniumPart, omniumRider, bothRider, clubEdition, clubScratch, clubRider],
  );
});

describe("migratie 0388 clubkampioenschap", () => {
  it("laat anonieme bezoekers alleen het Omnium zien", async () => {
    await as("anon", null);
    expect(await count("select count(*) as n from omnium_seasons")).toBe(1);
    expect(await count("select count(*) as n from omnium_editions")).toBe(1);
    expect(await count("select count(*) as n from omnium_edition_events")).toBe(1);
    expect(await count("select count(*) as n from omnium_results")).toBe(2);
  });

  it("toont het clubkampioenschap aan goedgekeurde leden", async () => {
    await as("authenticated", member);
    expect(await count("select count(*) as n from omnium_seasons")).toBe(2);
    expect(await count("select count(*) as n from omnium_editions")).toBe(2);
    expect(await count("select count(*) as n from omnium_edition_events")).toBe(3);
    expect(await count("select count(*) as n from omnium_results")).toBe(4);
  });

  it("houdt het clubkampioenschap weg voor wie nog niet is goedgekeurd", async () => {
    await as("authenticated", pending);
    expect(await count("select count(*) as n from omnium_seasons where kind = 'clubkampioenschap'")).toBe(0);
    expect(await count("select count(*) as n from omnium_results where league = 'A'")).toBe(0);
  });

  it("verbergt renners die alleen in het clubkampioenschap rijden", async () => {
    await as("anon", null);
    const names = (await db.query<{ display_name: string }>("select display_name from omnium_riders order by display_name")).rows.map((r) => r.display_name);
    expect(names).toEqual(["Ada", "Linus"]);
    await as("authenticated", member);
    expect(await count("select count(*) as n from omnium_riders")).toBe(3);
  });

  it("laat een gepubliceerde Omnium-editie in een conceptseizoen zichtbaar", async () => {
    await db.query("update omnium_seasons set published_at = null where id = $1", [omniumSeason]);
    await as("anon", null);
    expect(await count("select count(*) as n from omnium_editions")).toBe(1);
  });

  it("houdt één huidig seizoen per soort", async () => {
    await db.query("update omnium_seasons set is_current = true");
    expect(await count("select count(*) as n from omnium_seasons where is_current")).toBe(2);
    await db.query("insert into omnium_seasons(slug,name,kind) values('ck-2028','Volgende','clubkampioenschap')");
    await expect(db.query("update omnium_seasons set is_current = true where slug = 'ck-2028'")).rejects.toThrow();
  });

  it("weigert een onbekende soort", async () => {
    await expect(db.query("insert into omnium_seasons(slug,name,kind) values('x','X','iets')")).rejects.toThrow();
  });

  it("noemt een seizoen met twee definitieve onderdelen compleet", async () => {
    await db.query("update omnium_edition_events set results_state = 'final' where edition_id = $1", [clubEdition]);
    await db.query("insert into omnium_season_standings(season_id,rider_id,league,rank) values($1,$2,'A',1)", [clubSeason, clubRider]);
    const prize = "50000000-0000-0000-0000-000000000001";
    await db.query("insert into omnium_prizes(id,season_id,scope,league,title,kind) values($1,$2,'season','A','Kampioen','other')", [prize, clubSeason]);
    await db.query("select omnium_award_prize($1,null,$2,$3)", [prize, clubRider, member]);
    expect(await count("select count(*) as n from omnium_prize_awards")).toBe(1);
  });

  it("noemt een seizoen met een open onderdeel niet compleet", async () => {
    await db.query("update omnium_edition_events set results_state = 'final' where id = $1", [clubScratch]);
    await db.query("insert into omnium_season_standings(season_id,rider_id,league,rank) values($1,$2,'A',1)", [clubSeason, clubRider]);
    const prize = "50000000-0000-0000-0000-000000000001";
    await db.query("insert into omnium_prizes(id,season_id,scope,league,title,kind) values($1,$2,'season','A','Kampioen','other')", [prize, clubSeason]);
    await expect(db.query("select omnium_award_prize($1,null,$2,$3)", [prize, clubRider, member])).rejects.toThrow(/niet compleet/);
  });

  it("zet de module standaard uit", async () => {
    const { rows } = await db.query<{ enabled: boolean }>("select enabled from club_modules where module_key = 'clubkampioenschap'");
    expect(rows).toEqual([{ enabled: false }]);
  });

  describe("Belofte (0389)", () => {
    const prize = "50000000-0000-0000-0000-000000000002";

    async function seasonDone() {
      await db.query("update omnium_edition_events set results_state = 'final' where edition_id = $1", [clubEdition]);
      await db.query(
        "insert into omnium_season_standings(season_id,rider_id,league,rank) values($1,$2,'A',1),($1,$3,'A',2)",
        [clubSeason, clubRider, bothRider],
      );
      await db.query(
        "insert into omnium_prizes(id,season_id,scope,league,title,kind,criterion) values($1,$2,'season','A','Belofte A','other','belofte')",
        [prize, clubSeason],
      );
    }

    it("gaat naar de best geklasseerde development-renner", async () => {
      await seasonDone();
      await db.query(
        "insert into omnium_development(season_id,zwift_id,league,development,frozen_at) values($1,'100','A',false,now()),($1,'200','A',true,now())",
        [clubSeason],
      );
      await expect(db.query("select omnium_award_prize($1,null,$2,$3)", [prize, clubRider, member])).rejects.toThrow(/development/);
      await db.query("select omnium_award_prize($1,null,$2,$3)", [prize, bothRider, member]);
      expect(await count("select count(*) as n from omnium_prize_awards")).toBe(1);
    });

    it("telt alleen een vastgezet oordeel", async () => {
      await seasonDone();
      await db.query("insert into omnium_development(season_id,zwift_id,league,development) values($1,'200','A',true)", [clubSeason]);
      await expect(db.query("select omnium_award_prize($1,null,$2,$3)", [prize, bothRider, member])).rejects.toThrow(/development/);
    });

    it("slaat een betere development-renner niet over", async () => {
      await seasonDone();
      await db.query(
        "insert into omnium_development(season_id,zwift_id,league,development,frozen_at) values($1,'100','A',true,now()),($1,'200','A',true,now())",
        [clubSeason],
      );
      await expect(db.query("select omnium_award_prize($1,null,$2,$3)", [prize, bothRider, member])).rejects.toThrow(/development/);
    });

    it("vraagt een pen bij een Belofte", async () => {
      await expect(
        db.query("insert into omnium_prizes(season_id,scope,title,kind,criterion) values($1,'season','Belofte','other','belofte')", [clubSeason]),
      ).rejects.toThrow();
    });

    it("laat leden de wattages niet lezen", async () => {
      await db.query("insert into omnium_development(season_id,zwift_id,league,zftp_wkg,zmap_wkg) values($1,'100','A',4.1,5.0)", [clubSeason]);
      await as("authenticated", member);
      expect(await count("select count(*) as n from omnium_development")).toBe(0);
    });

    it("zet een handmatige pen om naar de Zwift-ID (0391)", () => {
      expect(converted).toEqual([{ zwift_id: "4242", league: "Dames" }]);
    });

    it("laat leden de handmatige pen niet lezen (0390, 0391)", async () => {
      await db.query("insert into omnium_provisional_pens(season_id,zwift_id,league) values($1,'100','A')", [clubSeason]);
      await expect(
        db.query("insert into omnium_provisional_pens(season_id,zwift_id,league) values($1,'200','')", [clubSeason]),
      ).rejects.toThrow();
      await expect(
        db.query("insert into omnium_provisional_pens(season_id,zwift_id,league) values($1,'abc','A')", [clubSeason]),
      ).rejects.toThrow();
      await as("authenticated", member);
      expect(await count("select count(*) as n from omnium_provisional_pens")).toBe(0);
    });

    it("bewaart uitgezette tussensprints per onderdeel", async () => {
      await db.query("update omnium_edition_events set sprint_excluded = '{1,3}' where id = $1", [clubPoints]);
      const { rows } = await db.query<{ sprint_excluded: number[] }>("select sprint_excluded from omnium_edition_events where id = $1", [clubPoints]);
      expect(rows[0].sprint_excluded).toEqual([1, 3]);
    });
  });
});
