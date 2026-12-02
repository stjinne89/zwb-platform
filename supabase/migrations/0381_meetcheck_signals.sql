-- Meetcheck, fase 1: opvallende metingen als signaal voor het lid en de trainer.
--
-- Plan in het plannenboek ("Meetcheck: opvallende metingen als signaal"),
-- gemeten met docs/meetcheck-fase0.sql en -v2.sql (uitkomst in PLAN.md). Een
-- dagelijkse job (/api/meetcheck/daily) rekent per lid uit bestaande ritten en
-- ZRL-uitslagen of een meting opvalt, en bewaart dan één rij per signaal.
-- Een signaal is geen oordeel en heeft geen gevolgen: het lid ziet het, kan het
-- afsluiten met "opgelost" of een toelichting, en de trainer ziet de twee
-- signalen uit trainingsdata.
--
-- Soorten:
--   twee-meters     Zwift meet hoger dan een tweede opname van dezelfde rit.
--   apparaat        meer watt bij dezelfde hartslag na een nieuw apparaat.
--   racevermogen    beste 20 minuten in races op rij boven het eigen beste.
--   gewicht         Zwift-gewicht lager dan in de races daarvoor.
--   profielgewicht  Zwift-gewicht anders dan op het profiel.
--
-- Bewaren: tot 60 dagen nadat de job het signaal voor het laatst zag; de job
-- ruimt daarna op. Er staat geen kopie van ritdata in, alleen het percentage
-- en een paar kenmerken (aantal ritten of races, apparaatnaam).
--
-- Lezen: het lid zelf alles; een trainer (current_user_can_train_profile, 0037)
-- alleen twee-meters en apparaat. Gewicht en racevermogen niet: gewicht ziet
-- alleen het lid, racevermogen in fase 2 de captain. Schrijven alleen de server
-- met de service role, ook het afsluiten (na de controle dat het eigen rijen zijn).

create table if not exists public.meetcheck_signals (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null
    check (kind in ('twee-meters', 'apparaat', 'racevermogen', 'gewicht', 'profielgewicht')),
  -- Het begin van wat opvalt: de eerste rit, week of race die meetelt.
  since date not null,
  -- Procent; bij profielgewicht het verschil in kg (positief: Zwift hoger).
  value numeric(6, 1) not null,
  detail jsonb not null default '{}'::jsonb,
  first_found_at timestamptz not null default now(),
  last_found_at timestamptz not null default now(),
  closed_at timestamptz,
  close_reason text check (close_reason in ('opgelost', 'toelichting')),
  note text check (note is null or length(btrim(note)) between 1 and 280),
  check ((closed_at is null) = (close_reason is null)),
  unique (profile_id, kind, since)
);

create index if not exists meetcheck_signals_profile_idx
  on public.meetcheck_signals (profile_id, last_found_at desc);

alter table public.meetcheck_signals enable row level security;

revoke all on public.meetcheck_signals from anon;
revoke insert, update, delete on public.meetcheck_signals from authenticated;
grant select on public.meetcheck_signals to authenticated;

drop policy if exists "meetcheck_signals_select" on public.meetcheck_signals;
create policy "meetcheck_signals_select" on public.meetcheck_signals
  for select to authenticated
  using (
    (select auth.uid()) = profile_id
    or (
      kind in ('twee-meters', 'apparaat')
      and public.current_user_can_train_profile(profile_id)
    )
  );

-- De ZRL-uitslagen per renner, zonder de rest van de snapshot (startlijst,
-- passages) naar de server te halen. Alleen de service role.
create or replace function public.meetcheck_race_rows(zwift_ids text[])
returns table (zwift_id text, event_type text, raced_at timestamptz, weight_kg numeric, cp20_watts numeric)
language sql
stable
security definer
set search_path = public
as $$
  select
    r->>'profileId',
    coalesce(nullif(s.data->>'eventType', ''), '?'),
    to_timestamp((sg->>'startAt')::bigint / 1000.0),
    nullif(r->>'weightKg', '')::numeric,
    nullif(r->'criticalPower'->>'m20', '')::numeric
  from public.zrl_race_snapshots s
  cross join lateral jsonb_array_elements(coalesce(s.data->'subgroups', '[]'::jsonb)) sg
  cross join lateral jsonb_array_elements(coalesce(sg->'results', '[]'::jsonb)) r
  where r->>'profileId' = any (zwift_ids)
    and sg ? 'startAt'
$$;

revoke all on function public.meetcheck_race_rows(text[]) from public, anon, authenticated;
grant execute on function public.meetcheck_race_rows(text[]) to service_role;

-- De pop-up bij een nieuw signaal gaat via integration_notices (0307, 0380).
alter table public.integration_notices
  drop constraint if exists integration_notices_integration_check;

alter table public.integration_notices
  add constraint integration_notices_integration_check
  check (integration in ('strava', 'intervals', 'telegram', 'push', 'agenda', 'live', 'intervals-strava', 'trainer-concept', 'schema-concept', 'meetcheck'));

notify pgrst, 'reload schema';

-- Controle na toepassen:
-- select policyname, cmd from pg_policies where tablename = 'meetcheck_signals';
-- select count(*) from public.meetcheck_race_rows(array['<een Zwift-ID>']);
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'integration_notices_integration_check';
