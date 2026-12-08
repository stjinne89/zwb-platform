-- Clubkampioenschap ronde 2 en 3 (2026-12-08): development, de prijs Belofte
-- en de tussensprints per segmentdoorkomst.
--
-- 1. omnium_development: per seizoen en Zwift-ID de waarden waarop het oordeel
--    "development" rust. A, B en C: onder het WTRL Dev-plafond van de pen, op
--    zFTP én zMAP. Dames: Zwift-categorie (vrouwen) C of lager (eigenaar:
--    "bij de dames is de belofte de beste C renster"). Het oordeel rekent de
--    app uit (fitsDevelopment); de tabel bewaart het, zodat het vastligt op de
--    peildatum (frozen_at). Bron: WTRL-roster, eigen opgave, Zwift-profiel of
--    beheer. Alleen beheer leest de tabel; leden zien via de server alleen het
--    oordeel, niet de wattages.
-- 2. omnium_prizes.criterion: 'winner' (de nummer 1, zoals altijd) of
--    'belofte' (de best geklasseerde development-renner van de pen).
--    omnium_award_prize controleert dat bij het toekennen.
-- 3. omnium_edition_events.sprint_excluded: welke segmentdoorkomsten op de
--    route niet als tussensprint tellen (index in routevolgorde, 0-based).
--    Leeg = alles telt, zoals bij de ZRL (eigenaar: "Ik wil verschillende
--    segmenten zoals ZRL").

create table if not exists public.omnium_development (
  season_id uuid not null references public.omnium_seasons(id) on delete cascade,
  zwift_id text not null check (zwift_id ~ '^[0-9]{1,20}$'),
  -- De pen waarvoor het oordeel geldt.
  league text,
  zftp_wkg numeric(4,2) check (zftp_wkg is null or zftp_wkg between 0 and 15),
  zmap_wkg numeric(4,2) check (zmap_wkg is null or zmap_wkg between 0 and 25),
  -- Zwift-categorie; bij de damespen de vrouwencategorie.
  zwift_category text check (zwift_category is null or zwift_category in ('A+','A','B','C','D','E')),
  source text check (source is null or source in ('wtrl', 'self', 'zwift', 'board')),
  -- Eigen opgave blijft apart staan, zodat een latere WTRL-waarde hem niet wist.
  self_zftp_wkg numeric(4,2) check (self_zftp_wkg is null or self_zftp_wkg between 0 and 15),
  self_zmap_wkg numeric(4,2) check (self_zmap_wkg is null or self_zmap_wkg between 0 and 25),
  self_reported_at timestamptz,
  -- null = onbekend: telt niet mee voor Belofte.
  development boolean,
  frozen_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  primary key (season_id, zwift_id)
);

alter table public.omnium_development enable row level security;

drop policy if exists "omnium_development_manage_read" on public.omnium_development;
create policy "omnium_development_manage_read" on public.omnium_development
  for select to authenticated
  using ((select public.current_user_has_permission('omnium.manage')));

alter table public.omnium_prizes
  add column if not exists criterion text not null default 'winner';
alter table public.omnium_prizes drop constraint if exists omnium_prizes_criterion_check;
alter table public.omnium_prizes
  add constraint omnium_prizes_criterion_check
  check (criterion in ('winner', 'belofte') and (criterion = 'winner' or league is not null));

alter table public.omnium_edition_events
  add column if not exists sprint_excluded int[] not null default '{}';
alter table public.omnium_edition_events drop constraint if exists omnium_edition_events_sprint_excluded_check;
alter table public.omnium_edition_events
  add constraint omnium_edition_events_sprint_excluded_check
  check (cardinality(sprint_excluded) <= 200);

-- De Belofte: de gekozen renner is development (vastgezet) en niemand met een
-- betere plek in dezelfde pen is dat ook.
create or replace function public.omnium_belofte_eligible(
  p_season_id uuid, p_edition_id uuid, p_league text, p_rider_id uuid
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with standing as (
    select st.rider_id, st.rank
      from public.omnium_edition_standings st
     where p_edition_id is not null and st.edition_id = p_edition_id
       and st.league = p_league and not st.is_provisional
    union all
    select st.rider_id, st.rank
      from public.omnium_season_standings st
     where p_edition_id is null and st.season_id = p_season_id and st.league = p_league
  ),
  dev as (
    select s.rider_id, s.rank
      from standing s
      join public.omnium_riders r on r.id = s.rider_id
      join public.omnium_development d
        on d.season_id = p_season_id and d.zwift_id = r.zwift_id
       and d.development and d.frozen_at is not null
  )
  select exists (select 1 from dev where rider_id = p_rider_id)
     and not exists (
       select 1 from dev
        where rank < (select min(rank) from dev where rider_id = p_rider_id)
     );
$$;

revoke all on function public.omnium_belofte_eligible(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.omnium_belofte_eligible(uuid, uuid, text, uuid) to service_role;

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
  if prize.scope = 'season' and exists(select 1 from omnium_editions e where e.season_id = prize.season_id and
    exists(select 1 from omnium_edition_events ee where ee.edition_id = e.id and ee.discipline <> 'recon' and ee.results_state <> 'final')) then
    raise exception 'Het seizoen is nog niet compleet.';
  end if;
  if prize.criterion = 'belofte' then
    eligible := omnium_belofte_eligible(prize.season_id, p_edition_id, prize.league, p_rider_id);
    if not coalesce(eligible, false) then raise exception 'Kies de beste development-renner uit de definitieve stand.'; end if;
  else
    if prize.scope = 'edition' then
      select exists(select 1 from omnium_edition_standings where edition_id = p_edition_id and rider_id = p_rider_id and rank = 1 and not is_provisional and (prize.league is null or league = prize.league)) into eligible;
    else
      select exists(select 1 from omnium_season_standings where season_id = prize.season_id and rider_id = p_rider_id and rank = 1 and (prize.league is null or league = prize.league)) into eligible;
    end if;
    if not coalesce(eligible,false) then raise exception 'Kies een winnaar uit de definitieve stand.'; end if;
  end if;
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

-- Nakijken na het toepassen:
-- select relrowsecurity from pg_class where oid = 'public.omnium_development'::regclass;
-- select count(*) from pg_policies where tablename = 'omnium_development';
-- select criterion, count(*) from omnium_prizes group by criterion;
-- select count(*) from omnium_edition_events where sprint_excluded <> '{}';
