-- Livestreams (2026-12-07): OBS vanzelf starten op de geplande tijd.
--
-- Idee van een lid (een OBS-script dat de stream op de geplande YouTube-tijd
-- start). Gebouwd in de stream-hulp (0340) in plaats van als OBS-script: dan
-- werkt het op Windows en Mac, zonder losse webserver.
--
-- Per stream een schakelaar, standaard uit. Fase 3 koos bewust voor een klik
-- (geen automatische start); met de schakelaar blijft het een keuze van het
-- lid, alleen vooraf gemaakt. De stream-hulp krijgt de geplande streams met de
-- schakelaar aan bij elke terugmelding (`POST /api/youtube/hulp`) en start OBS
-- op `scheduled_start_at`. Meer dan een minuut te laat: niet meer.
--
-- Vereist 0338. Leesrechten volgen de tabel (select voor goedgekeurde leden);
-- schrijven alleen via de service-role.

alter table public.event_streams
  add column if not exists auto_start boolean not null default false;

notify pgrst, 'reload schema';

-- Controle na toepassen:
-- select column_name, data_type, column_default from information_schema.columns
--   where table_name = 'event_streams' and column_name = 'auto_start';
