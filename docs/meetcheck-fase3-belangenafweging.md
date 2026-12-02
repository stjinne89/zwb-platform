# Meetcheck fase 3: belangenafweging (2026-12-02)

Verwerking: een lid dat een ZRL-race meereed, of de captain van het team in die
race, kijkt in de race-analyse één tegenstander zonder ZWB-account uit dezelfde
startgroep na. Het platform rekent op dat moment uit de bewaarde ZRL-uitslagen
(`zrl_race_snapshots`, alleen races met een ZWB-team) of het racevermogen en het
gewicht van die renner opvallen, en toont het resultaat. Niets wordt bewaard.

Grondslag: gerechtvaardigd belang (art. 6 lid 1 sub f AVG). De drie toetsen:

## 1. Doel

Eerlijke competitie in de ZRL. Een lid of captain dat een vermoeden heeft, kan
dat onderbouwen met feiten en zelf melden bij Zwift (ZwiftPower-meldformulier)
of WTRL. ZWB dient zelf niets in en de beslissing blijft bij WTRL en
ZwiftPower. Dat belang delen alle renners in die race, ook de opgezochte.

## 2. Noodzaak

- De gegevens zijn de uitslagen die Zwift zelf toont en die ZWB al bewaart voor
  de race-analyse. Er komt geen bron bij.
- Zonder het hulpmiddel zoeken leden dezelfde gegevens met de hand op
  ZwiftPower, zonder vaste regel en met meer kans op een onterechte melding.
- Kleiner kan niet zinvol: één renner per keer, alleen uit de eigen startgroep,
  alleen voor wie de race reed of het team leidt.

## 3. Afweging

Belang van de renner: niet onterecht verdacht worden, en weten wat er met zijn
gegevens gebeurt.

Maatregelen die zwaarder wegen dan het risico:

- Een strenge regel: racevermogen en gewicht samen in twee races op rij, of een
  van de twee in drie races op rij. In de metingen van fase 0 ging die bij 0 van
  de 855 tegenstanders af (PLAN.md, "Gemeten — Meetcheck fase 0").
- Gewicht alleen als verandering in procenten, nooit in kilo's (gewicht ligt
  dicht bij gezondheid, art. 9).
- Feiten zonder oordeel, met de kanttekening dat een nieuwe trainer of een
  bijgewerkt gewicht hetzelfde beeld geeft. De klachttekst zegt dat het geen
  beschuldiging is.
- Niets bewaard, geen lijst van renners met een signaal, geen markering in de
  keuzelijst: wie iets opvalt, blijkt pas na het opvragen.
- Geen gevolgen binnen ZWB en geen ontvanger buiten de club.

Informatie (art. 14): de renner is niet persoonlijk te bereiken. Daarom staat
het openbaar in de privacyverklaring (`/privacy#meetcheck-tegenstander`) en op
`/hulp/training#meetcheck-tegenstander` (art. 14 lid 5 sub b).

## 4. Wat open blijft

- **Geen juridische toets vooraf.** De eigenaar koos op 2026-12-02 voor
  "Bouwen en meteen aan". Dit stuk is de eigen afweging, geen advies van een
  jurist. De vragen in `docs/renner-toetsen-onderzoek-2026-12-02.md` §4 en §7
  gelden ook hier.
- **Bezwaar (art. 21).** De privacyverklaring noemt het mailadres. Er is nog geen
  uitsluitlijst in de code: een bezwaar vraagt nu een kleine wijziging
  (een tabel met Zwift-ID's die `loadOpponentScope` overslaat).
- **Geen log en geen limiet.** Wie hoe vaak opzoekt, wordt niet bijgehouden. De
  groep gebruikers is klein en bekend (leden die meereden, captains); bij
  misbruik is een log de eerste stap.
- **Precisie onbekend.** Hoe vaak een signaal terecht is, is niet gemeten. De
  strenge regel moet over een paar maanden opnieuw gemeten worden.
