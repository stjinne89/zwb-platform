-- Teamloting voor een onderlinge ladderwedstrijd (2026-12-07).
--
-- Vraag eigenaar: op woensdag 9 december rijden twee ZWB-teams
-- ("Beautiful Bandits vs A Band of Beauty's", Zwift-event 5846679) tegen
-- elkaar volgens de ladderregels, met teams die eerlijk worden geloot. De
-- organisator kiest de renners, die per twee op zMAP in een pot gaan; per pot
-- beslist het lot (src/lib/team-draw/draw.ts).
--
-- Eén rij per event. riders is een array in potvolgorde:
--   { profileId, zwiftId, name, zmap, pot, team }  (team: "a" | "b" | null)
-- Zolang drawn_at leeg is, is het een selectie zonder loting (team null). De
-- server trekt de loting één keer en bewaart hem; de show speelt hem alleen af.
-- Met een loting kent de live ladderstand (/events/[id]/live) de teams.
--
-- Alleen de server leest en schrijft: RLS aan zonder policies, zoals 0372.

create table if not exists public.event_team_draws (
  event_id uuid primary key references public.events (id) on delete cascade,
  team_a text not null check (length(trim(team_a)) between 1 and 60),
  team_b text not null check (length(trim(team_b)) between 1 and 60),
  riders jsonb not null default '[]'::jsonb check (jsonb_typeof(riders) = 'array'),
  drawn_at timestamptz,
  drawn_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.event_team_draws enable row level security;

notify pgrst, 'reload schema';

-- Controle na toepassen:
-- select relrowsecurity from pg_class where relname = 'event_team_draws';
