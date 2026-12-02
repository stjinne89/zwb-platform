-- Meetcheck, fase 2 en 3: de captain en tegenstanders.
--
-- Fase 2: de captain of co-captain van een ZRL-team leest het signaal
-- racevermogen van een lid van dat team, pas als het lid het minstens 7 dagen
-- eerder kreeg, met de toelichting van het lid. Gewicht en de signalen uit
-- trainingsdata ziet de captain niet. "Captain" zoals captainTeamIds in
-- src/lib/zrl-analysis/load.ts: een rol in team_members of teams.captain_id,
-- met de subteams van een hoofdteam.
--
-- Fase 3: de racefeiten van één renner uit de bevroren ZRL-uitslagen, voor de
-- check van een tegenstander op verzoek (src/lib/meetcheck/opponent.ts). Er
-- wordt niets van tegenstanders bewaard; de functie leest alleen. Alleen de
-- service role.

create or replace function public.current_user_captains_profile(target_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with led as (
    select tm.team_id from public.team_members tm
    where tm.profile_id = (select auth.uid()) and tm.role in ('captain', 'co-captain')
    union
    select t.id from public.teams t where t.captain_id = (select auth.uid())
  ),
  scope as (
    select team_id from led
    union
    select c.id from public.teams c where c.parent_team_id in (select team_id from led)
  )
  select exists (
    select 1
    from public.team_members m
    join public.teams t on t.id = m.team_id
    where m.profile_id = target_profile_id
      and t.type = 'zrl'
      and m.team_id in (select team_id from scope)
  );
$$;

revoke all on function public.current_user_captains_profile(uuid) from public, anon;
grant execute on function public.current_user_captains_profile(uuid) to authenticated;

drop policy if exists "meetcheck_signals_select" on public.meetcheck_signals;
create policy "meetcheck_signals_select" on public.meetcheck_signals
  for select to authenticated
  using (
    (select auth.uid()) = profile_id
    or (
      kind in ('twee-meters', 'apparaat')
      and public.current_user_can_train_profile(profile_id)
    )
    or (
      kind = 'racevermogen'
      and first_found_at <= now() - interval '7 days'
      and public.current_user_captains_profile(profile_id)
    )
  );

-- Per race van één renner: het Zwift-event, de naam, de soort, het moment, het
-- gewicht, de beste 20 minuten en het meettype. Alleen wat Zwift in de uitslag
-- toont en ZwiftPower ook laat zien; geen hartslag.
create or replace function public.meetcheck_race_facts(target_zwift_id text)
returns table (
  zwift_event_id text,
  event_name text,
  event_type text,
  raced_at timestamptz,
  weight_kg numeric,
  cp20_watts numeric,
  power_type text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.zwift_event_id,
    nullif(s.data->>'eventName', ''),
    coalesce(nullif(s.data->>'eventType', ''), '?'),
    to_timestamp((sg->>'startAt')::bigint / 1000.0),
    nullif(r->>'weightKg', '')::numeric,
    nullif(r->'criticalPower'->>'m20', '')::numeric,
    nullif(r->>'powerType', '')
  from public.zrl_race_snapshots s
  cross join lateral jsonb_array_elements(coalesce(s.data->'subgroups', '[]'::jsonb)) sg
  cross join lateral jsonb_array_elements(coalesce(sg->'results', '[]'::jsonb)) r
  where r->>'profileId' = target_zwift_id
    and sg ? 'startAt'
$$;

revoke all on function public.meetcheck_race_facts(text) from public, anon, authenticated;
grant execute on function public.meetcheck_race_facts(text) to service_role;

notify pgrst, 'reload schema';

-- Controle na toepassen:
-- select policyname, qual from pg_policies where tablename = 'meetcheck_signals';
-- select has_function_privilege('authenticated', 'public.meetcheck_race_facts(text)', 'execute'); -- false
-- select count(*) from public.meetcheck_race_facts('<een Zwift-ID>');
