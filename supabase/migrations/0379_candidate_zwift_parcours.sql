-- Het parcours dat ZWB het laatst van Zwift overnam voor een gepubliceerd
-- Zwift-concept.
--
-- Zwift maakt de terugkerende ZWB Monday Ride een week vooruit aan als kopie
-- van de vorige week; de organisator kiest het parcours pas daarna. De
-- uurlijkse Zwift-sync zette zo'n rit direct op de kalender en werkte hem
-- nooit meer bij, dus de kalender toonde het parcours van de week ervoor
-- (2026-11-30: London Calling op ZWB, Bon Voyage op Zwift). Nu haalt de sync
-- het parcours van komende gepubliceerde clubevents elk uur opnieuw op.
--
-- Deze kolom is het ijkpunt: verandert Zwift niets ten opzichte van wat hier
-- staat, dan blijft het event zoals het is, ook als iemand het parcours in ZWB
-- met de hand aanpaste. Pas als Zwift zelf verandert, gaat het nieuwe parcours
-- over het event heen.
--
-- Vorm: {"zwift_route_id": bigint, "laps": int, "distance_km": number,
-- "elevation_m": int, "location": text}; elk veld mag null zijn. Leeg: nog
-- nooit van Zwift overgenomen (oudere concepten, of Zwift gaf het event niet).

alter table public.external_event_candidates
  add column if not exists zwift_parcours jsonb;
