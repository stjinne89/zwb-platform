-- Krachtdagen in de beschikbaarheid (bij 0115).
--
-- Vraag van de eigenaar (2026-12-03): in de beschikbaarheid per dag kunnen
-- aanvinken dat je die dag krachttraining doet, zodat het schema daar rekening
-- mee houdt: geen sleutelsessie op die dag en liefst ook niet de dag erna
-- (lib/training/strength-plan.ts). Net als de minuten per rij: het
-- standaardpatroon (week_start null) of één week die het lid apart invult.
--
-- Een lijst weekdagen ('ma' t/m 'zo'), zoals de sleutels van minutes_by_day.
-- Bestaande rijen krijgen een lege lijst: niemand heeft nog krachtdagen.
--
-- De rechten blijven die van de tabel (0115): het lid zelf en wie het schema
-- van het lid mag beheren.

alter table public.training_availability
  add column if not exists strength_days text[] not null default '{}';

alter table public.training_availability
  drop constraint if exists training_availability_strength_days_check;

alter table public.training_availability
  add constraint training_availability_strength_days_check
  check (strength_days <@ array['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']::text[]);

notify pgrst, 'reload schema';

-- Controle na toepassen:
-- select column_name, data_type, column_default from information_schema.columns
--   where table_name = 'training_availability' and column_name = 'strength_days';
-- select count(*) from public.training_availability where strength_days <> '{}';
