# Director Sportif en de "penalty box" (onderzoek 2026-12-01)

Vraag van de eigenaar (2026-12-01): het Zwift Insider-artikel
[Pack Riding Efficiency in Zwift: Drafting, Vans, and the Penalty Box](https://zwiftinsider.com/penalty-box/)
(Paul Curtis, 30 november 2026) toetsen, kijken wat de Sauce-mod
**Director Sportif** (DS) doet, en wat ZWB eruit kan halen.

Eerst alleen onderzocht; daarna zijn voorstel 1, 2 en 5 gebouwd (zie "Wat ZWB eruit kan halen").

## Conclusie

- **Het is geen officiële Zwift-functie.** Zwift heeft niets aangekondigd. De
  "box" is afgeleid door de maker van de DS, uit ongeveer 2.000 renneruren
  opnames (vooral groepsritten). Eén bron, niet onafhankelijk bevestigd, en de
  constanten zijn in de laatste twee weken nog verschoven.
- **De box zit in Sauce, niet in de webapp.** Hij hangt af van meters
  wielafstand en een halve meter zijwaarts, elke seconde, met de tijden van
  alle renners op één moment gelegd. ZWB DS haalt de spelersstatus om de paar
  seconden op met ~30 per minuut voor het hele veld. Dat is niet fijn genoeg.
- **Meeste waarde voor de minste moeite:** leden naar de DS-mod wijzen (gratis,
  af), en vanuit ZWB **racekaarten voor de DS** maken uit wat het platform al
  per ZRL-race weet.
- **Ons pacingplan rekent met 30 % draft.** Dat klopt voor een renner die goed
  zit (3–4 m achter het wiel), maar niet voor wie op het wiel plakt. Niet
  aanpassen zolang het niet zelf gemeten is.

## Wat het artikel zegt

- Zwift **toont** een draft van ongeveer 30 % (één renner voor je), 36 % (twee)
  en 40 % (drie of meer) van je luchtweerstand, tot ~46 %.
- **De box:** recht achter een renner, terwijl je zijn snelheid houdt of tot
  3 km/u sneller rijdt, **past** Zwift maar ~8 % van je luchtweerstand toe als
  draft, terwijl het de volle draft blijft tonen. Op het wiel (0 m) kost dat 78
  % van de draft; op 1,5 m 49 %, op 2 m 27 %, op 3 m 10 %, vanaf 4 m niets.
- **Beste plek:** 3–4 m wielafstand achter één renner. Een renner van 78 kg met
  fiets van 7 kg betaalt op 40 km/u in de box ongeveer 60 W extra.
- **Uit de box:** terugzakken (langzamer dan het wiel), met meer dan 3 km/u
  passeren, of een halve meter opzij.
- **Van (draft boost):** ~1,7–2,1× zoveel besparing als de draft zwak is,
  ~1,1× diep in de groep; tot ~55 % van de luchtweerstand.
- Niet in het artikel: welke races of categorieën, of het in een ploegentijdrit
  geldt, en of Zwift het bewust zo gebouwd heeft.

Verwant, ouder: [Watt Wasting Window](https://zwiftinsider.com/watt-wasting-window/)
(april 2024): op het tweede wiel ligt een bandbreedte van 65 W (kopman op 300 W)
tot 105 W (400 W) waarin je je plek houdt; houd 2–3 m afstand.

## Toetsing

### Live: niet gedaan

De Sauce-pc (`192.168.0.134:1080`) gaf op 2026-12-01 een time-out. Zwift en
Sauce moeten openstaan, met de renner in de wereld.

### Artikel naast de broncode van de DS

Broncode: [PaulCurtis5227/director-sportif](https://github.com/PaulCurtis5227/director-sportif),
commit `2ef0bc0` (29 november 2026, v0.74.2), GPL-3.0-or-later. Gelezen:
`pages/src/engine/pack-box.mjs`, `pack-cost.mjs`, `effective-draft.mjs`,
`wheels.mjs`, `draftless.mjs`, `race-card.mjs`.

- **Klopt:** `BOX_FLOOR = 0.08`. Met 36 % getoond is (36 − 8) / 36 = 78 %
  verlies, het getal uit het artikel.
- **Nagerekend:** 85 kg, CdA 0,28, 40 km/u geeft ~235 W luchtweerstand; de box
  kost (0,36 − 0,08) × 235 ≈ 66 W. Het artikel zegt ~60 W, de code 70 W. Past
  binnen de spreiding van de CdA.
- **De code is nieuwer dan het artikel:**
  - Volle box van 1,0 tot 2,25 m hart-op-hart (wielafstand −0,5 tot 0,75 m),
    uitdovend tot 5,25 m (wielafstand 3,75 m). Zijwaarts vol tot 0,6 m, weg
    bij 0,8 m.
  - Sinds DS v0.69 snijdt de box alleen de draft van **één** wiel, tot 34 % van
    de luchtweerstand. Draft van renners verder vooruit en van een van komt
    erdoor. Diep in een groep (vier of meer voor je) toont Zwift ~45 % en krijg
    je ~22 %, niet 8 %. Het artikel noemt dat niet.
  - Op een tijdritfiets in een groepsrit meet de DS 0 W draft.
- **Wat typische renners halen** (`effective-draft.mjs`, energiebalans op drie
  opnames): in races en groepsritten 14/19/21 % bij 1/2/3 renners voor je,
  tegen 28/34/40 % getoond. Zwift Insiders minimaal-vermogen-proeven in een
  ploegentijdrit (24/32/39 %) passen wel bij de getoonde draft.

### Ons eigen model

| Waar | ZWB nu | Volgens de DS |
| --- | --- | --- |
| Pacingplan, `DRAFT_CDA_FACTOR` (`src/lib/pacing/zwift-setup.ts`) | 30 % minder luchtweerstand in de groep (aanname) | 3–4 m achter het wiel ~36 %; in de box 8–22 %; typische racer 14–21 % |
| Draft boost, `POWERUP_EFFECTS.draft` | 1,5× de besparing, 40 s | ~2× bij zwakke draft, ~1,1× in de groep |
| TT-fiets in de groep, `TT_BIKE_DRAFT_CDA_FACTOR` | 15 % (aanname) | 0 W in een groepsrit |
| ZWB DS (`src/lib/ds/`) | status om de paar seconden, geen zijwaartse positie | box vraagt 1 Hz, uitgelijnd op één moment (0,5 s verschil is al 5,5 m) |

Op 235 W luchtweerstand is het verschil tussen onze 30 % en de box (8 %) ruim
50 W. Het plan voorspelt dus te snel voor een renner die op het wiel blijft
plakken. Voor een renner die goed zit, klopt het ongeveer.

TT-fiets: de DS mat 0 W in een vrije groepsrit, wij rekenen 15 %. Of dat ook
geldt in een race waar Zwift TT-fietsen draft geeft, staat niet in de bronnen.

## Wat de DS doet

Een gratis Sauce-mod met twee vensters: **Director Sportif** (rekent, roept) en
**Grid** (toont). Het leest elke seconde Sauce' `nearby`: per renner `roadId`,
`roadPosition` (zijwaarts, 113.513 eenheden per meter), richting, snelheid,
draft, `worldTime` en `gapDistance`. Het legt alle renners op één moment en
rekent per seconde:

- **Wielafstand en L/R** tot het wiel dat de meeste draft geeft.
- **Position:** hoeveel watt je plek kost tegenover de beste plek.
- **Holding:** hoeveel je harder trapt dan nodig is om je plek te houden.
- **Pack cost / Net draft / Blocked:** de box in watt, en wat er netto van de
  getoonde draft overblijft.
- **Passing:** 1–3 km/u sneller is vastzitten, 3+ is erdoor.
- Verder: supertuck, wegdek, FRC (reserve boven FTP), groep.

Daarbovenop gesproken aanwijzingen ("calls"): gat valt, aansluiten, klim over
90 s, finale, powerup gebruiken (nooit zelf ingedrukt), burrito, aansluitherinnering
voor een event. **Racekaarten** (JSON per race: km, sprint/KOM/klim/boog/finish,
wat een boog geeft, segment-ID) laten de DS de koers voorspellen; het eigen plan
(sprint rijden of niet, powerup houden of gebruiken) blijft lokaal. Er staan
vier ZRL-kaarten van ronde 1 van 2026/27 in de repo. Opnames gaan naar een lokaal
`ndjson.gz`-bestand, met andere renners anoniem. Er is geen API naar buiten.

## Wat ZWB eruit kan halen

Gerangschikt op waarde per moeite. Alles is een voorstel.

1. **Leden naar de DS wijzen.** Op `/hulp` in de Sauce-sectie: wat de DS is en
   waar hij staat, naast onze eigen mod. Gratis, al af, en beter dan wat ZWB
   zelf kan namaken. Klein.
2. **Racekaarten voor de DS uit ZWB.** Per ZRL-race (en andere races met een
   Zwift-event) weet het platform route, sprints en KOM's
   (`route-segments.json`, met segment-ID's) en powerupbogen
   (`accentsForRoute`). Een knop op de eventpagina die een racekaart in het
   DS-formaat (`cardVersion` 1.2) downloadt, dan hoeft niemand op de maker te
   wachten. Middelgroot. Eerst nakijken of het formaat stabiel is; volgens
   `race-card.mjs` belooft de maker dat oudere kaarten blijven werken.
3. **Wielafstand in het venster ZWB TTT-plan.** Dat venster leest al Sauce'
   `nearby` voor de plek in de rij. Wielafstand erbij (uit `gapDistance` en
   `worldTime`, zoals de DS) en een kleur als je in de box zit. Alleen zinvol
   als de box in een ploegentijdrit ook geldt; dat is niet gemeten. De
   getallen zijn feiten en mogen we zelf toepassen; code letterlijk overnemen
   maakt onze mod GPL. Middelgroot, na meting.
4. **Pacingplan.** De draftfactor niet nu aanpassen. Wel kan de AI-prompt
   (`src/lib/pacing/prompt.ts`) weten dat 3–4 m achter het wiel de beste plek
   is, zodat het plan dat bij een groepsrace als tip geeft. Klein.
5. **Zelf toetsen met de Sauce-pc.** De DS installeren op de Sauce-pc, een
   groepsrit en een ZRL-race rijden met opname aan, en de opname naast onze
   aannames leggen (draft, box, TT-fiets). Of een eigen meetscript zoals
   `scripts/sauce-ds-compare.mjs` met `roadPosition` en draft erbij. Dit
   bepaalt of 3 en 4 de moeite waard zijn.

De eigenaar koos op 2026-12-01 **1, 2 en 5**, en alle drie zijn gebouwd. Wat
er bij de racekaart (2) wel en niet in zit: zie de ronde "Onderzocht — Director
Sportif en de penalty box" in `PLAN.md`.

## Meten met de Director Sportif (voorstel 5)

Script: `scripts/ds-capture-draft.mjs` (2026-12-01). Het leest een opname van
de DS en zet per wielafstand naast elkaar wat Zwift **toont** en wat je volgens
je eigen vermogen **kreeg**. Zo is de box te toetsen zonder de rekenregel van de
DS te geloven: die staat er alleen als derde kolom naast.

Hoe het rekent:

1. **Eigen CdA** uit de seconden waarin Zwift 0 W draft meldt, vlak (≤ 1 %),
   gelijkmatig (≤ 0,3 m/s²) en ≥ 25 km/u: vermogen min rolweerstand (Crr
   0,0042, gewicht + 8 kg fiets), helling en versnelling, gedeeld door
   ½ρv³. Mediaan.
2. **Gekregen draft** per seconde in een groep onder dezelfde voorwaarden: 1 −
   (vermogen voor de lucht) / (luchtweerstand zonder draft).
3. **Het wiel**: de dichtstbijzijnde renner recht voor je (< 0,5 m opzij, zelfde
   weg en richting), op jouw moment gelegd met zijn `worldTime` en snelheid.
   Terugzakken (> 0,3 km/u langzamer) en passeren (≥ 3 km/u sneller) apart.
4. **TT-fiets**: hoeveel seconden met een wiel 0,5–6 m voor je 0 W draft gaven.

Doen, op de Sauce-pc:

1. De DS installeren (zie `/hulp/wedstrijden#director-sportif`), en bij de
   instellingen van het venster Director Sportif opnemen aanzetten ("every
   event").
2. Rijden, met in elk geval een paar minuten alleen (voor de CdA) en veel
   minuten in een groep. Het liefst: een groepsrit op een racefiets, een
   ZRL-race, en een ploegentijdrit op de tijdritfiets.
3. Het bestand `ds-capture-<datum>.ndjson.gz` uit Downloads naar de dev-pc
   halen, en dan:

```
node scripts/ds-capture-draft.mjs <pad naar ds-capture-....ndjson.gz>
```

Wat de uitkomst zegt:

| Uitkomst | Betekenis |
| --- | --- |
| 0–2 m gemeten veel lager dan getoond, 4–6 m gelijk | De box klopt; overweeg voorstel 3 en 4. |
| Overal gemeten ≈ getoond | Geen box in deze rit (of deze soort event). |
| Gemiddeld in de groep rond 30 % | `DRAFT_CDA_FACTOR` 0,7 klopt voor deze renner. |
| Wiel voor je, bijna altijd 0 W | Geen draft op de TT-fiets; `TT_BIKE_DRAFT_CDA_FACTOR` (15 %) is te ruim. |

**Getest:** `tests/unit/ds-capture-draft.test.ts`, met een nagebouwde opname met
bekende CdA en een box van 35 % getoond, 8 % gekregen. **Niet** op een echte
opname: het formaat komt uit `docs/RECORDING.md` en `capture.mjs` van de DS
(`capture-1.2`), niet uit een bestand. De velden van je eigen Sauce-gegevens
(`me.state.speed` in km/u, `grade` als fractie, `draft` in W,
`me.athlete.weight`) zijn die van Sauce zoals de DS ze gebruikt.

## Race-analyse uit een opname (2026-12-01)

Vraag van de eigenaar: levert de opname van de DS extra informatie voor de
race-analyse van ZWB? Ja: de app weet nu wat een renner trapte (uitslag,
segmenten, intervals.icu), niet waar hij reed. De eigenaar koos eerst een
script voor de eerste echte opname, voordat er iets in de app komt.

`scripts/ds-capture-race.mjs <opname> [--kaart racekaart.json]` (rekenwerk sinds
2026-12-02 in `src/lib/ds/capture-race.mjs`, gedeeld met de app):

1. **Waar je reed**, per seconde: alleen, op kop, in de box, op de rand ervan,
   achter een wiel vrij van de box (≤ 6 m), of in de groep naast de lijn. Een
   groep splitst bij meer dan 1 s, zoals in de DS. Plus wat de box kostte in
   kJ, geschat met de regel van de DS en de eigen CdA uit de opname (anders
   0,30).
2. **Sprints en KOM's** van de racekaart: plek in de groep 30 s voor de banner,
   op de banner en op de streep, en het gemiddelde vermogen in het segment.
3. **Gelost:** uit een groep van minstens 3, met minstens 2 renners voor je,
   rijdt de helft van wie er nog is binnen 30 s meer dan 2 s weg. Het moment
   is de eerste seconde dat een van hen niet meer in je groep zit; daarbij het
   vermogen, de draft en de helling van de 30 s ervoor, en of je binnen 3
   minuten terugkwam.
4. **Powerups:** waar `activePowerUp` aangaat, met de plek ervoor en 15 s later.

Grenzen: alleen de renners die Sauce rond de opnemer ziet; alleen renners op
dezelfde weg (bij een wegovergang kan een groep een seconde uiteenvallen); de
km's van de kaart moeten passen bij `eventDistance` uit Sauce.

**Getest:** `tests/unit/ds-capture-race.test.ts` (een nagebouwde race van vier
minuten) en het script één keer vanaf de opdrachtregel op een nagemaakt
`.ndjson.gz`. Op 2026-12-02 voor het eerst op een echte opname (Bon Voyage,
2026-12-01): die liep ook door een warming-up als vrije rit, en sindsdien neemt
het script alleen het event met de meeste seconden.

**In de app (2026-12-02):** upload bij de eigen race onder "Waar je reed" op
`/zwbeter-worden/racen/[eventId]`, in de browser gelezen, alleen de eigen
uitkomsten bewaard (0383 `race_ds_rides`), naast de plek en punten uit de
uitslag per sprint. Details in PLAN.md. **Bewust niet:** kopbeurten in
een ploegentijdrit. Daarvoor moeten de anonieme renners aan ploeggenoten
gekoppeld worden (via gewicht en lengte), en dat maakt de anonimisering van
de DS ongedaan; alleen met toestemming van de ploeg en een regel in de
privacyverklaring.

**Bewust niet:**

- **De box in ZWB DS (de webpagina).** Te grove data: zie de toetsing.
- **De calls van de DS nabouwen** in onze mod of de TTT-bot. Dubbel werk naast
  een gratis mod die elke paar dagen bijgewerkt wordt.
- **DS-opnames voor de hele ploeg** (tijd in de box per renner, voor de
  captain). Het lid ziet sinds 2026-12-02 de eigen uitkomsten; de opname zelf,
  met de anonieme tegenstanders erin, verlaat de browser niet. Voor de ploeg
  pas op verzoek, en dan eerst de privacyverklaring.
