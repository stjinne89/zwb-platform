# ZWBieb na zes weken — meting 2026-11-26

Meting volgens §6 van [`kennis-van-leden.md`](kennis-van-leden.md). ZWBieb staat
live sinds 2026-10-15 (`0239`, `0240`) en heeft sinds 2026-10-16 eigen
onderwerpen en spullen (`0242`).

## Methode

- Alleen lezen, via de Supabase REST-API van productie met de service role, op
  2026-11-26. Het script stond in de scratchpad, niet in de repo.
- Alleen tellingen vastgelegd. Er zijn geen namen of profiel-id's vastgelegd en
  geen teksten van berichten, tips of notities opgehaald: per tabel alleen de
  kolommen voor de telling.
- `0240` staat op productie (PLAN.md, "Nog na te lopen"), en de kolom
  `member_tips.message_id` bestaat.
- Periode: 2026-10-15 t/m 2026-11-26. Weken tellen vanaf donderdag 2026-10-15
  (week 1 = 15–21 oktober, week 6 = 19–25 november, week 7 = vandaag).
- "Eigen actie 30 dagen" = 2026-10-27 t/m 2026-11-26, zie de vergelijking
  onderaan.

## Kerncijfers

### Meedoen

| | Aantal |
|---|---|
| Toestemming gegeven (`member_knowledge`) | 2, allebei in week 1 |
| Leden met minstens één onderwerp | 2 |
| Waarvan met kennis / met spullen | 2 / 1 |
| Gekozen onderwerpen (koppelingen) | 14 (12 kennis, 2 spullen), allemaal in week 1 |
| Actieve onderwerpen | 22 (16 kennis, 6 spullen), 0 verborgen |
| Actieve onderwerpen zonder kenner of uitlener | 10 (6 kennis, 4 spullen) |
| Onderwerpen die leden zelf toevoegden | 0 |

Beide leden met een onderwerp hebben een community-rol (bestuur of moderatie).
Gewone leden doen dus nog niet mee.

Onderwerpen met een kenner: Vermogensmeters 2; Strava, intervals.icu en Garmin 2;
Zwift-racen, Trainen met schema, Eten en drinken onderweg, Toertochten en
granfondo's, Zwift-setup en smart trainers, Sleutelen en onderhoud, Banden en
tubeless, Rijden in een groep 1 elk. Spullen: Momentsleutel 1, Werkstandaard 1.

### Gesprekken

| | Aantal |
|---|---|
| Gesprekken | 0 |
| Vragers / kenners | 0 / 0 |
| Met minstens één bericht van de kenner | 0 |
| Mediane tijd tot eerste antwoord | niet te bepalen (geen gesprekken) |
| Gesloten gesprekken | 0 |
| Berichten | 0 |

"Vraag het aan" is in zes weken niet één keer gebruikt.

### Tips

| | Aantal |
|---|---|
| Tips totaal | 15 |
| `lid` (zelf geplaatst) | 0 |
| `gesprek` (uit een gesprek bewaard) | 0 |
| `import` (uit de groepsapp) | 0 |
| `bron` (Zwift Insider, door de moderatie, `0283`/`0284`) | 15 |
| `published` / `hidden` | 15 / 0 |
| Gesprekken met een bewaarde tip | 0 |
| Bij een event / bij een col | 0 / 0 |
| Per onderwerp | Zwift-racen 15 |

De vijftien tips zijn de racetips uit Zwift Insider die op 2026-10-27 (week 2)
met een migratie zijn geplaatst. Geen enkele tip komt van een lid.

### Pushmeldingen

| | Aantal |
|---|---|
| Rijen in `notification_preferences` | 22 |
| `on_knowledge_message` uitgezet | 3 |
| Leden met een pushabonnement | 7 |

### Ter vergelijking

| | Aantal |
|---|---|
| Accounts (`profiles`, `is_approved = true`) | 57 |
| Eigen actie in de laatste 30 dagen (strikt) | 32 |
| Idem, met aanmeldingen voor events | 47 |
| Leden met een ZWBieb-actie ooit | 2 |

Onder de 57 kan één beheerders- of testaccount zitten, zoals in
[`gebruiksanalyse-2026-09-17.md`](gebruiksanalyse-2026-09-17.md).

**Eigen actie, zo geteld.** Een lid telt mee als het in de laatste 30 dagen zelf een rij
schreef in een van 40 tabellen: stemmen, ZWBeter Worden-invoer (doel,
beschikbaarheid, seizoensdoel, FTP-test, voorkeuren, trainerchat, eigen
bevestiging van een training), core en mobiliteit, protocollen, Q&A,
event-foto's en -chat, verslagen, posts, onderhoud, pacing, voeding,
felicitaties, ZWBekers, ZWBieb, pushabonnement, live sessies, en
ZRL-beschikbaarheid die de renner zelf zette (`set_by` leeg). Weggelaten:
weekoverzichten (die maakt de app) en automatisch gekoppelde trainingen. De
event-aanmeldingen staan apart, omdat syncs (training, ZRL, Club Ladder, FRR)
ze ook zelf schrijven. De gebruiksanalyse van september kwam op 14 van 34,
maar telde minder onderdelen, want een deel bestond toen nog niet. De twee
cijfers zijn dus niet een-op-een te vergelijken.

## Conclusie

Werkdefinitie "onder een handvol": minder dan 5 leden met een onderwerp **en**
minder dan 5 tips.

- **Leden met een onderwerp: 2.** Allebei met een bestuurs- of moderatierol, en
  sinds week 1 is er niets bij gekomen.
- **Tips: 0 van leden.** Er staan 15 tips, maar dat zijn de Zwift Insider-tips
  (`bron`) die de moderatie met een migratie plaatste. §6 meet kennis van leden
  en noemt alleen de bronnen `lid`, `gesprek` en `import`. De bron-tips tellen
  daarom niet mee. Zou je ze wel meetellen, dan blijft de conclusie staan: de
  eerste voorwaarde ligt ruim onder de drempel, en de tweede telt geen enkele
  bijdrage van een lid.
- **Gesprekken: 0.**

ZWBieb blijft dus **onder een handvol**. Bij 32 tot 47 leden met een eigen
actie per maand komt geen van hen in ZWBieb. Dat ligt dus niet aan te weinig
gebruik van de app, maar aan ZWBieb zelf.

## Advies

1. **C (wie reed dit al) en D (delen bij wat je maakt) niet bouwen.** E (een
   vraag aan alle kenners) en F (AI met clubkennis) ook niet: die bouwen allebei
   op kenners en tips die er niet zijn. E stond al geparkeerd tot zichtbaar zou
   zijn of één-op-één gebruikt wordt. Dat is 0 keer gebeurd.
2. **Eerst de import uit de groepsapp proberen** (`/beheer/citaten`). Die is
   gebouwd (`source = 'import'`) maar nog nooit gebruikt: 0 import-tips. Eén
   import van een recente WhatsApp-export laat zien of de kennis daar wel zit.
   Daar praten leden al, dus het kost hun niets extra. Dat is wat §6 voor dit
   geval voorschrijft.
3. **Daarna opnieuw meten**, bijvoorbeeld zes weken na de eerste import, met
   dezelfde tellingen. Kijk dan vooral naar tips van `import` en naar
   gesprekken.
4. Geen besluit nodig over Spullen. Twee van de zes standaard-spullen hebben een
   uitlener, maar er is niets gevraagd. Dat is te weinig om iets over de vraag
   naar uitlenen te zeggen.

## Niet gemeten

- **Paginabezoek**: de app houdt het niet bij. Hoe vaak leden `/zwbieb`, de
  Leeszaal of "Weet van" op een profiel openen, is dus onbekend. Het kan zijn
  dat leden wel lezen, met name de Leeszaal en de bron-tips, maar niets
  schrijven.
- **Inloggen**: Supabase Auth is bewust niet per gebruiker uitgelezen.
- **Of pushmeldingen over ZWBieb aankwamen**: aflevering wordt niet gelogd, en
  er waren geen berichten om een melding over te sturen.
- **Waarom leden niet meedoen**: daarvoor zou je het ze moeten vragen.
- De "eigen actie"-telling is een benadering. Of een rij echt door het lid zelf
  is geschreven, verschilt per tabel (zie de toelichting hierboven).
