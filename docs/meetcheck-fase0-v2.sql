-- Meetcheck, fase 0, tweede run: de signalen na de eerste meting bijgesteld.
--
-- Alleen-lezend, net als docs/meetcheck-fase0.sql: plak het geheel in de
-- SQL-editor van Supabase (productie). Eén tabel met aantallen, geen namen,
-- Zwift-ID's of waarden per renner.
--
-- Wat er anders is dan in de eerste run (uitkomst 2026-12-02 in PLAN.md):
--   * Watt per hartslag vergelijkt binnen met binnen en buiten met buiten.
--     Buiten rol je ook zonder te trappen, dus het gemiddelde vermogen per
--     hartslag ligt lager; wie in het najaar naar binnen gaat, leek in de eerste
--     run 10 tot 20 % "efficiënter". Daardoor gaf 12 van de 27 leden een signaal.
--   * Ook een nieuw apparaat telt alleen binnen dezelfde omgeving: van een
--     Garmin buiten naar Zwift binnen is geen wissel van meter.
--   * Alleen ritten met een bekende FTP en NP tellen als duurrit; in de eerste
--     run telde een rit zonder FTP altijd mee, ook een race.
--   * Een race wordt alleen vergeleken met races van hetzelfde soort (race,
--     tijdrit, ploegentijdrit), en alleen uitslagen met vermogen tellen.
--   * Nieuw: de strengere regel voor tegenstanders, en per groep hoeveel
--     renners minstens één signaal krijgen.
--
-- Getest op een lokale Postgres 16 met een nagebouwd schema en verzonnen
-- ritten en races. Op 2026-12-02 door de eigenaar op productie gedraaid; de
-- uitkomst staat in PLAN.md. De regels staan nu in src/lib/meetcheck/rules.ts.

with drempels as (
  select
    6    as maanden,
    1200 as min_seconden,
    120  as zelfde_start_s,
    0.10 as max_duurverschil,
    0.5  as zelfde_sensor_pct,
    4.0  as meters_pct,
    3    as meters_ritten,
    0.85 as max_if,
    8.0  as ef_pct,
    12.0 as ef_pct_streng,      -- ter vergelijking: hoeveel blijft er over bij 12 %
    42   as basis_dagen,
    4    as basis_ritten,
    8.0  as race_pct,
    90   as race_dagen,
    3.0  as gewicht_pct,
    3.0  as profiel_kg
),

leden as (
  select p.id, p.zwift_id, p.weight_kg
  from public.profiles p
  where not p.is_test and not p.is_demo
),

ritten as (
  select
    a.id,
    a.profile_id,
    a.start_date,
    (a.start_date at time zone 'Europe/Amsterdam')::date as dag,
    a.moving_time_seconds as seconden,
    -- Binnen: een virtuele rit of een rit die Strava als trainer markeert.
    (a.sport_type = 'VirtualRide' or coalesce(a.trainer, false)) as binnen,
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

-- ── Signaal 1: twee meters (ongewijzigd) ───────────────────────────────────
paren as (
  select z.profile_id, 100 * (z.watt - o.watt) / o.watt as verschil_pct
  from ritten z
  join ritten o
    on o.profile_id = z.profile_id and o.id <> z.id and o.apparaat not ilike 'zwift%'
  cross join drempels d
  where z.apparaat ilike 'zwift%'
    and abs(extract(epoch from (z.start_date - o.start_date))) <= d.zelfde_start_s
    and abs(z.seconden - o.seconden) <= d.max_duurverschil * greatest(z.seconden, o.seconden)
),
meters_signaal as (
  select p.profile_id
  from paren p cross join drempels d
  group by p.profile_id, d.meters_pct, d.meters_ritten
  having count(*) filter (where p.verschil_pct >= d.meters_pct) >= d.meters_ritten
),

-- ── Signaal 2 en 3: watt per hartslag, binnen en buiten apart ──────────────
duurritten as (
  select r.*, r.watt / r.hartslag as ef
  from ritten r
  cross join drempels d
  join lateral (
    select h.ftp_watts
    from public.profile_ftp_history h
    where h.profile_id = r.profile_id and h.effective_from <= r.dag
    order by h.effective_from desc
    limit 1
  ) f on true
  where r.hartslag >= 80
    and r.np is not null
    and r.np / f.ftp_watts <= d.max_if
),
weken as (
  select profile_id, binnen, date_trunc('week', dag)::date as week,
         percentile_cont(0.5) within group (order by ef) as ef_week
  from duurritten
  group by 1, 2, 3
  having count(*) >= 2
),
weken_vergeleken as (
  select
    w.profile_id,
    w.binnen,
    w.week,
    100 * (w.ef_week - b.ef_basis) / b.ef_basis as sprong_pct,
    exists (
      select 1
      from duurritten n
      where n.profile_id = w.profile_id and n.binnen = w.binnen
        and n.dag >= w.week and n.dag < w.week + 7
        and n.apparaat not in (
          select o.apparaat
          from duurritten o
          where o.profile_id = w.profile_id and o.binnen = w.binnen
            and o.dag >= w.week - d.basis_dagen and o.dag < w.week
        )
    ) as nieuw_apparaat
  from weken w
  cross join drempels d
  cross join lateral (
    select percentile_cont(0.5) within group (order by o.ef) as ef_basis, count(*) as n
    from duurritten o
    where o.profile_id = w.profile_id and o.binnen = w.binnen
      and o.dag >= w.week - d.basis_dagen and o.dag < w.week
  ) b
  where b.n >= d.basis_ritten
),
ef_reeks as (
  select
    v.*,
    lag(v.sprong_pct) over p as vorige_pct,
    lag(v.week) over p as vorige_week,
    v.nieuw_apparaat or coalesce(lag(v.nieuw_apparaat) over p, false) as wissel
  from weken_vergeleken v
  window p as (partition by v.profile_id, v.binnen order by v.week)
),
ef_per_lid as (
  select
    e.profile_id,
    bool_or(e.sprong_pct >= d.ef_pct) as een_week,
    bool_or(e.sprong_pct >= d.ef_pct and e.vorige_pct >= d.ef_pct and e.week - e.vorige_week <= 14) as signaal,
    bool_or(e.sprong_pct >= d.ef_pct_streng and e.vorige_pct >= d.ef_pct_streng and e.week - e.vorige_week <= 14) as signaal_streng,
    bool_or(e.sprong_pct >= d.ef_pct and e.vorige_pct >= d.ef_pct and e.week - e.vorige_week <= 14 and e.wissel) as wissel_signaal,
    bool_or(e.sprong_pct >= d.ef_pct_streng and e.vorige_pct >= d.ef_pct_streng and e.week - e.vorige_week <= 14 and e.wissel) as wissel_streng,
    bool_or(e.binnen) as binnen_vergeleken,
    bool_or(not e.binnen) as buiten_vergeleken
  from ef_reeks e
  cross join drempels d
  group by e.profile_id
),

-- ── Signaal 4 en 5: Zwift-uitslagen, per soort race ────────────────────────
uitslagen as (
  select
    s.zwift_event_id,
    coalesce(nullif(s.data->>'eventType', ''), '?') as soort,
    to_timestamp((sg->>'startAt')::bigint / 1000.0) as gereden,
    r->>'profileId' as zwift_id,
    nullif(r->>'weightKg', '')::numeric as kg,
    nullif(r->'criticalPower'->>'m20', '')::numeric as cp20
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
-- Racevermogen: alleen uitslagen met vermogen, en alleen tegen dezelfde soort race.
racevermogen as (
  select
    u.zwift_id, u.groep, u.soort, u.gereden, u.wkg20,
    eerder.beste, eerder.n as eerdere_races,
    100 * (u.wkg20 - eerder.beste) / eerder.beste as sprong_pct
  from uitslagen_groep u
  cross join drempels d
  cross join lateral (
    select max(o.wkg20) as beste, count(*) as n
    from uitslagen_groep o
    where o.zwift_id = u.zwift_id and o.soort = u.soort and o.wkg20 is not null
      and o.gereden < u.gereden
      and o.gereden >= u.gereden - make_interval(days => d.race_dagen)
  ) eerder
  where u.wkg20 is not null
),
race_reeks as (
  select
    v.*,
    100 * (lead(v.wkg20, 1) over w - v.beste) / v.beste as volgende_pct,
    100 * (lead(v.wkg20, 2) over w - v.beste) / v.beste as daarna_pct
  from racevermogen v
  window w as (partition by v.zwift_id, v.soort order by v.gereden)
),
-- Gewicht: over alle soorten race heen (gewicht hangt niet van het parcours af).
gewicht as (
  select
    u.zwift_id, u.groep,
    100 * (gew.mediaan - u.kg) / gew.mediaan as omlaag_pct
  from uitslagen_groep u
  cross join drempels d
  cross join lateral (
    select percentile_cont(0.5) within group (order by o.kg) as mediaan
    from (
      select o.kg
      from uitslagen_groep o
      where o.zwift_id = u.zwift_id and o.kg is not null
        and o.gereden < u.gereden
        and o.gereden >= u.gereden - make_interval(days => d.basis_dagen)
      order by o.gereden desc
      limit 3
    ) o
  ) gew
  where u.kg is not null
),
renners as (
  select
    g.zwift_id,
    g.groep,
    coalesce(rv.met_vermogen, 0) as races_met_vermogen,
    coalesce(rv.sprong, false) as sprong,
    coalesce(rv.bevestigd, false) as bevestigd,
    coalesce(rv.drie, false) as drie,
    g.gewicht_omlaag
  from (
    select zwift_id, groep, bool_or(omlaag_pct >= (select gewicht_pct from drempels)) as gewicht_omlaag
    from gewicht group by zwift_id, groep
  ) g
  left join (
    select
      v.zwift_id,
      count(*) as met_vermogen,
      bool_or(v.eerdere_races >= 2 and v.sprong_pct >= d.race_pct) as sprong,
      bool_or(v.eerdere_races >= 2 and v.sprong_pct >= d.race_pct and v.volgende_pct >= d.race_pct) as bevestigd,
      bool_or(v.eerdere_races >= 2 and v.sprong_pct >= d.race_pct and v.volgende_pct >= d.race_pct
                and v.daarna_pct >= d.race_pct) as drie
    from race_reeks v cross join drempels d
    group by v.zwift_id
  ) rv on rv.zwift_id = g.zwift_id
),
laatste_racegewicht as (
  select distinct on (u.zwift_id) u.zwift_id, u.kg
  from uitslagen_groep u
  where u.groep = 'leden' and u.kg is not null
  order by u.zwift_id, u.gereden desc
),
profiel_afwijking as (
  select l.id as profile_id
  from laatste_racegewicht g join leden l on l.zwift_id = g.zwift_id
  where l.weight_kg is not null and abs(g.kg - l.weight_kg) >= (select profiel_kg from drempels)
),

-- ── Leden met minstens één signaal, zoals het plan ze nu wil ───────────────
-- Twee meters, watt per hartslag na een apparaatwissel (8 %), racevermogen
-- (twee races op rij) en de twee gewichtssignalen. Watt per hartslag zonder
-- wissel telt niet mee; dat staat er los bij om over te beslissen.
leden_signalen as (
  select profile_id, 'twee meters' as soort from meters_signaal
  union all
  select profile_id, 'wissel' from ef_per_lid where wissel_signaal
  union all
  select l.id, 'racevermogen' from renners r join leden l on l.zwift_id = r.zwift_id where r.bevestigd
  union all
  select l.id, 'gewicht' from renners r join leden l on l.zwift_id = r.zwift_id where r.gewicht_omlaag
  union all
  select profile_id, 'profielgewicht' from profiel_afwijking
)

select * from (
  select 2 as nr, 'watt per hartslag' as signaal, 'leden' as groep, 'met genoeg duurritten (binnen of buiten apart)' as wat, count(*)::bigint as aantal from ef_per_lid
  union all
  select 2, 'watt per hartslag', 'leden', '... vergeleken binnen', count(*) filter (where binnen_vergeleken) from ef_per_lid
  union all
  select 2, 'watt per hartslag', 'leden', '... vergeleken buiten', count(*) filter (where buiten_vergeleken) from ef_per_lid
  union all
  select 2, 'watt per hartslag', 'leden', 'één week ≥ 8 % hoger (geen signaal)', count(*) filter (where een_week) from ef_per_lid
  union all
  select 2, 'watt per hartslag', 'leden', 'twee weken op rij ≥ 8 % hoger', count(*) filter (where signaal) from ef_per_lid
  union all
  select 2, 'watt per hartslag', 'leden', 'twee weken op rij ≥ 12 % hoger', count(*) filter (where signaal_streng) from ef_per_lid
  union all
  select 3, 'nieuw apparaat', 'leden', 'SIGNAAL: ≥ 8 % en een nieuw apparaat in dezelfde omgeving', count(*) filter (where wissel_signaal) from ef_per_lid
  union all
  select 3, 'nieuw apparaat', 'leden', '... bij ≥ 12 %', count(*) filter (where wissel_streng) from ef_per_lid

  union all
  select 4, 'racevermogen', groep, 'renners met ≥ 3 uitslagen met vermogen', count(*) filter (where races_met_vermogen >= 3) from renners group by groep
  union all
  select 4, 'racevermogen', groep, 'sprong ≥ 8 % in één race, niet herhaald', count(*) filter (where sprong and not bevestigd) from renners group by groep
  union all
  select 4, 'racevermogen', groep, 'SIGNAAL: twee races op rij ≥ 8 %, zelfde soort race', count(*) filter (where bevestigd) from renners group by groep
  union all
  select 4, 'racevermogen', groep, '... drie races op rij', count(*) filter (where drie) from renners group by groep

  union all
  select 5, 'gewicht', groep, 'Zwift-gewicht ≥ 3 % lager dan vorige races', count(*) filter (where gewicht_omlaag) from renners group by groep

  union all
  select 7, 'tegenstanders', 'tegenstanders', 'SIGNAAL streng: racevermogen én gewicht', count(*) filter (where bevestigd and gewicht_omlaag) from renners where groep = 'tegenstanders'
  union all
  select 7, 'tegenstanders', 'tegenstanders', 'SIGNAAL streng: racevermogen drie races op rij', count(*) filter (where drie) from renners where groep = 'tegenstanders'
  union all
  select 7, 'tegenstanders', 'tegenstanders', 'SIGNAAL streng: een van beide', count(*) filter (where drie or (bevestigd and gewicht_omlaag)) from renners where groep = 'tegenstanders'

  union all
  select 8, 'totaal', 'leden', 'leden met minstens één signaal', count(distinct profile_id) from leden_signalen
  union all
  select 8, 'totaal', 'leden', '... met twee of meer soorten signaal', count(*) from (
    select profile_id from leden_signalen group by profile_id having count(distinct soort) >= 2
  ) t
) uitkomst
order by nr, signaal, groep, wat;
