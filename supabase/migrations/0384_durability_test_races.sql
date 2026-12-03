-- ZWBriljant: een wedstrijd als durability-test.
--
-- Vraag van de eigenaar (2026-12-03): de 20 minuten na 1000 kJ kunnen ook in
-- een wedstrijd vallen; het lid vinkt die race dan aan en hij telt als
-- testdag, net als de afgevinkte taak van het protocol. Alleen aangevinkt,
-- nooit vanzelf: in een race is de beste 20 minuten vaak geen 20 minuten
-- voluit (draft, finale).
--
-- Per race één rij; de dag is de racedag in Amsterdamse tijd, waarop
-- intervals.icu de 20 minuten na het werk afleest. Alleen voor het lid zelf.

create table if not exists public.durability_test_races (
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  event_id uuid not null,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (profile_id, event_id)
);

create index if not exists durability_test_races_profile_day_idx
  on public.durability_test_races (profile_id, day desc);

alter table public.durability_test_races enable row level security;

drop policy if exists durability_test_races_select_own on public.durability_test_races;
create policy durability_test_races_select_own
  on public.durability_test_races for select
  to authenticated
  using (profile_id = (select auth.uid()));

drop policy if exists durability_test_races_insert_own on public.durability_test_races;
create policy durability_test_races_insert_own
  on public.durability_test_races for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

drop policy if exists durability_test_races_delete_own on public.durability_test_races;
create policy durability_test_races_delete_own
  on public.durability_test_races for delete
  to authenticated
  using (profile_id = (select auth.uid()));
