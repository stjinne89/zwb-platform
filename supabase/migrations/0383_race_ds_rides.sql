-- ZWBeter racen: de eigen uitkomsten uit een opname van de Director Sportif
-- (Sauce-mod), naast de uitslag in de race-analyse.
--
-- Vraag van de eigenaar (2026-12-02): de DS-opname en de racekaart samen met
-- de uitslag en de live-stand in de race-analyse ("Nee je mag dit bouwen").
-- De browser rekent de opname door; bewaard wordt alleen wat over het lid zelf
-- gaat: tijd per plek in de groep, plek bij elke sprint en KOM, lossen,
-- powerups en de gemeten draft. Niet de opname en niet de anonieme renners
-- eromheen.
--
-- Alleen voor het lid zelf: lezen, bewaren en weghalen van de eigen rij.

create table if not exists public.race_ds_rides (
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  zwift_event_id bigint not null check (zwift_event_id > 0),
  raced_at timestamptz not null,
  summary jsonb not null check (jsonb_typeof(summary) = 'object' and pg_column_size(summary) < 65536),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (profile_id, zwift_event_id)
);

alter table public.race_ds_rides enable row level security;

drop policy if exists race_ds_rides_select_own on public.race_ds_rides;
create policy race_ds_rides_select_own
  on public.race_ds_rides for select
  to authenticated
  using (profile_id = (select auth.uid()));

drop policy if exists race_ds_rides_insert_own on public.race_ds_rides;
create policy race_ds_rides_insert_own
  on public.race_ds_rides for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

drop policy if exists race_ds_rides_update_own on public.race_ds_rides;
create policy race_ds_rides_update_own
  on public.race_ds_rides for update
  to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));

drop policy if exists race_ds_rides_delete_own on public.race_ds_rides;
create policy race_ds_rides_delete_own
  on public.race_ds_rides for delete
  to authenticated
  using (profile_id = (select auth.uid()));
