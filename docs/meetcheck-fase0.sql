-- Meetcheck, fase 0: hoe vaak zouden de signalen afgaan?
--
-- Alleen-lezend. Plak het geheel in de SQL-editor van Supabase (productie) en
-- draai het. De editor toont alleen het resultaat van de laatste query, dus dit
-- is één query met één tabel als uitkomst: per signaal en groep een aantal.
-- Er komen geen namen, Zwift-ID's of waarden per renner uit.
--
-- Plan: plannenboek, "Meetcheck: opvallende metingen als signaal" (2026-12-02).
-- Getest op een lokale Postgres 16 met een nagebouwd schema en verzonnen
-- ritten. Op 2026-12-02 door de eigenaar op productie gedraaid; de uitkomst
-- staat in PLAN.md. Opgevolgd door docs/meetcheck-fase0-v2.sql: watt per
-- hartslag vergeleek hier binnen- en buitenritten door elkaar.
--
-- De drempels staan bovenaan in `drempels`, zodat een tweede run met andere
-- waarden één regel kost.

with drempels as (
  select
    6    as maanden,            -- terugkijken
    1200 as min_seconden,       -- ritten korter dan 20 minuten tellen niet
    120  as zelfde_start_s,     -- twee opnames van dezelfde rit: start binnen 2 min
    0.10 as max_duurverschil,   -- en rijtijd binnen 10 %
    0.5  as zelfde_sensor_pct,  -- bijna gelijk: de Garmin ving het trainersignaal op
    4.0  as meters_pct,         -- twee meters oneens vanaf 4 %
    3    as meters_ritten,      -- in minstens 3 ritten dezelfde kant op
    0.85 as max_if,             -- watt per hartslag alleen op duurritten
    8.0  as ef_pct,             -- sprong in watt per hartslag
    42   as basis_dagen,        -- vergeleken met de 6 weken ervoor
    4    as basis_ritten,
    8.0  as race_pct,           -- 20 min W/kg in een race boven je eigen beste
    90   as race_dagen,
    3.0  as gewicht_pct,        -- Zwift-gewicht lager dan in je vorige races
    3.0  as profiel_kg          -- Zwift-gewicht anders dan je profiel
),

leden as (
  select p.id, p.zwift_id, p.weight_kg
  from public.profiles p
  where not p.is_test and not p.is_demo
),

-- ── Strava-ritten met een echte vermogensmeter ─────────────────────────────
ritten as (
  select
    a.id,
    a.profile_id,
    a.start_date,
    (a.start_date at time zone 'Europe/Amsterdam')::date as dag,
    a.moving_time_seconds as seconden,
    nullif(a.raw->>'average_watts', '')::numeric as watt,
    nullif(a.raw->>'weighted_average_watts', '')::numeric as np,
    nullif(a.raw->>'average_heartrate', '')::numeric as hartslag,
    coalesce(nullif(a.raw->>'device_name', ''), '?') as apparaat
  from public.strava_activities a
  join leden l on l.id = a.profile_id
  cross join drempels d
  where a.start_date >= now() - make_interval(months => d.maanden)
    and a.raw->>'device_watts' = 'true'
    and nullif(a.raw->>'average_watts', '')::numeric > 0
    and a.moving_time_seconds >= d.min_seconden
    and coalesce(a.sport_type, 'Ride') in ('Ride', 'VirtualRide')
),

-- ── Signaal 1: twee meters zijn het oneens ─────────────────────────────────
-- Een Zwift-opname naast een tweede opname met een eigen meter. Het verschil is
-- Zwift ten opzichte van de andere: positief = Zwift meet hoger.
paren as (
  select
    z.profile_id,
    100 * (z.watt - o.watt) / o.watt as verschil_pct
  from ritten z
  join ritten o
    on o.profile_id = z.profile_id
   and o.id <> z.id
   and o.apparaat not ilike 'zwift%'
  cross join drempels d
  where z.apparaat ilike 'zwift%'
    and abs(extract(epoch from (z.start_date - o.start_date))) <= d.zelfde_start_s
    and abs(z.seconden - o.seconden) <= d.max_duurverschil * greatest(z.seconden, o.seconden)
),
meters_per_lid as (
  select
    p.profile_id,
    count(*) as paren,
    count(*) filter (where abs(p.verschil_pct) < d.zelfde_sensor_pct) as zelfde_sensor,
    count(*) filter (where p.verschil_pct >= d.meters_pct) as zwift_hoger,
    count(*) filter (where p.verschil_pct <= -d.meters_pct) as zwift_lager
  from paren p
  cross join drempels d
  group by p.profile_id
),

-- ── Signaal 2 en 3: meer watt bij dezelfde hartslag, al dan niet na een nieuw apparaat
duurritten as (
  select r.*, r.watt / r.hartslag as ef
  from ritten r
  cross join drempels d
  left join lateral (
    select h.ftp_watts
    from public.profile_ftp_history h
    where h.profile_id = r.profile_id and h.effective_from <= r.dag
    order by h.effective_from desc
    limit 1
  ) f on true
  where r.hartslag >= 80
    and (f.ftp_watts is null or r.np is null or r.np / f.ftp_watts <= d.max_if)
),
weken as (
  select
    profile_id,
    date_trunc('week', dag)::date as week,
    percentile_cont(0.5) within group (order by ef) as ef_week
  from duurritten
  group by 1, 2
  having count(*) >= 2
),
weken_vergeleken as (
  select
    w.profile_id,
    w.week,
    100 * (w.ef_week - b.ef_basis) / b.ef_basis as sprong_pct,
    exists (
      select 1
      from duurritten n
      where n.profile_id = w.profile_id
        and n.dag >= w.week and n.dag < w.week + 7
        and n.apparaat not in (
          select o.apparaat
          from duurritten o
          where o.profile_id = w.profile_id
            and o.dag >= w.week - d.basis_dagen and o.dag < w.week
        )
    ) as nieuw_apparaat
  from weken w
  cross join drempels d
  cross join lateral (
    select percentile_cont(0.5) within group (order by o.ef) as ef_basis, count(*) as n
    from duurritten o
    where o.profile_id = w.profile_id
      and o.dag >= w.week - d.basis_dagen and o.dag < w.week
  ) b
  where b.n >= d.basis_ritten
),
-- Pas een signaal als twee opeenvolgende weken (met ritten) erboven zitten.
ef_reeks as (
  select
    v.*,
    lag(v.sprong_pct) over (partition by v.profile_id order by v.week) as vorige_pct,
    lag(v.week) over (partition by v.profile_id order by v.week) as vorige_week,
    -- De wissel valt meestal in de eerste van de twee weken: in de tweede staat
    -- het nieuwe apparaat al in de basis.
    v.nieuw_apparaat
      or coalesce(lag(v.nieuw_apparaat) over (partition by v.profile_id order by v.week), false) as wissel
  from weken_vergeleken v
),
ef_per_lid as (
  select
    e.profile_id,
    bool_or(e.sprong_pct >= d.ef_pct and e.vorige_pct >= d.ef_pct
            and e.week - e.vorige_week <= 14) as signaal,
    bool_or(e.sprong_pct >= d.ef_pct and e.vorige_pct >= d.ef_pct
            and e.week - e.vorige_week <= 14 and e.wissel) as signaal_na_wissel,
    bool_or(e.sprong_pct >= d.ef_pct) as een_week
  from ef_reeks e
  cross join drempels d
  group by e.profile_id
),

-- ── Signaal 4 en 5: de Zwift-uitslag van ZRL-races ─────────────────────────
uitslagen as (
  select
    s.zwift_event_id,
    to_timestamp((sg->>'startAt')::bigint / 1000.0) as gereden,
    r->>'profileId' as zwift_id,
    nullif(r->>'weightKg', '')::numeric as kg,
    nullif(r->'criticalPower'->>'m20', '')::numeric as cp20,
    nullif(r->>'powerType', '') as meettype
  from public.zrl_race_snapshots s
  cross join lateral jsonb_array_elements(coalesce(s.data->'subgroups', '[]'::jsonb)) sg
  cross join lateral jsonb_array_elements(coalesce(sg->'results', '[]'::jsonb)) r
  where r ? 'profileId'
),
uitslagen_groep as (
  select
    u.*,
    u.cp20 / nullif(u.kg, 0) as wkg20,
    case when exists (select 1 from leden l where l.zwift_id = u.zwift_id)
         then 'leden' else 'tegenstanders' end as groep
  from uitslagen u
),
race_vergeleken as (
  select
    u.zwift_id,
    u.groep,
    u.gereden,
    u.wkg20,
    eerder.beste,
    100 * (u.wkg20 - eerder.beste) / eerder.beste as sprong_pct,
    eerder.n as eerdere_races,
    100 * (gew.mediaan - u.kg) / gew.mediaan as gewicht_omlaag_pct
  from uitslagen_groep u
  cross join drempels d
  cross join lateral (
    select max(o.wkg20) as beste, count(o.wkg20) as n
    from uitslagen_groep o
    where o.zwift_id = u.zwift_id
      and o.gereden < u.gereden
      and o.gereden >= u.gereden - make_interval(days => d.race_dagen)
  ) eerder
  cross join lateral (
    select percentile_cont(0.5) within group (order by o.kg) as mediaan
    from (
      select o.kg
      from uitslagen_groep o
      where o.zwift_id = u.zwift_id
        and o.gereden < u.gereden
        and o.gereden >= u.gereden - make_interval(days => d.basis_dagen)
        and o.kg is not null
      order by o.gereden desc
      limit 3
    ) o
  ) gew
),
-- Een sprong telt als hij blijft: ook de volgende race ligt minstens zoveel boven
-- het beste van vóór de sprong. Anders wordt de eerste hoge race zelf de maat.
race_reeks as (
  select
    v.*,
    100 * (lead(v.wkg20) over w - v.beste) / v.beste as volgende_pct
  from race_vergeleken v
  window w as (partition by v.zwift_id order by v.gereden)
),
race_per_renner as (
  select
    v.zwift_id,
    v.groep,
    count(*) as races,
    count(*) filter (where v.eerdere_races >= 2 and v.sprong_pct >= d.race_pct) as sprongen,
    count(*) filter (where v.eerdere_races >= 2 and v.sprong_pct >= d.race_pct
                       and v.volgende_pct >= d.race_pct) as sprongen_bevestigd,
    count(*) filter (where v.gewicht_omlaag_pct >= d.gewicht_pct) as gewicht_omlaag
  from race_reeks v
  cross join drempels d
  group by v.zwift_id, v.groep
),
laatste_racegewicht as (
  select distinct on (u.zwift_id) u.zwift_id, u.kg
  from uitslagen_groep u
  where u.groep = 'leden' and u.kg is not null
  order by u.zwift_id, u.gereden desc
)

-- ── Uitkomst ────────────────────────────────────────────────────────────────
select * from (
  select 0 as nr, 'basis' as signaal, 'leden' as groep, 'leden (zonder test en demo)' as wat, count(*)::bigint as aantal from leden
  union all
  select 0, 'basis', 'leden', 'met een rit met meter (' || (select maanden from drempels) || ' mnd)', count(distinct profile_id) from ritten
  union all
  select 0, 'basis', 'ritten', 'ritten met meter', count(*) from ritten
  union all
  select 0, 'basis', 'ritten', '... waarvan zonder apparaatnaam', count(*) filter (where apparaat = '?') from ritten
  union all
  select 0, 'basis', 'ritten', '... waarvan met hartslag', count(*) filter (where hartslag >= 80) from ritten

  union all
  select 1, 'twee meters', 'leden', 'met Zwift + tweede opname', count(*) from meters_per_lid
  union all
  select 1, 'twee meters', 'leden', '... alleen dezelfde sensor (verschil < 0,5 %)', count(*) filter (where zelfde_sensor = paren) from meters_per_lid
  union all
  select 1, 'twee meters', 'leden', 'SIGNAAL: Zwift ≥ 4 % hoger in ≥ 3 ritten', count(*) filter (where zwift_hoger >= (select meters_ritten from drempels)) from meters_per_lid
  union all
  select 1, 'twee meters', 'leden', 'Zwift ≥ 4 % lager in ≥ 3 ritten', count(*) filter (where zwift_lager >= (select meters_ritten from drempels)) from meters_per_lid
  union all
  select 1, 'twee meters', 'paren', 'paren met echt twee sensoren', count(*) filter (where abs(verschil_pct) >= (select zelfde_sensor_pct from drempels)) from paren
  union all
  select 1, 'twee meters', 'paren', 'mediaan |verschil| in % (×10)', coalesce(round(10 * percentile_cont(0.5) within group (order by abs(verschil_pct)) filter (where abs(verschil_pct) >= (select zelfde_sensor_pct from drempels)))::bigint, 0) from paren

  union all
  select 2, 'watt per hartslag', 'leden', 'met genoeg duurritten om te vergelijken', count(*) from ef_per_lid
  union all
  select 2, 'watt per hartslag', 'leden', 'één week ≥ 8 % hoger (geen signaal)', count(*) filter (where een_week) from ef_per_lid
  union all
  select 2, 'watt per hartslag', 'leden', 'SIGNAAL: twee weken op rij ≥ 8 % hoger', count(*) filter (where signaal) from ef_per_lid
  union all
  select 3, 'nieuw apparaat', 'leden', 'SIGNAAL: ... en in die week een nieuw apparaat', count(*) filter (where signaal_na_wissel) from ef_per_lid

  union all
  select 4, 'racevermogen', groep, 'renners met een ZRL-uitslag', count(*) from race_per_renner group by groep
  union all
  select 4, 'racevermogen', groep, 'renners met ≥ 3 races', count(*) filter (where races >= 3) from race_per_renner group by groep
  union all
  select 4, 'racevermogen', groep, 'sprong ≥ 8 % in één race, niet herhaald', count(*) filter (where sprongen >= 1 and sprongen_bevestigd = 0) from race_per_renner group by groep
  union all
  select 4, 'racevermogen', groep, 'SIGNAAL: twee races op rij ≥ 8 % boven eigen beste', count(*) filter (where sprongen_bevestigd >= 1) from race_per_renner group by groep

  union all
  select 5, 'gewicht', groep, 'SIGNAAL: Zwift-gewicht ≥ 3 % lager dan vorige races', count(*) filter (where gewicht_omlaag >= 1) from race_per_renner group by groep
  union all
  select 5, 'gewicht', 'leden', 'SIGNAAL: laatste Zwift-gewicht ≥ 3 kg naast profiel', count(*)
  from laatste_racegewicht g join leden l on l.zwift_id = g.zwift_id
  where l.weight_kg is not null and abs(g.kg - l.weight_kg) >= (select profiel_kg from drempels)

  union all
  select 6, 'meettype', coalesce(meettype, '(leeg)'), 'race-uitslagen per meettype', count(*) from uitslagen group by meettype
) uitkomst
order by nr, signaal, groep, wat;
