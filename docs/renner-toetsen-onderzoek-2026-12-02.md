# Een vermoeden over één renner toetsen — onderzoek

2026-12-02. Alleen onderzoek en voorstel: geen code, geen migratie, geen
gegevens opgehaald over renners. Uitgangspunt is de opdracht van de eigenaar:
een losse website, los van ZWB, waar je het Zwift-ID invult van een renner die
je niet vertrouwt, en die laat zien wat het vermoeden bevestigt en wat het
nuanceert. Niets gaat automatisch naar een organisator.

Dit stuk is geen juridisch advies. Waar het om recht gaat, staan er vragen
voor een jurist (§4.6).

## 1. Uitkomst in het kort

**Als open website: niet doen.** Drie redenen, elk op zich genoeg:

1. **Er is geen schone bron.** De Zwift-uitslagen komen alleen via een
   onofficiële route met een serviceaccount, buiten de voorwaarden van Zwift,
   en omzeilen de opt-in die ZwiftPower sinds 2018 heeft. De geschiedenis van
   een renner die dat account niet volgt, geeft Zwift niet (401/403/404), en
   volgen ziet de renner. ZwiftPower vraagt een login en ZWB heeft al besloten
   het niet te scrapen. Blijft over: ZwiftRacing.app, met opt-in, en daar hangt
   alles aan de toestemming van de maker (§2).
2. **De AVG wijst de andere kant op.** Openbare gegevens van mensen die de app
   niet kennen, op verzoek van een rivaal samengevoegd tot een profiel over
   een vermoeden: dat raakt meerdere criteria voor een verplichte DPIA, en de
   Autoriteit Persoonsgegevens vindt scrapen door particulieren bijna altijd
   onrechtmatig (§4). Het recht van bezwaar maakt de app bovendien blind voor
   precies wie hem het meest vreest (§7.3).
3. **De precisie is onbekend en waarschijnlijk laag.** Bij 6 van de 855
   tegenstanders in de ZWB-data ging het racevermogen-signaal twee races op rij
   af; niemand weet of één van hen vals speelde. Wie vanaf zijn eerste race
   met een te hoog ingestelde meter rijdt, geeft geen sprong en dus geen
   signaal. Een gebruiker die al iets vermoedt, leest een signaal als
   bevestiging (§5).

**Wel verantwoord, in deze volgorde:**

- **Fase 0**: de juridische toets, samen met die van Meetcheck fase 3 in ZWB
  (één ronde, overlappende vragen).
- **Fase 1** alleen als de maker van ZwiftRacing.app meewerkt: precisie meten
  op openbare uitslagen, met alleen aantallen. Zegt hij nee, dan stopt het
  hier; een scraper bouwen op zijn site zonder zijn ja is geen optie.
- **Fase 2** in een kleinere vorm: een besloten proef waarin elke deelnemer
  persoonlijk bekend is, alleen voor renners uit dezelfde startgroep in de
  laatste zes weken, en met een verantwoordelijke die niet de eigenaar als
  privépersoon is.
- **Fase 3 (openbaar)**: pas na een besluit op basis van fase 1 en 2, en dan
  eerder als dienst voor organisatoren of samen met ZwiftRacing.app dan als
  zoekvak voor iedereen.

**Verhouding tot ZWB**: Meetcheck fase 3 (tegenstanders binnen ZWB) blijft en
gaat voor. Het is al de kleine vorm: alleen races met ZWB, alleen voor wie
meereed en de captains, niets bewaard. Zie §9.

## 2. Bronnen en voorwaarden

### 2.1 Wat er per renner te krijgen is

| Bron | Wat | Hoe ver terug | Toegang | Grens |
|---|---|---|---|---|
| Zwift, uitslag per startgroep (`/race-results/entries`) | gemiddeld vermogen, gewicht, `powerType`, beste 15 s, 1, 5 en 20 min, ook hartslag (die neemt ZWB niet over) | ZRS-velden gezien in races uit 2023 (`zwift-club.ts`) | serviceaccount, alleen op de server | 2 verzoeken/s voor het hele account; een grote groep vraagt meerdere pagina's van 50 |
| Zwift, profiel (`/profiles/{id}`) | categorie, Racing Score, gewicht, FTP, lengte (lengte niet nagegaan) | alleen nu | serviceaccount | ZWB geeft gewicht en FTP bewust niet door |
| Zwift, activiteitenlijst (`/profiles/{id}/activities`) | welke races iemand reed | tot de eerste activiteit | alleen voor renners die het account **volgt**; anders 401/403/404 | volgen is zichtbaar voor de renner |
| ZwiftRacing.app, rennerpagina | beste W/kg per duur over 90 dagen, vELO | 90 dagen | zonder login, zonder sleutel (sinds 2026-11-11) | wordt uit de HTML gelezen; verandert de opbouw, dan breekt het |
| ZwiftRacing.app, eventpagina | per renner W/kg in de race, vóór de race ook gewicht, lengte, leeftijd, zFTP | per event | zonder login (gemeten 2026-11-12) | 0,3 tot 1,5 MB per pagina; limiet onbekend |
| ZwiftRacing.app, API | vELO, vermogensprofiel; uitslagen alleen voor organisatoren | onbekend | sleutel via een betaald "Hobby API"-lidmaatschap | 5 renners per minuut, 250 verzoeken per dag; ZWB heeft geen sleutel |
| ZwiftPower | per race vermogen, gewicht, lengte, hartslag, DQ-code en categorie | jaren | alleen met login | ZWB besloot eerder niet te scrapen (`docs/runbook.md`) |

ZwiftRacing.app toont vermogen alleen van renners die bij ZwiftPower hebben
ingestemd met het delen van hun gegevens; van de rest alleen naam, plaats en
tijd (privacyverklaring van ZwiftRacing.app, 25 oktober 2026). ZwiftPower is
zelf ook opt-in. De Zwift-uitslag via het serviceaccount kent die grens niet.

De lastigste vraag is dus niet het rekenen, maar **welke races een renner reed**.
Zonder volgen geeft Zwift die lijst niet. Of de rennerpagina van
ZwiftRacing.app een racegeschiedenis met W/kg per race bevat, is niet nagegaan
(§12). Zo niet, dan kan de app alleen races vergelijken die de gebruiker zelf
ook reed. Dat is op zich een bruikbare, kleinere vorm: in een competitie als
een league rijd je elke week tegen dezelfde renners.

### 2.2 Wat de voorwaarden zeggen

Alles gelezen op 2026-12-02.

**Zwift** (Terms of Service, "Last Updated June 02, 2026"):

- Art. 5(a)(x) tot en met (xiii) verbieden data mining en "robots or similar
  data gathering or extraction methods", bots en scripts, het omzeilen van
  `robots.txt`, en het bouwen of gebruiken van een toepassing die met het
  platform praat zonder voorafgaande schriftelijke toestemming. Art. 5(a)(xv)
  verbiedt platformdata of de API te gebruiken voor een doel dat niet is
  toegestaan.
- Art. 5(b)(viii) verbiedt het plaatsen van persoonlijke gegevens van een ander
  zonder diens toestemming. Een gekopieerde samenvatting die op een forum
  belandt, kan daar onder vallen; dat risico ligt bij wie hem plaatst.
- Art. 4(b): wie racet, weet dat naam, avatar en prestaties (vermogen,
  hartslag) zichtbaar zijn voor **andere gebruikers van Zwift**. Dat is iets
  anders dan zichtbaar voor een website van een derde.
- Art. 5(d): Zwift heeft eigen middelen tegen valsspelen en mag zonder
  waarschuwing ritdata negeren, iemand onzichtbaar maken (shadow ban) of
  uitsluiten.
- Een algemene openbare API is er niet. De enige erkende koppeling voor
  derden is de Training API voor partners (sinds 2024, workouts in Zwift
  zetten); die geeft geen uitslagen. Zie ook
  [losse-apps-onderzoek-2026-11-11.md](losse-apps-onderzoek-2026-11-11.md).

Een app die via een serviceaccount Zwift-uitslagen ophaalt, valt dus onder
5(a)(x)–(xiii). ZWB doet dat nu ook voor één club; een openbaar zoekinstrument
maakt het groter en zichtbaarder.

**Historische les (2018).** ZwiftPower, ZwiftGPS en CVR haalden rennerdata
via de API van Zwift. Vóór de AVG vroeg Zwift de makers daarmee te stoppen en
de verzamelde gegevens te wissen. ZwiftPower kwam terug **met opt-in**: wie
niet instemt, staat er niet in (Zwift Insider, 31 mei 2018). Een openbaar
instrument dat die opt-in omzeilt door direct bij Zwift op te halen, gaat
tegen precies die afspraak in.

**ZwiftPower** heeft geen eigen voorwaarden; de site verwijst naar die van
Zwift, en de inhoud is alleen te zien na inloggen. De FAQ (20 juli 2026) noemt
de codes waarmee een uitslag wordt gemarkeerd: `UPG` (moet een categorie
hoger), `WKG`, `20MIN` en `15S` (boven de grens van de categorie), `ZP` (zPower
niet toegestaan), `HR` (hartslag verplicht), `5W` (boven 6 W/kg op 5 minuten
zonder goedkeuring), `ZRVG` (gediskwalificeerd door ZADA, account geschorst)
en `DQ` (andere reden, zie de organisator). Een organisator kan ook eigen
tekst invullen.

**Melden bij Zwift.** Een verdachte prestatie meld je met het
ZwiftPower-formulier van Zwift Support ("Reporting Another Zwifter", 29 juli
2025). Volgens een bericht namens ZwiftPower (27 juli 2021) vraagt het
formulier **drie races** die het laten zien, om de renner "the benefit of the
doubt" te geven. Wie meldt, krijgt bewust geen antwoord (Zwift-medewerker op
het forum, 8 september 2026). Een openbare lijst van sancties is er niet;
schorsingen komen per geval in de pers. Dat drie-racesbeginsel sluit aan bij
de strenge regel voor tegenstanders in de Meetcheck.

**ZwiftRacing.app** heeft geen aparte gebruiksvoorwaarden. De
ontwikkelaarspagina (geen datum) zegt:

- een sleutel komt alleen via het betaalde "Hobby API"-lidmaatschap;
- bedoeld "for personal projects, club tools and spreadsheets";
- uitslagen, ladder, categorieën en routefactoren alleen voor organisatoren, in
  overleg met de maker;
- limieten: 5 losse renners per minuut, 2 bulkvragen (tot 1000 ID's) per 10
  minuten, 250 losse en 15 bulkvragen per dag; erboven een 429;
- oude sleutels (van vóór de accounts) werken vanaf 1 januari 2027 niet meer.

Over gebruik voor integriteit of valsspelen staat er niets. De HTML van de
rennerpagina lezen, zoals ZWB nu doet, valt buiten de API; de site zegt daar
niets over, en de gegevens zijn op hun beurt van Zwift en ZwiftPower afkomstig.

### 2.3 Risico voor het account waarmee je ophaalt

- **Zwift kan zonder opgaaf van reden** een account schorsen of beperken (art.
  2(c)) en eigen middelen tegen misbruik inzetten zonder uit te leggen hoe
  (art. 5(d)).
- **Gedocumenteerde blokkades voor API-gebruik heb ik niet gevonden.** Dat is
  geen bewijs dat ze er niet zijn. Wel bekend: in februari 2022 kreeg een
  renner een shadow ban van 30 dagen omdat hij openlijk liet zien hoe je je
  gewicht kon vervalsen; Zwift draaide dat na ongeveer 48 uur terug na protest
  (Cyclingnews, 28 februari 2022). Zwift reageert dus op wat openbaar wordt.
- **Zichtbaarheid maakt het verschil.** Een club die uitslagen ophaalt van haar
  eigen races, valt niet op. Een openbare site die tegenstanders doorlicht,
  wordt besproken op fora, en dan ligt het bij Zwift.
- **Bij een blokkade** valt de app helemaal stil. Gebruikt de app het
  serviceaccount van ZWB, dan valt ook ZWB stil (eventsync, Omnium, ZWB DS,
  racebriefjes). Een eigen account betekent een tweede Zwift-account, ook al
  in strijd met de geest van art. 5(a)(xiii).
- **Volgen om de racelijst te zien** is zichtbaar voor de renner (een volger
  erbij) en kan bij een privéprofiel een verzoek zijn. Dat sluit de route via
  de activiteitenlijst feitelijk uit.

### 2.4 De maker van ZwiftRacing.app

ZwiftRacing.app is van één persoon, Tim Hanson, en staat los van Zwift
(privacyverklaring, 25 oktober 2026). Contact: per e-mail of de
Discord-server van de site. Hij haalt zijn gegevens uit inloggen met Zwift en
uit ZwiftPower, voor renners die daar opt-in gaven, en toont nooit hartslag.
Wie bezwaar maakt, mailt zijn renner-ID en dan worden "all of your data"
verwijderd.

Of hij wil meewerken, is niet bekend: hij is niet benaderd, en over gebruik
voor integriteit zegt hij nergens iets. Er zijn wel aanknopingspunten:

- Uitslagen geeft hij al aan organisatoren, in overleg. Een instrument voor
  organisatoren past dus bij hoe hij nu werkt.
- Hij heeft een koppeling met Zwift (inloggen met Zwift, `profile:read`). Daarmee
  is het eigen Zwift-ID van wie zoekt meteen bewezen, wat een losse app niet
  kan (§6.1).
- Hij heeft de data al, met opt-in. De vraag aan hem kan dus ook zijn: wil hij
  de regels zelf draaien en alleen aantallen teruggeven (fase 1), of een
  zelfcontrole voor ingelogde renners aanbieden?

De limieten van de Hobby API (250 per dag) zijn te krap voor een openbaar
instrument, maar ruim genoeg voor een besloten proef.

## 3. Wat de app per renner zou tonen

Dezelfde regels als de Meetcheck (`src/lib/meetcheck/rules.ts`), alleen de twee
uit de Zwift-uitslag:

- **Racevermogen**: beste 20 minuten in W/kg minstens 8 % boven het eigen beste
  van dezelfde soort race in de 90 dagen ervoor (na minstens 2 zulke races), en
  in de race erna ook.
- **Gewicht**: minstens 3 % lager dan de mediaan van de hooguit 3 races ervoor
  in 6 weken, en in de race erna ook.

Voor een renner die niets kan toelichten geldt in ZWB de strengere regel:
racevermogen én gewicht, of één signaal in drie races op rij. Die ging in de
tweede run bij niemand af, omdat er pas sinds 2026-10-15 uitslagen met vermogen
zijn. Voor de app geldt hetzelfde: eerst meten (fase 1).

Daarbij, zoals de opdracht vraagt, context die ook ontlast:

- **Watt of kilo.** W/kg kan stijgen doordat de watts stijgen of doordat het
  gewicht daalt. De app splitst dat altijd uit. Dat is de meest
  onderscheidende context die er is: meer watt bij gelijk gewicht wijst op
  meter, trainer of progressie; gelijke watt bij minder kilo wijst op gewicht.
- **Meettype.** Wisselt `powerType` (vermogensmeter tegenover geschat vermogen),
  dan is een sprong eerst daardoor te verklaren.
- **Soort race.** Alleen vergelijken met dezelfde soort; dat zit al in de regel.
- **Vorm van de curve** (15 s, 1, 5, 20 min). Dit ontlast nauwelijks en
  bevestigt nauwelijks: een meter die 8 % te hoog meet, verschuift alle duren
  even ver, dus de vorm blijft gewoon. Wel zichtbaar: een sprong die alleen op
  20 minuten zit (eerder een ander soort inspanning) tegenover één over alle
  duren tegelijk.
- **Hoe vaak het voorkomt** bij renners met dezelfde categorie en een even
  lange geschiedenis. Dat vraagt een referentiegroep. Die komt uit fase 1 als
  tabel met alleen aantallen, en de app toont die tabel; hij rekent niet bij
  elke zoekvraag een nieuwe groep door.
- **Hoeveel races het draagt**, altijd bovenaan.

**Afwijking: lengte naast gewicht laat ik weg.** Een check of gewicht en lengte
samen aannemelijk zijn, is in feite een BMI van iemand die niet weet dat je
kijkt. Gewicht kan een gegeven over gezondheid zijn als het iets over de
gezondheid zegt, en dan gelden strengere regels (art. 9 AVG). ZWB toont gewicht
om dezelfde reden alleen aan het lid zelf ("raakt aan eetproblemen"). Het
levert ook weinig op: een te laag ingevuld gewicht blijft binnen het gewone
bereik. Gewicht alleen als verandering in procenten, zoals de opdracht vraagt.

**Geen hartslag**, ook niet van wie zichzelf opzoekt. Een sterke reden vond ik
niet: watt per hartslag ging in ZWB bij 3 van de 21 leden af zonder nieuw
apparaat en is van een goed trainingsblok niet te onderscheiden. Het is een
gezondheidsgegeven, en het verschuift de app van "de uitslag" naar "het
lichaam".

## 4. AVG

Geen juridisch advies: wat hieronder staat, is wat de bronnen zeggen en waar
de vragen zitten. Beslissen doet de eigenaar na een jurist (§4.6).

### 4.1 Wie is verwerkingsverantwoordelijke

Wie het doel en de middelen bepaalt. Drie mogelijkheden:

| | De eigenaar zelf | De club | Een aparte stichting |
|---|---|---|---|
| Wat het betekent | Hij beslist en draait de server: hij is verantwoordelijk. De uitzondering voor huishoudelijk gebruik geldt niet, want de app is voor anderen. | Het bestuur moet besluiten; de club draagt de plichten. | Een rechtspersoon met een eigen bestuur en een eigen doel ("eerlijke competitie in virtueel wielrennen"). |
| Aansprakelijkheid | Persoonlijk, met zijn eigen vermogen. | Bij de vereniging; bij een vereniging zonder volledige rechtsbevoegdheid ook bij de bestuurders. | Bij de stichting; een bestuurder alleen bij een ernstig verwijt. |
| Past bij "los van ZWB" | Ja, maar hij is herkenbaar als ZWB-maker. | Nee: dan is het een ZWB-product. | Ja. |
| Kosten en werk | Geen. | Een bestuursbesluit, een plek in de privacyverklaring van de club. | Notaris en inschrijving, een bestuur van minstens één persoon, een eigen administratie. |

**Advies**: voor fase 0 en 1 (alleen aantallen) kan de eigenaar het zelf, als
de jurist dat goed vindt. Voor fase 2 en verder niet als privépersoon. Of een
stichting, of samenwerken met een partij die de gegevens en de relatie met de
renners al heeft (ZwiftRacing.app, een organisator), die dan
verwerkingsverantwoordelijke of gezamenlijk verantwoordelijke is.

### 4.2 Grondslag en belangenafweging

Toestemming van de opgezochte renner kan niet: hij weet het niet. Een
overeenkomst met hem is er niet. Blijft gerechtvaardigd belang (art. 6 lid 1
sub f). De EDPB-richtlijnen 1/2024 (versie 2.0, 10 november 2026) noemen drie
voorwaarden die alle drie moeten gelden:

1. **Een gerechtvaardigd belang.** Eerlijke competitie is er een, en het Hof van
   Justitie oordeelde in KNLTB (C-621/22, 4 oktober 2024) dat ook een
   commercieel belang kan tellen, mits niet in strijd met het recht. Voor de
   zoeker: niet bedrogen worden in een race waarvoor hij soms betaalt.
2. **Noodzakelijk.** Het Hof legt de lat hoog: kan het met minder? Hier zit de
   zwakke plek. Er bestaat al een route: melden bij Zwift met drie races, en
   de organisator met meer gegevens (hartslag, weegvideo's, DQ-codes). De app
   voegt een voorselectie toe; of dat "noodzakelijk" is, is de vraag.
   Argument vóór: een melding zonder onderbouwing kost Zwift tijd en raakt de
   renner ook; de app kan juist meldingen tegenhouden die nergens op rusten.
3. **De belangen van de renner wegen niet zwaarder.** Wat hij redelijkerwijs
   verwacht: zijn uitslagen zijn zichtbaar voor andere Zwift-gebruikers (art.
   4(b) van de voorwaarden) en, na opt-in, op ZwiftPower en ZwiftRacing.app.
   Niet dat een derde ze op verzoek van een rivaal samenvoegt tot een overzicht
   over een vermoeden. De gevolgen kunnen groot zijn: reputatie in een kleine
   gemeenschap, en een beschuldiging op een forum.

Maatregelen die de afweging kunnen kantelen: alleen renners uit je eigen
startgroep, alleen opt-in-gegevens, geen bewaren, procenten in plaats van kilo's,
geen oordeel, de nuance altijd mee, een limiet, en een openbare uitleg met
bezwaar. De EDPB merkt bij fraudebestrijding op dat zulke verwerking "often
affects" mensen zonder kwade bedoeling, en dat overweging 47 niet elke
verwerking tegen fraude rechtmatig maakt.

**De Autoriteit Persoonsgegevens over scrapen** ("Richtlijnen scraping door
private organisaties en particulieren", mei 2024; in de pers: "scraping bijna
altijd illegaal"):

- voor een particulier of private organisatie is gerechtvaardigd belang in de
  praktijk de enige grondslag, en die is er "bijna nooit";
- dat gegevens openbaar zijn, betekent niet dat je ze mag verzamelen;
- hoe breder en minder gericht, hoe groter het risico;
- een DPIA wordt aangeraden, ook als hij niet verplicht is;
- hobbymatig gebruik en heel gericht scrapen kunnen wel.

De AP vond een puur commercieel belang niet genoeg; het Hof heeft dat in
KNLTB anders beslist. Een nieuwere tekst van de AP is niet gevonden. Of "gericht
op één renner, uit je eigen race" onder "heel gericht" valt, en of de
referentiegroep van fase 1 onder "breed" valt, is een vraag voor de jurist.

**Bijzondere en strafrechtelijke gegevens.**

- Gewicht en lengte samen zeggen iets over het lichaam; of dat een gegeven over
  gezondheid is (art. 9), hangt af van wat je ermee afleidt. Daarom geen
  lengte en gewicht alleen als verandering (§3).
- Een vermoeden van valsspelen in een spel is, voor zover gevonden, geen
  strafrechtelijk gegeven (art. 10): het overtreden van spelregels is geen
  strafbaar feit. Bij geldprijzen kan dat anders liggen. De Nederlandse
  uitvoeringswet rekent ook verboden voor "onrechtmatig of hinderlijk gedrag" tot
  die gegevens; een zwarte lijst valt daar dichtbij. Dat is een reden te meer
  om geen lijst te maken.

### 4.3 DPIA

Verplicht als de verwerking waarschijnlijk een hoog risico geeft (art. 35). De
lijst van de AP (Staatscourant 2019, 64418) noemt onder meer:

- **1, heimelijk onderzoek**: systematisch gegevens verzamelen zonder de
  betrokkene vooraf in te lichten, met als voorbeeld onderzoek naar fraude en
  onderzoek op internet;
- **2, zwarte lijsten**: gegevens over onrechtmatig of hinderlijk gedrag delen
  met derden;
- **3, fraudebestrijding**;
- **15, profilering**: systematisch en uitgebreid persoonlijke aspecten
  evalueren, waaronder prestaties.

De app raakt alle vier: de renner weet het niet, het gaat over een vermoeden,
het doel lijkt op fraudebestrijding, en hij evalueert prestaties. Een DPIA is
dus vrijwel zeker verplicht, al voor fase 1 als die honderden renners
doorrekent. Blijft na de maatregelen een hoog risico over, dan moet de AP vooraf
worden geraadpleegd (art. 36).

### 4.4 Privacyverklaring, bewaartermijnen en rechten

**Twee verklaringen**: één voor wie zoekt (account, log, limiet) en één voor wie
opgezocht kan worden, op de openbare uitlegpagina (art. 14): wie
verantwoordelijk is, het doel, de grondslag met de afweging, welke gegevens en
uit welke bron ("openbaar toegankelijke bronnen", art. 14 lid 2 sub f), hoe lang,
de rechten, en de klachtroute bij de AP.

| Wat | Hoe lang |
|---|---|
| Uitkomst | niet bewaard |
| Uitslag per race in de cache | 14 dagen, alleen de velden voor de regels |
| Log van zoekvragen | 90 dagen, gehasht ID |
| Account van wie zoekt | tot opzeggen, of 12 maanden zonder gebruik |
| Bezwaar | zolang de app bestaat (anders werkt het bezwaar niet) |
| Referentietabel uit fase 1 | onbeperkt: alleen aantallen, geen persoonsgegevens |

**Rechten van de opgezochte renner**: inzage (jezelf opzoeken, §7.2), bezwaar
(§7.3), verwijdering van wat er in cache en log staat, rectificatie (in de
praktijk: de bron is fout, dan verwijzen naar Zwift of ZwiftPower).

### 4.5 Aansprakelijkheid bij een openlijke beschuldiging

- **Wie beschuldigt, is eerst zelf aansprakelijk.** Smaad (art. 261 Sr) vraagt
  niet dat de beschuldiging onwaar is; het gaat om iemands eer aantasten met een
  bepaald feit dat bekend wordt. Laster (art. 262 Sr) is willens en wetens iets
  onwaars verspreiden. Beide zijn klachtdelicten, en ook een onrechtmatige daad
  (art. 6:162 BW): rectificatie, verwijderen, schadevergoeding. Er is een
  uitzondering als iemand te goeder trouw handelt in het algemeen belang.
- **De maker van de app kan meedelen** als de presentatie misleidt of een
  beschuldiging uitlokt: woorden als "verdacht", een score, of een
  samenvatting die alleen het bevestigende deel meeneemt.
- **Een voorbeeld uit het schaken**: chess.com publiceerde in 2022 een rapport
  over één speler; die begon een zaak om schadevergoeding van 100 miljoen
  dollar, die deels werd afgewezen en in 2023 werd geschikt. Een groot platform
  met juristen kreeg dus toch een zaak. Een particulier kan dat niet dragen.
- **Maatregelen**: geen oordeel, de nuance altijd mee, in de samenvatting de
  zin dat het geen bewijs is, de klachtroute als enige vervolgstap, en een
  stichting of partner als verantwoordelijke.

### 4.6 Vragen voor een jurist

1. Wie is verwerkingsverantwoordelijke als de eigenaar het bouwt en draait, en
   als een stichting of ZwiftRacing.app de app aanbiedt? Is er dan
   gezamenlijke verantwoordelijkheid (art. 26)?
2. Kan gerechtvaardigd belang de grondslag zijn, met de maatregelen uit §4.2?
   Wie is de belanghebbende: de zoeker, de verantwoordelijke, of beide?
3. Is de app "noodzakelijk" naast de melding bij Zwift met drie races?
4. Valt "één renner uit je eigen startgroep" onder het gerichte scrapen dat de AP
   toelaat? En de referentiegroep in fase 1?
5. Is fase 1 (veel renners doorrekenen, alleen aantallen bewaren) een
   verwerking voor statistische doeleinden met eigen waarborgen (art. 89)?
6. Is een DPIA verplicht voor fase 1, voor fase 2, voor openbaar? Moet de AP
   vooraf worden geraadpleegd?
7. Is een verandering van gewicht in procenten een gegeven over gezondheid? En
   gewicht met lengte?
8. Valt een vermoeden van valsspelen, of een lijst van bezwaren, onder
   strafrechtelijke gegevens of "onrechtmatig of hinderlijk gedrag" in de
   uitvoeringswet?
9. Is een openbare uitlegpagina genoeg voor art. 14, of moet er meer?
10. Moet de app bij inzage vertellen wie een renner opzocht (C-154/21)? Mag het
    log dan gehasht en kort?
11. Welke dwingende gronden kunnen een bezwaar opzij zetten, als die er al zijn?
    Mag de app bij bezwaar dezelfde tekst tonen als bij te weinig races?
12. Wat zijn de risico's onder de voorwaarden van Zwift (art. 5(a)(x)–(xiii))
    los van de AVG: contractbreuk, of alleen accountverlies?
13. Mag de app in zijn tekst "Zwift-ID" zeggen zonder het merk te schenden
    (beschrijvend gebruik)?
14. Kan de maker aansprakelijk zijn als iemand met een uitkomst een ander
    openlijk beschuldigt, en verkleint de opzet uit §4.5 dat?
15. De AVG geldt omdat de verantwoordelijke in de EU zit (art. 3), ook voor
    renners elders. Welk recht en welke rechter gelden als een renner uit een
    ander land een zaak begint over smaad?

## 5. Precisie

### 5.1 Wat er al bekend is

Uit de twee runs van Meetcheck fase 0 (alleen aantallen, PLAN.md):

- Racevermogen, zelfde soort race, alleen uitslagen met vermogen: **27 van de
  855 tegenstanders (3,2 %) met één sprong, 6 (0,7 %) met een sprong in twee
  races op rij, 0 in drie op rij.**
- Gewicht lager dan de vorige races: 8 tegenstanders.
- De strenge regel (beide, of drie op rij): 0, omdat de data nog te kort is.
- De eerste versie van een regel gaf 12 van de 27 leden een signaal, door één
  denkfout (binnen en buiten door elkaar). Een fout in een regel valt pas op
  bij meten.

Deze aantallen mag het onderzoek noemen: het zijn geen persoonsgegevens. De
gegevens zelf hergebruikt de app niet.

### 5.2 Waarom "hoe vaak gaat het af" niet hetzelfde is als "hoe vaak klopt het"

Er is geen lijst van wie echt vals speelde. Het aandeel signalen dat terecht
is, hangt af van hoeveel renners vals spelen, en dat weet niemand. Een
rekenvoorbeeld met het gemeten 0,7 % en de aanname dat de regel de helft van de
valsspelers vangt:

| Als zoveel renners vals spelen | dan is van de signalen terecht |
|---|---|
| 1 op 500 (0,2 %) | ongeveer 1 op 7 |
| 1 op 200 (0,5 %) | ongeveer 1 op 3 |
| 1 op 100 (1 %) | ongeveer 7 op 10 |

Verzonnen invoer, echte rekensom. De les: dezelfde regel is bijna altijd mis of
meestal raak, afhankelijk van een getal dat niemand kent. Daarom geen score.

Twee dingen maken het nog lastiger:

- **De regel ziet alleen verandering.** Wie vanaf zijn eerste race te hoog meet
  of een te laag gewicht invult, geeft geen sprong. De regel mist die groep
  helemaal.
- **Wie zoekt, is niet neutraal.** Mensen vermoeden vooral de renner die hen
  net versloeg. Een renner die snel beter wordt (nieuw, net een categorie
  omhoog, een goed blok) wordt vaker opgezocht én geeft vaker een sprong.

### 5.3 Hoe je de regels toetst

- **Hoe vaak het afgaat bij renners zonder verdenking.** Een steekproef uit
  openbare uitslagen: alle renners uit, zeg, 300 races van één maand, verdeeld
  over categorieën. Per renner de regels draaien en alleen tellen: per
  categorie en per lengte van de geschiedenis (3–5, 6–10, meer dan 10 races)
  hoe vaak elk signaal afgaat. Niets per renner bewaren. Dit wordt de
  referentietabel uit §3.
- **Tegen openbare diskwalificaties en upgrades.** Alleen als zwakke maat. Een
  DQ heeft veel redenen (geen hartslag, verkeerde categorie, gedrag), een
  upgrade is geen straf, en de reden staat er meestal niet bij. Bruikbaar is
  alleen de vraag: gaat het signaal bij renners met een DQ vaker af dan bij de
  rest? Zo niet, dan meet de regel iets anders dan het vermoeden. ZwiftPower
  vraagt een login, dus deze toets kan alleen met hun medewerking of met
  ZwiftRacing.app als bron.
- **Tegen bekende eerlijke verklaringen.** Tellen hoe vaak een signaal samenvalt
  met een wissel van `powerType`, met een nieuwe renner (minder dan 6 races) en
  met een categoriesprong. Als de meeste signalen daar zitten, moet de app dat
  bovenaan zetten.
- **Een grens vooraf afspreken.** Bijvoorbeeld: gaat een signaal bij meer dan 1
  op de 100 renners zonder verdenking af, dan komt het niet in de app. Net als
  de 10 %-grens bij de Meetcheck, maar strenger, omdat een tegenstander niets
  kan toelichten.

### 5.4 Onzekerheid zo tonen dat je hem niet wegleest

- **Natuurlijke aantallen, geen percentages of kansen.** "Bij 7 van de 1000
  renners met een vergelijkbare geschiedenis gaat dit ook af" leest beter dan
  "0,7 %", en zegt niet "x % kans op valsspelen".
- **In hetzelfde blok als wat opvalt**, niet eronder. Wat opvalt en hoe vaak het
  voorkomt staan in één regel, zodat je het een niet ziet zonder het ander.
- **Eerst het aantal races.** "Deze uitkomst rust op 4 races" staat boven alles.
  Onder de grens (minder dan 2 eerdere races van dezelfde soort) is er geen
  uitkomst, alleen dat er te weinig is.
- **De samenvatting voor een klacht neemt alle drie de onderdelen mee.** Wie
  kopieert, kopieert ook wat het kan verklaren en wat de app niet ziet. Een
  knop die alleen het eerste deel kopieert, komt er niet.
- **Geen rood, geen meter, geen ranglijst.** Neutrale kleuren, dezelfde opmaak
  voor een uitkomst die bevestigt en een die nuanceert.
- **Ook zeggen wat er níet opvalt.** "Gewicht: geen verandering van betekenis
  in 6 races" is net zo goed uitkomst.

## 6. Tegen misbruik

### 6.1 De voorgestelde grens

| Maatregel | Uitwerking | Waarom |
|---|---|---|
| Inloggen | Een eigen account met e-mail, plus het **eigen Zwift-ID bewezen**. In fase 2 koppelt de verantwoordelijke elk ID met de hand: hij kent elke deelnemer. Daarna het liefst via inloggen met Zwift, en dat kan alleen samen met wie die koppeling heeft (ZwiftRacing.app). Een terugval: de app geeft een code van 6 tekens die je even in je Zwift-profiel zet, en leest het profiel; dat leest wel via de onofficiële route (§2.2). | Inloggen alleen zegt niets over wie je in Zwift bent, en dan valt de controle hieronder weg. |
| Alleen wie je tegenkwam | Beide Zwift-ID's staan in de uitslag van **dezelfde startgroep** van een race in de **laatste 6 weken**. Hetzelfde event in een andere groep telt niet. | Een groep is wie je echt tegenkwam; een event kan vijf groepen hebben. Zes weken past bij de 42 dagen voor gewicht in de Meetcheck. |
| Limiet | 3 nieuwe renners per week, hooguit 10 per seizoen van drie maanden. Dezelfde renner nog eens opvragen telt niet mee. | Genoeg voor een vermoeden na een race; te weinig om een veld door te lichten. |
| Geen deelbare link | De uitkomst heeft geen eigen adres; hij staat alleen in het scherm na het zoeken. | Een link wordt een screenshot op Discord. |
| Niet vindbaar | Uitkomst- en zoekpagina's met `noindex` en achter de login; alleen de uitlegpagina (§7.1) is openbaar en wél vindbaar. | Zie §7.1: wie opgezocht kan worden, moet het kunnen weten. |
| Niet bewaren | De uitkomst wordt bij het opvragen berekend en niet opgeslagen. Uitslagen per race mogen hooguit 14 dagen in een cache, alleen de velden die de regels gebruiken. | Minimale gegevens; een cache is nodig voor de limieten van de bron (§8.3). |
| Gewicht in procenten | "3,8 % lager dan de drie races ervoor", nooit in kilo's. | Het vermoeden gaat over verandering, niet over het lichaam. |
| Een renner die veel wordt opgezocht | Vanaf 5 verschillende zoekers in 7 dagen: geen nieuwe uitkomsten voor die renner tot de week om is, en de verantwoordelijke krijgt een melding. | Voorkomt een hetze na één omstreden race. Keuze voor de eigenaar: het kan ook een sterk signaal zijn (§14). |

### 6.2 Bijhouden wie wie opzocht

Twee kanten:

- **Voor**: zonder log geen controle op de limiet, geen melding bij een hetze,
  en geen antwoord als de opgezochte renner vraagt wat er met zijn gegevens
  gebeurde.
- **Tegen**: met een log kan de opgezochte renner mogelijk vragen **wie** hem
  opzocht. Het Hof van Justitie besliste in 2023 dat iemand bij een inzageverzoek
  recht heeft op de identiteit van de concrete ontvangers van zijn gegevens
  (C-154/21, Österreichische Post). Wie zoekt, is hier zo'n ontvanger. Dan
  ligt de privacy van wie zoekt bij de renner die hij verdenkt.

**Voorstel**: een log met het account van de zoeker, een gehashte versie van het
gezochte ID en de datum, 90 dagen bewaard, alleen voor de limiet en de
hetze-grens. Aan de zoeker vooraf melden dat de opgezochte renner bij inzage
mogelijk te horen krijgt dat hij is opgezocht, en misschien door wie. Of dat
laatste zo is, is een vraag voor de jurist (§4.6). Wie dat niet wil, moet niet
zoeken; dat remt ook misbruik.

## 7. Rechten van de opgezochte renner

### 7.1 Hoe iemand weet dat dit bestaat

De gegevens komen niet van de renner zelf, dus de app moet hem informeren
(art. 14 AVG). Persoonlijk kan niet: de app heeft geen contactgegevens. De
uitzondering voor "onevenredige inspanning" (art. 14 lid 5 sub b) vraagt dan
andere maatregelen, waaronder de informatie openbaar maken. Dat betekent:

- een **openbare, vindbare uitlegpagina**: wat de app doet, welke bronnen, welke
  regels, wie verantwoordelijk is, hoe je jezelf opzoekt en hoe je bezwaar
  maakt;
- een vermelding op plekken waar racers lezen (een forum, de uitleg bij de
  league). Dat maakt de app ook bekender; dat spanningsveld is er.

Hier botst het met "niet vindbaar in zoekmachines": de uitkomsten niet, de
uitleg wel.

### 7.2 Jezelf opzoeken

Met hetzelfde bewijs van je Zwift-ID (§6.1) zie je precies wat een ander over
jou zou zien, plus hoe vaak je in de laatste 90 dagen werd opgezocht (een
aantal). Zonder limiet en zonder de eis dat je jezelf "tegenkwam".

Dit is meteen het nuttigste stuk van de app: een renner wiens meter na een
wissel te hoog meet, ziet het voordat een ander het ziet. Het is de bedoeling
van de Meetcheck ("eerst ziet de renner het zelf") voor iedereen.

### 7.3 Bezwaar

Bij gerechtvaardigd belang moet de app stoppen bij bezwaar, tenzij er
dwingende gerechtvaardigde gronden zijn die zwaarder wegen dan de belangen van
de renner (art. 21 lid 1 AVG). Die moet de verantwoordelijke per geval
aantonen.

**Wat dat betekent als iemand die vals speelt bezwaar maakt.** Eerlijke
competitie is een gerechtvaardigd belang, maar voor een particuliere website
zonder rol in de competitie is het moeilijk om "dwingend" te zijn. In de
praktijk honoreert de app dus bijna elk bezwaar. Gevolg:

- De app wordt blind voor precies de renners die er het meest reden toe
  hebben. Dat is een gat in het ontwerp dat geen regel dicht.
- Een bezwaar is geen bewijs en mag niet zo behandeld worden.
- Een renner met bezwaar geeft "Geen uitkomst", dezelfde tekst als bij te
  weinig races. De uitlegpagina zegt dat beide kunnen, zonder te zeggen welke.

Dit gat is het sterkste argument om de functie bij **organisatoren** te leggen.
Wie zich inschrijft voor een league aanvaardt de regels van die league, inclusief
controle op vermogen en gewicht. Die organisator heeft een rol, een
klachtenprocedure en vaak meer gegevens (hartslag, filmpjes, weegvideo's).

## 8. Techniek

### 8.1 Waar het draait en wat het kost

Niet op Netlify (de credits van ZWB zijn beperkt en de app hoort er niet bij),
en niet op het serviceaccount van ZWB: een blokkade neemt dan de eventsync, het
Omnium, ZWB DS en de racebriefjes van ZWB mee.

De bron moet op een server worden opgehaald (Zwift weigert verzoeken uit een
webpagina; §5 van `docs/losse-apps-onderzoek-2026-11-11.md`), met één
wachtrij. Dat past bij een kleine server die altijd aan staat, niet bij
functies die per verzoek opstarten.

| Onderdeel | Keuze | Kosten (orde van grootte, prijzen niet nagegaan) |
|---|---|---|
| Server met wachtrij | een kleine VPS in de EU (één proces: web plus wachtrij) | rond €5 per maand |
| Opslag | SQLite op die server: accounts, log, cache, bezwaren | €0 |
| Inloggen | e-mail met een eenmalige link, via een mailaanbieder met een gratis laag | €0 bij weinig gebruikers |
| Domein | neutrale naam | rond €10 per jaar |
| Juridische toets | jurist, een paar uur | het grootste bedrag; niet geschat |
| Stichting (als die er komt) | notaris en inschrijving | een paar honderd euro eenmalig; niet nagegaan |

### 8.2 De regels delen zonder kopie die uit de pas loopt

CoachbyStijn liep binnen dagen uit de pas: geen enkele van de ~198 latere
commits kwam erin. Dat moet hier niet gebeuren, maar de app mag ook niet aan ZWB
vastzitten.

`src/lib/meetcheck/rules.ts` importeert niets en is puur, dus het kan los.
Voorstel:

1. De regels naar een eigen pakket in deze repo (`packages/meetcheck-rules`),
   met de tests uit `tests/unit/meetcheck.test.ts` erbij. ZWB importeert het
   pakket in plaats van het bestand.
2. Het pakket krijgt een versienummer en wordt gepubliceerd als besloten pakket
   (GitHub Packages). De app zet de versie vast en werkt hem bij met een
   gewone update; een nieuwe drempel is dan een bewuste stap in beide.
3. De strengere regel voor tegenstanders komt als parameter in het pakket, niet
   als eigen versie in de app.
4. De naam van het pakket en de commentaren noemen ZWB niet.

Een submodule of een kopie met een script is goedkoper, maar loopt net zo goed
uit de pas. Eén repo met twee apps maakt de app een ZWB-product.

### 8.3 Binnen de limieten blijven

Per zoekvraag is de last vooral **welke races** en **de uitslag per race**:

- Zwift: 2 verzoeken per seconde voor het hele account op de uitslag, en een
  grote groep vraagt meerdere pagina's van 50. Tien races van één renner kosten
  zo tientallen verzoeken, dus tientallen seconden.
- ZwiftRacing.app: via de Hobby API 5 renners per minuut en 250 verzoeken per
  dag; een eventpagina in de HTML is 0,3 tot 1,5 MB, met een onbekende limiet.
  Voor meer dan een besloten proef moet dat met de maker worden afgesproken.

Opzet:

- **Eén wachtrij voor alle gebruikers**, met een vaste snelheid onder de limiet
  (1,5 per seconde voor Zwift) en wachten bij een 429. De gebruiker ziet
  "in de wachtrij, nog 2 voor je" en krijgt geen half antwoord.
- **Cache per race**: een uitslag verandert na afloop niet meer. Bewaard worden
  alleen de velden die de regels gebruiken, 14 dagen. Veel vragen gaan over
  dezelfde races (de league van die week), dus de cache vangt het meeste op.
- **De limiet per gebruiker** (§6.1) houdt de wachtrij ook klein.
- **Geen tweede of derde account om sneller te gaan.** Een accountpool maakt
  het gedrag op een bot gelijken en verschuift het risico naar meer accounts.

## 9. Verhouding tot ZWB

In het plannenboek staat bij de Meetcheck fase 3: tegenstanders in de
race-analyse van ZWB, alleen voor wie in de race reed en de captains, niet
bewaard, met het besluit "De beslissing blijft bij WTRL en ZwiftPower. ZWB
dient zelf niets in."

**Advies: fase 3 blijft, gaat voor, en de app vervangt hem niet.**

- Fase 3 is al de kleinere vorm die dit onderzoek aanbeveelt: alleen races met
  ZWB, alleen renners die je tegenkwam, een bekende groep gebruikers, een
  verantwoordelijke die er al is en een privacyverklaring die er al is.
- De juridische vragen overlappen bijna helemaal. Eén toets voor beide
  bespaart geld en voorkomt twee antwoorden op dezelfde vraag.
- Twee instrumenten van dezelfde maker voor hetzelfde doel, met andere gegevens
  en andere regels, verwarren wie ze gebruikt en verdubbelen de plichten.
- Als fase 3 een seizoen draait, weet je hoe vaak leden het gebruiken, hoe vaak
  een klacht volgde en wat WTRL en ZwiftPower ermee deden. Dat is de beste
  onderbouwing voor het besluit over een app buiten ZWB.

Wordt de app ooit openbaar, dan kan fase 3 ernaar verwijzen in plaats van zelf
te rekenen. Andersom niet: de app gebruikt geen gegevens van ZWB.

## 10. Schets van de uitkomstpagina

Geen code; zo zou het scherm na een zoekvraag eruitzien. Bovenaan steeds:

> **Renner 1234567** · in je startgroep op 24 november
> Deze uitkomst rust op **9 races van dezelfde soort** in 90 dagen, waarvan 7
> met vermogen.

Daaronder drie blokken met gelijke opmaak, en onderaan "Waar je terechtkunt"
(de klachtroute van de organisator, een link, geen formulier) en de knop
"Samenvatting kopiëren", die altijd alle drie de blokken meeneemt.

### Voorbeeld 1, verzonnen: een uitkomst die bevestigt

**Wat opvalt**
- 20 minuten in W/kg: de laatste drie puntenraces 11 % boven het eigen beste van
  de 90 dagen ervoor. *Bij 4 van de 1000 renners in categorie B met een
  vergelijkbare geschiedenis gaat dit ook af.*
- Daarvan komt het grootste deel uit gewicht: het gewicht staat sinds drie
  races 7 % lager, de watts 4 % hoger.
- Racevermogen en gewicht tegelijk: *bij 1 van de 1000 vergelijkbare renners.*
- Geen wissel van meettype; dezelfde soort race; de vorm van de curve is gewoon.

**Wat het zou kunnen verklaren**
- Een eerder gewicht dat te hoog stond en nu is bijgewerkt. Dan klopt het nieuwe
  gewicht en was het oude fout; de app kan dat niet onderscheiden.
- Echt afvallen. 7 % in drie weken is veel, maar na ziekte of een strak dieet
  niet onmogelijk.
- 4 % meer watt past bij een goed trainingsblok.

**Wat de app niet kan zien**
- Het werkelijke gewicht, en of er gewogen is.
- Hartslag, de trainer en of de meter gekalibreerd is.
- Of de renner met twee meters opneemt.

*Samengevat:* dit sluit aan bij een vermoeden over het gewicht. Het laat niet
zien dat het gewicht onjuist is.

### Voorbeeld 2, verzonnen: een uitkomst die nuanceert

**Wat opvalt**
- 20 minuten in W/kg: de laatste twee races 9 % boven het eigen beste van de 90
  dagen ervoor. *Bij 45 van de 1000 renners met zo'n korte geschiedenis gaat
  dit ook af.*
- Dat komt helemaal uit watts; het gewicht is gelijk.

**Wat het zou kunnen verklaren**
- Een nieuwe renner: dit is de vijfde race van dezelfde soort, en de eerste
  twee waren met geschat vermogen (meettype gewisseld). Geschat vermogen en een
  echte meter meten niet hetzelfde.
- Alle duren (15 s tot 20 min) zijn ongeveer even veel gestegen. Dat past bij
  een ander meetapparaat, en ook bij een meter die te hoog meet: de vorm zegt
  hier niets.
- Echte progressie komt in de eerste maanden van racen veel voor.

**Wat de app niet kan zien**
- Welke trainer of meter nu gebruikt wordt, en of hij gekalibreerd is.
- Hartslag.
- Races van vóór de 90 dagen.

*Samengevat:* weinig om op te bouwen. De sprong valt samen met een ander
meettype, bij een renner met weinig races.

## 11. Afwijkingen van de uitgangspunten

- **Lengte naast gewicht**: weggelaten (§3).
- **"Hoe vaak het voorkomt"** komt uit een vaste tabel uit fase 1, niet uit een
  vergelijking per zoekvraag (§3, §5.3).
- **Niet vindbaar**: geldt voor uitkomsten, niet voor de uitlegpagina (§7.1).
- **Openbaar (fase 3 van de app)**: niet aanbevolen als zoekvak voor iedereen;
  eerder voor organisatoren of samen met ZwiftRacing.app (§1).
- **Inloggen** alleen is niet genoeg; het eigen Zwift-ID moet bewezen zijn (§6.1).

## 12. Niet geverifieerd

- Of de rennerpagina van ZwiftRacing.app een racegeschiedenis met W/kg per race
  bevat. Niet bekeken om geen gegevens van een echte renner op te halen; bekijk
  het met je eigen rennerpagina.
- Of de code in het Zwift-profiel werkt: welk veld je kunt aanpassen, hoe snel
  het profiel via het account bijwerkt, en of Zwift het toestaat.
- Of het profiel via Zwift de lengte geeft.
- De limiet van ZwiftRacing.app voor de HTML-pagina's (die van de API staat op de ontwikkelaarspagina).
- Wat het meldformulier van Zwift precies vraagt; de velden waren niet te lezen.
- De tekst van de uitspraken KNLTB en Österreichische Post zelf.
- Prijzen van server, mail en stichting.
- Alles in §4: dat is aan een jurist.

## 13. Bronnen

Alles gelezen op 2026-12-02, door een subagent die het web doorzocht; tussen
haakjes de datum op het document zelf. Niet ingelogd, geen formulieren
verstuurd.

**Zwift en ZwiftPower**
- [Zwift Terms of Service](https://support.zwift.com/en_us/terms-of-service-HJt7VBYyH.md) (2 juni 2026): art. 2(c), 4(b), 5(a)(v), (viii), (x)–(xiii), (xv), 5(b)(viii), 5(d).
- [Zwift Privacy Policy](https://support.zwift.com/en_us/privacy-policy-HJbPL8Rl8.md) (29 oktober 2026).
- [ZwiftPower FAQ](https://support.zwift.com/en_us/zwiftpower-faq-BJhCucmDv.md) (20 juli 2026): opt-in en de codes.
- [Reporting Another Zwifter](https://support.zwift.com/en_us/reporting-another-zwifter-Bk7_B0FNB.md) (29 juli 2025) en het [ZwiftPower-meldformulier](https://support.zwift.com/contact/zwiftpower-reporting-BkosGwEDO) (velden niet gezien).
- [Reporting Suspicious Riders, July 2021](https://forums.zwift.com/t/reporting-suspicious-riders-july-2021/553851) (27 juli 2021): drie races.
- [How to report a cheater](https://forums.zwift.com/t/how-to-report-a-cheater-490w-6-5-w-kg-on-zwiftpower-profile/670881) (8 september 2026): geen terugkoppeling.
- [All About ZwiftPower's Temporary GDPR Shutdown](https://zwiftinsider.com/zwiftpower-and-gdpr) (31 mei 2018) en [data sharing opt-in](https://zwiftinsider.com/data-sharing-opt-in/).
- [Training Connections](https://dcrainmaker.com/2024/04/structured-training-interesting.html) (april 2024).
- [Zwift bans two riders](https://zwiftinsider.com/zwift-bans-two-riders), [Cycling Weekly](https://www.cyclingweekly.com/news/zwift-bans-two-riders-from-racing-for-modifying-data-476368): sancties per geval.
- [Zwift makes abrupt U-turn](https://www.cyclingnews.com/news/zwift-makes-abrupt-u-turn-after-banning-weight-doping-hack-whistleblower) (28 februari 2022).
- [Zwift transparency and dual recording](https://www.cyclingnews.com/features/zwift-transparency-and-the-role-of-dual-recording-during-racing).

**ZwiftRacing.app**
- [Privacy](https://www.zwiftracing.app/privacy) (25 oktober 2026), [Contact](https://www.zwiftracing.app/contact), [Developer](https://www.zwiftracing.app/developer) (geen datum).

**AVG**
- [Besluit lijst DPIA verplicht](https://zoek.officielebekendmakingen.nl/stcrt-2019-64418.html), Stcrt. 2019, 64418 (19 november 2019).
- AP, "Richtlijnen scraping door private organisaties en particulieren" (mei 2024). De site van de AP gaf een 403; gelezen in [een kopie](https://privacy-web.nl/wp-content/uploads/po_assets/956300.pdf), met [persbericht-verslag](https://www.dutchitchannel.nl/news/433543/ap-scraping-is-bijna-altijd-illegaal) (1 mei 2024). Exacte datum en officiële link niet nagegaan.
- [EDPB Guidelines 1/2024 on legitimate interest, v2.0](https://www.edpb.europa.eu/system/files/2026-11/edpb_guidelines_202401_legitimateinterest_v2_en.pdf) (10 november 2026): drie voorwaarden, fraude (§4.3), bezwaar.
- HvJ EU C-621/22 KNLTB, 4 oktober 2024. Alleen via samenvattingen gelezen; het ECLI-nummer verschilt per bron (`:857` of `:858`), na te gaan op CURIA.
- HvJ EU C-154/21 Österreichische Post, 12 januari 2023: recht op de identiteit van ontvangers (uit eigen kennis, niet opnieuw gelezen).
- [Art. 14 AVG](https://gdpr-info.eu/art-14-gdpr/).
- [Juridisch Loket over smaad en laster](https://www.juridischloket.nl/politie-en-justitie/aangifte/klachtdelict/); [Hof Arnhem-Leeuwarden 2017:10229](https://uitspraken.rechtspraak.nl/details?id=ECLI%3ANL%3AGHARL%3A2017%3A10229): smaad vraagt geen onwaarheid.

**Voorbeelden**
- [Strava: Activity Flag](https://support.strava.com/en-us/articles/15402000-the-activity-flag-remove-an-activity-s-segment-results-from-the-leaderboard): wie misbruik maakt, verliest de knop.
- [Chess.com Fair Play Policy](https://www.chess.com/legal/fair-play) (25 maart 2026) en [de schikking met Niemann](https://en.chessbase.com/newsroom/post/chess-com-and-hans-niemann-reach-agreement) (augustus 2023).
- Geen site gevonden die een lijst van valsspelers bijhield en na klachten offline ging.


Uit de repo: `src/lib/meetcheck/rules.ts`, `src/lib/events/zwift-club.ts`
(`resultPowerFields`, `fetchRiderRacePage`, `RESULTS_SPACING_MS`),
`src/lib/briljant/zrs-history.ts` (`refused`), `src/lib/zwiftracing/client.ts`,
`src/lib/zwiftracing/rider-page.ts`,
[losse-apps-onderzoek-2026-11-11.md](losse-apps-onderzoek-2026-11-11.md),
[zwiftracing-events-onderzoek-2026-11-12.md](zwiftracing-events-onderzoek-2026-11-12.md),
[runbook.md](runbook.md), PLAN.md (rondes "Voorstel — Meetcheck" en "Gebouwd —
Meetcheck fase 1"), het plannenboek (blok "Meetcheck").

## 14. Wat de eigenaar beslist

1. **Wel of niet verder.** Advies: fase 0 en, als de maker van ZwiftRacing.app
   meewerkt, fase 1. Niet als open website.
2. **Wie verantwoordelijk is.** Advies: de eigenaar zelf alleen voor fase 0 en
   1; daarna een stichting of een partner.
3. **Een jurist.** Advies: ja, vóór fase 1, met de vragen uit §4.6, in één ronde
   met Meetcheck fase 3.
4. **De grens tegen misbruik** (§6.1): bewezen eigen Zwift-ID, dezelfde
   startgroep in 6 weken, 3 renners per week, geen link, niets bewaren, een log
   van 90 dagen. Open keuze: stopt de app bij een renner die door 5 mensen in
   een week wordt opgezocht, of is dat juist een reden om hem te tonen?
5. **ZwiftRacing.app benaderen.** De vraag: mag de app hun gegevens gebruiken,
   of willen zij zelf de regels draaien (aantallen voor fase 1, een
   zelfcontrole voor ingelogde renners)?
6. **Verhouding tot ZWB.** Advies: Meetcheck fase 3 blijft en gaat voor (§9).
