-- Clubkampioenschap op de Omnium-motor (ronde 1, 2026-12-08).
--
-- Een clubkampioenschap is een seizoen van een andere soort in dezelfde
-- tabellen: één editie met een scratch en een puntenrace, pennen A, B, C en
-- Dames op de pacing category van Zwift, en alleen leden in de stand. Het
-- Omnium zelf blijft wat het was.
--
-- 1. omnium_seasons.kind ('omnium' of 'clubkampioenschap') en .leagues (de
--    klassen van het seizoen; leeg = de standaard van de soort).
-- 2. "Huidig seizoen" geldt per soort, anders verdringen ze elkaar.
-- 3. Leesrechten: een clubkampioenschap is alleen voor goedgekeurde leden. De
--    publieke leespolicies krijgen er een voorwaarde bij; voor het Omnium
--    verandert er niets. Renners die alleen in een clubkampioenschap
--    voorkomen, zijn niet meer anoniem leesbaar.
-- 4. omnium_award_prize: "seizoen compleet" telde vast vier onderdelen; nu
--    de onderdelen van de editie zelf.
-- 5. De module staat uit tot het bestuur hem aanzet.
--
-- Niet lokaal te testen tegen Supabase (geen Docker of config.toml); de
-- baseline-test speelt hem af op PGlite.

alter table public.omnium_seasons
  add column if not exists kind text not null default 'omnium',
  add column if not exists leagues text[];

alter table public.omnium_seasons drop constraint if exists omnium_seasons_kind_check;
alter table public.omnium_seasons
  add constraint omnium_seasons_kind_check check (kind in ('omnium', 'clubkampioenschap'));

alter table public.omnium_seasons drop constraint if exists omnium_seasons_leagues_check;
alter table public.omnium_seasons
  add constraint omnium_seasons_leagues_check
  check (leagues is null or (cardinality(leagues) between 1 and 12));

drop index if exists public.omnium_seasons_current_idx;
create unique index omnium_seasons_current_idx
  on public.omnium_seasons (kind) where is_current;

-- Mag de huidige gebruiker seizoenen van deze soort lezen? Het Omnium is
-- publiek; het clubkampioenschap alleen voor goedgekeurde leden. Security
-- definer omdat anon de profielen niet mag lezen; het geeft alleen een ja/nee
-- over de eigen sessie terug.
create or replace function public.omnium_kind_readable(p_kind text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_kind = 'omnium'
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_approved
    );
$$;

-- Via de editie of het seizoen, zonder de RLS van omnium_seasons: een
-- gepubliceerde Omnium-editie in een conceptseizoen blijft zo zichtbaar.
create or replace function public.omnium_season_readable(p_season_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select public.omnium_kind_readable(s.kind) from public.omnium_seasons s where s.id = p_season_id),
    false
  );
$$;

create or replace function public.omnium_edition_readable(p_edition_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select public.omnium_kind_readable(s.kind)
       from public.omnium_editions e
       join public.omnium_seasons s on s.id = e.season_id
      where e.id = p_edition_id),
    false
  );
$$;

-- Een renner is anoniem leesbaar, tenzij hij alleen in een clubkampioenschap
-- voorkomt. Leden zien iedereen.
create or replace function public.omnium_rider_readable(p_rider_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.omnium_kind_readable('clubkampioenschap')
    or exists (
      select 1
        from public.omnium_results r
        join public.omnium_editions e on e.id = r.edition_id
        join public.omnium_seasons s on s.id = e.season_id
       where r.rider_id = p_rider_id and s.kind = 'omnium'
    )
    or exists (
      select 1
        from public.omnium_entrants en
        join public.omnium_edition_events ee on ee.id = en.edition_event_id
        join public.omnium_editions e on e.id = ee.edition_id
        join public.omnium_seasons s on s.id = e.season_id
       where en.rider_id = p_rider_id and s.kind = 'omnium'
    )
    or not (
      exists (
        select 1
          from public.omnium_results r
          join public.omnium_editions e on e.id = r.edition_id
          join public.omnium_seasons s on s.id = e.season_id
         where r.rider_id = p_rider_id and s.kind = 'clubkampioenschap'
      )
      or exists (
        select 1
          from public.omnium_entrants en
          join public.omnium_edition_events ee on ee.id = en.edition_event_id
          join public.omnium_editions e on e.id = ee.edition_id
          join public.omnium_seasons s on s.id = e.season_id
         where en.rider_id = p_rider_id and s.kind = 'clubkampioenschap'
      )
    );
$$;

revoke all on function public.omnium_kind_readable(text) from public;
revoke all on function public.omnium_season_readable(uuid) from public;
revoke all on function public.omnium_edition_readable(uuid) from public;
revoke all on function public.omnium_rider_readable(uuid) from public;
grant execute on function public.omnium_kind_readable(text) to anon, authenticated, service_role;
grant execute on function public.omnium_season_readable(uuid) to anon, authenticated, service_role;
grant execute on function public.omnium_edition_readable(uuid) to anon, authenticated, service_role;
grant execute on function public.omnium_rider_readable(uuid) to anon, authenticated, service_role;

-- Publieke leespolicies: dezelfde voorwaarde als voorheen, plus de soort.

drop policy if exists "omnium_seasons_public_read" on public.omnium_seasons;
create policy "omnium_seasons_public_read" on public.omnium_seasons
  for select to anon, authenticated
  using (published_at is not null and public.omnium_kind_readable(kind));

drop policy if exists "omnium_editions_public_read" on public.omnium_editions;
create policy "omnium_editions_public_read" on public.omnium_editions
  for select to anon, authenticated
  using (published_at is not null and public.omnium_season_readable(season_id));

drop policy if exists "omnium_edition_events_public_read" on public.omnium_edition_events;
create policy "omnium_edition_events_public_read" on public.omnium_edition_events
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.omnium_editions e
      where e.id = omnium_edition_events.edition_id
        and e.published_at is not null
    )
    and public.omnium_edition_readable(edition_id)
  );

drop policy if exists "omnium_entrants_public_read" on public.omnium_entrants;
create policy "omnium_entrants_public_read" on public.omnium_entrants
  for select to anon, authenticated
  using (
    exists (
      select 1
      from public.omnium_edition_events ee
      join public.omnium_editions e on e.id = ee.edition_id
      where ee.id = omnium_entrants.edition_event_id
        and e.published_at is not null
        and public.omnium_edition_readable(e.id)
    )
  );

drop policy if exists "omnium_results_public_read" on public.omnium_results;
create policy "omnium_results_public_read" on public.omnium_results
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.omnium_editions e
      where e.id = omnium_results.edition_id
        and e.published_at is not null
    )
    and public.omnium_edition_readable(edition_id)
  );

drop policy if exists "omnium_edition_standings_public_read" on public.omnium_edition_standings;
create policy "omnium_edition_standings_public_read" on public.omnium_edition_standings
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.omnium_editions e
      where e.id = omnium_edition_standings.edition_id
        and e.published_at is not null
    )
    and public.omnium_edition_readable(edition_id)
  );

drop policy if exists "omnium_season_standings_public_read" on public.omnium_season_standings;
create policy "omnium_season_standings_public_read" on public.omnium_season_standings
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.omnium_seasons s
      where s.id = omnium_season_standings.season_id
        and s.published_at is not null
    )
    and public.omnium_season_readable(season_id)
  );

drop policy if exists "omnium_prizes_public_read" on public.omnium_prizes;
create policy "omnium_prizes_public_read" on public.omnium_prizes
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.omnium_seasons s
      where s.id = omnium_prizes.season_id
        and s.published_at is not null
    )
    and public.omnium_season_readable(season_id)
  );

drop policy if exists "omnium_prize_awards_public_read" on public.omnium_prize_awards;
create policy "omnium_prize_awards_public_read" on public.omnium_prize_awards
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.omnium_prizes p
      join public.omnium_seasons s on s.id = p.season_id
      where p.id = omnium_prize_awards.prize_id
        and s.published_at is not null
        and public.omnium_kind_readable(s.kind)
    )
    and (
      edition_id is null
      or exists (
        select 1 from public.omnium_editions e
        where e.id = omnium_prize_awards.edition_id
          and e.published_at is not null
      )
    )
  );

drop policy if exists "omnium_riders_public_read" on public.omnium_riders;
create policy "omnium_riders_public_read" on public.omnium_riders
  for select to anon, authenticated
  using (public.omnium_rider_readable(id));

-- Seizoen compleet = elke editie heeft al haar onderdelen definitief. Was vast
-- vier; het clubkampioenschap heeft er twee.
create or replace function public.omnium_award_prize(p_prize_id uuid, p_edition_id uuid, p_rider_id uuid, p_user_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare prize omnium_prizes; award omnium_prize_awards; code_id uuid; eligible boolean;
begin
  -- Serialiseert ook twee toekenningen voor dezelfde prijs, vóórdat er een code gepakt wordt.
  select * into strict prize from omnium_prizes where id = p_prize_id for update;
  if (prize.scope = 'edition') <> (p_edition_id is not null) then raise exception 'Kies de juiste prijsscope.'; end if;
  if p_edition_id is not null and not exists(select 1 from omnium_editions where id = p_edition_id and season_id = prize.season_id) then raise exception 'Editie hoort niet bij het seizoen.'; end if;
  select * into award from omnium_prize_awards where prize_id = prize.id and edition_id is not distinct from p_edition_id and league is not distinct from prize.league;
  if found then
    if award.rider_id <> p_rider_id then raise exception 'Deze prijs is al aan een andere renner toegekend.'; end if;
    return award.id;
  end if;
  if prize.scope = 'edition' then
    select exists(select 1 from omnium_edition_standings where edition_id = p_edition_id and rider_id = p_rider_id and rank = 1 and not is_provisional and (prize.league is null or league = prize.league)) into eligible;
  else
    select exists(select 1 from omnium_season_standings where season_id = prize.season_id and rider_id = p_rider_id and rank = 1 and (prize.league is null or league = prize.league)) into eligible;
    if exists(select 1 from omnium_editions e where e.season_id = prize.season_id and
      exists(select 1 from omnium_edition_events ee where ee.edition_id = e.id and ee.discipline <> 'recon' and ee.results_state <> 'final')) then
      raise exception 'Het seizoen is nog niet compleet.';
    end if;
  end if;
  if not coalesce(eligible,false) then raise exception 'Kies een winnaar uit de definitieve stand.'; end if;
  insert into omnium_prize_awards(prize_id,edition_id,league,rider_id,awarded_by)
    values(prize.id,p_edition_id,prize.league,p_rider_id,p_user_id) returning * into award;
  if prize.kind = 'zwift_kit' then
    select id into code_id from omnium_kit_codes where season_id = prize.season_id and issued_at is null and award_id is null
      order by created_at,id limit 1 for update skip locked;
    if code_id is null then raise exception 'Geen vrije kitcodes voor dit seizoen.'; end if;
    update omnium_kit_codes set award_id = award.id, issued_at = now() where id = code_id;
  end if;
  return award.id;
end $$;
revoke all on function public.omnium_award_prize(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.omnium_award_prize(uuid,uuid,uuid,uuid) to service_role;

-- Uit tot het bestuur het kampioenschap aanzet (zonder rij staat een module aan).
insert into public.club_modules (module_key, enabled)
values ('clubkampioenschap', false)
on conflict (module_key) do nothing;

-- Controle na het toepassen:
--   select kind, count(*) from omnium_seasons group by kind;
--   select indexdef from pg_indexes where indexname = 'omnium_seasons_current_idx';
--   select module_key, enabled from club_modules where module_key = 'clubkampioenschap';
