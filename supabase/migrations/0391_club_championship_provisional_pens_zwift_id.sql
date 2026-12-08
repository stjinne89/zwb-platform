-- Handmatige pen op de voorlopige startlijst per Zwift-ID in plaats van per
-- profiel (2026-12-08). Rosternamen zonder account doen ook mee aan het
-- clubkampioenschap (eigenaar: "Ook rosternamen") en hebben geen profiel; de
-- Zwift-ID is wat leden en rosternamen gemeen hebben, net als in
-- omnium_development (0389).
--
-- Bestaande keuzes gaan mee via de Zwift-ID van het profiel; een keuze voor
-- een profiel zonder geldige Zwift-ID vervalt.

alter table public.omnium_provisional_pens add column if not exists zwift_id text;

update public.omnium_provisional_pens pp
   set zwift_id = trim(p.zwift_id)
  from public.profiles p
 where p.id = pp.profile_id
   and pp.zwift_id is null;

delete from public.omnium_provisional_pens
 where zwift_id is null or zwift_id !~ '^[0-9]{1,20}$';

-- Twee profielen met dezelfde Zwift-ID: de laatste keuze blijft.
delete from public.omnium_provisional_pens a
 using public.omnium_provisional_pens b
 where a.season_id = b.season_id
   and a.zwift_id = b.zwift_id
   and (a.updated_at, a.profile_id) < (b.updated_at, b.profile_id);

alter table public.omnium_provisional_pens drop constraint if exists omnium_provisional_pens_pkey;
alter table public.omnium_provisional_pens drop column if exists profile_id;
alter table public.omnium_provisional_pens alter column zwift_id set not null;
alter table public.omnium_provisional_pens drop constraint if exists omnium_provisional_pens_zwift_id_check;
alter table public.omnium_provisional_pens
  add constraint omnium_provisional_pens_zwift_id_check check (zwift_id ~ '^[0-9]{1,20}$');
alter table public.omnium_provisional_pens add primary key (season_id, zwift_id);
