-- Pop-up over een liggend conceptschema (bij 0307 en 0343).
--
-- Doorlichting 2026-12: twee schema's stonden zes weken als concept, zonder
-- dat de trainer of de renners het merkten. Twee nieuwe waarden:
-- `trainer-concept` voor de trainer (publiceer of verwijder het) en
-- `schema-concept` voor het lid (je kunt ook een andere trainer kiezen). Beide
-- lossen vanzelf op zodra er geen liggend concept meer is
-- (src/lib/integrations/member-notices.ts).

alter table public.integration_notices
  drop constraint if exists integration_notices_integration_check;

alter table public.integration_notices
  add constraint integration_notices_integration_check
  check (integration in ('strava', 'intervals', 'telegram', 'push', 'agenda', 'live', 'intervals-strava', 'trainer-concept', 'schema-concept'));

notify pgrst, 'reload schema';

-- Controle na toepassen:
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'integration_notices_integration_check';
