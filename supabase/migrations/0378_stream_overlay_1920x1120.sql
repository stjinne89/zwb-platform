-- Livestreams via YouTube: een overlaymaat voor een Zwift-beeld van 1920×1120
-- (2026-11-30).
--
-- Wens eigenaar ("Bart's versie"): Zwift in een gemaximaliseerd venster op een
-- 1920×1200-scherm geeft een beeld van ongeveer 1920×1120, 40 pixels hoger dan
-- 16:9. Het canvas blijft 2400×1350 (16:9 voor YouTube); Zwift staat op 480,
-- 230 en de balk boven is wat lager. Omdat het canvas al bij de maat
-- '2400x1350' hoort, krijgt deze maat de sleutel '2400x1350-1120'. Zonder
-- webcamgat (keuze eigenaar). De maten staan in
-- src/lib/youtube-live/overlay-size.ts.
--
-- Geen clubdata, geen persoonsgegevens.

alter table public.event_streams drop constraint if exists event_streams_overlay_size_check;

alter table public.event_streams
  add constraint event_streams_overlay_size_check
  check (overlay_size in ('1600x900', '1920x1080', '2400x1350', '2400x1350-1120', '3200x1800', '4800x2700', '2560x1440', '3440x1935'));

notify pgrst, 'reload schema';

-- Controle na toepassen:
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'event_streams_overlay_size_check';
