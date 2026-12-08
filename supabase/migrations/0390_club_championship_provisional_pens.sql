-- Voorlopige startlijst van het clubkampioenschap (2026-12-08): beheer zet een
-- lid met de hand in een pen (eigenaar: "Ik wil renners kunnen aanpassen in
-- pen"). Zonder rij volgt de pen uit profiel en categorie (vrouw: Dames;
-- anders de hoogste van Zwift en WTRL). Alleen voor de lijst vóór de
-- inschrijving: daarna telt de pen waarin iemand zich inschreef.
--
-- Per seizoen en profiel; alleen beheer leest. Schrijven via de serveractie
-- met de service-role, na de controle op omnium.manage.

create table if not exists public.omnium_provisional_pens (
  season_id uuid not null references public.omnium_seasons(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  league text not null check (length(league) between 1 and 20),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  primary key (season_id, profile_id)
);

alter table public.omnium_provisional_pens enable row level security;

drop policy if exists "omnium_provisional_pens_manage_read" on public.omnium_provisional_pens;
create policy "omnium_provisional_pens_manage_read" on public.omnium_provisional_pens
  for select to authenticated
  using ((select public.current_user_has_permission('omnium.manage')));
