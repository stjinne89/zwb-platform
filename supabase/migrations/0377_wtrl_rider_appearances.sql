-- Optredens per renner per WTRL-team (2026-11-30).
--
-- De stand Gereden van de teamindeling telt hoe vaak een renner dit seizoen
-- voor welk subteam reed. WTRL houdt dat zelf bij in de teamgegevens die het
-- WTRL-script (`npm run wtrl`, 0361) al ophaalt: `appearancesRound` (deze ronde)
-- en `appearancesSeason` (de eerdere rondes van het seizoen), gemeten
-- 2026-11-30. De Race of Truth van ronde 1 telt WTRL niet mee.
--
-- Leeg bij de plak van My Teams op /beheer/zrl/teams: die tekst heeft ze niet.
-- De rijen worden bij elke import vervangen (`saveWtrlTeams`), dus de waarden
-- gelden op `wtrl_teams.imported_at`.

alter table public.wtrl_team_riders
  add column if not exists appearances_round smallint check (appearances_round is null or appearances_round >= 0),
  add column if not exists appearances_season smallint check (appearances_season is null or appearances_season >= 0);

notify pgrst, 'reload schema';
