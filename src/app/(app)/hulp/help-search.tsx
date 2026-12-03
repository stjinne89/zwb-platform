"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { helpCategory, helpHrefModule } from "@/lib/help-categories";
import { useClubTexts } from "@/components/club-texts-provider";
import { fillClubText } from "@/lib/club-texts";

type HelpResult = {
  title: string;
  text: string;
  href: string;
  terms: string;
};

const HELP_INDEX: HelpResult[] = [
  {
    title: "{m:live_race}",
    text: "Live raceoverzicht tijdens een Zwift-race: groepen, achterstanden en de {leden}, voor je telefoon of tablet.",
    href: "/hulp/wedstrijden#zwb-ds",
    terms:
      "zwb ds directeur sportif ds live race overzicht raceoverzicht tweede scherm telefoon tablet ipad sauce groepen groep achterstand gat kop koersbalk sprint kom w/kg wkg watt zwift stand bijwerken",
  },
  {
    title: "Sauce-mod: live ZRL-stand",
    text: "De live ZRL-stand in Sauce for Zwift op je pc, met de download van de nieuwste versie.",
    href: "/hulp/wedstrijden#sauce-mod",
    terms:
      "sauce for zwift mod saucemods venster overlay zrl live stand punten teams scratch boog bogen downloaden installeren bijwerken update nieuwe versie windows pc",
  },
  {
    title: "Director Sportif: wiel en draft",
    text: "Gratis Sauce-mod die toont hoe ver je achter het wiel zit en hoeveel draft je echt krijgt.",
    href: "/hulp/wedstrijden#director-sportif",
    terms:
      "director sportif ds sauce mod draft slipstream wiel wielafstand penalty box box groep peloton plek positie netto draft caffecter racekaart opname capture upload ndjson waar je reed gelost lossen powerups",
  },
  {
    title: "{m:livestream}",
    text: "Je race live uitzenden op je eigen YouTube-kanaal, met OBS of een screencast-app.",
    href: "/hulp/wedstrijden#livestreamen",
    terms:
      "livestream live stream streamen uitzenden youtube kanaal obs studio streamsleutel sleutel rtmp rtmps larix screencast ipad iphone mac windows apple tv microfoon headset discord stream klaarzetten terugkijken opname melding nu live overlay browserbron browser-bron teamstand hulp-app stream-hulp obs starten stoppen telefoon koppelcode websocket terminal",
  },
  { title: "{m:managerspel}", text: "Zwift-racegame: ladder, ZRL, FRR-tour, routes, slipstream, W′, powerups, ploegorders, deelname en sportgegevens.", href: "/hulp/wedstrijden#zwbgame", terms: "game spel wielrennen koers race zwift ladder club ladder uitdagen zrl wtrl puntenrace race of truth scratch ploegentijdrit ttt fal fts leaguepunten frr flamme rouge tour etappe tijdrit klassement egap trui groen bolletjes blauw bezemwagen punten ploeg peloton blob slipstream draft wiel w' w-prime frisheid tactiek powerup veer aerohelm draft boost supertuck sprint kom lead-out breng me terug dagvorm route ronden liggend landschap volledig scherm groep bekijken camera hoogteprofiel om beurten aanvallen tegenaanval standen sparen meerijden naar voren aanvallen ftp gewicht wkg kwaliteiten strava intervals spelprofiel toestemming pauzeren hervatten" },
  {
    title: "FRR-tours",
    text: "Etappes en tijdsloten van Flamme Rouge Racing, klassement en renners om in de gaten te houden.",
    href: "/hulp/wedstrijden#teams",
    terms:
      "frr flamme rouge racing tour ignite erupt oblivion etappe tijdslot slot inschrijven aanmelden meedoen ja zwift klassement gc egap klasse rivalen tegenstanders renners volgen favoriet ster zwiftpower",
  },
  {
    title: "Racefit",
    text: "Hoe het getal in de ZRL-teamindeling is opgebouwd uit je vermogen, de route en je gewicht.",
    href: "/hulp/wedstrijden#racefit",
    terms:
      "racefit race fit teamindeling indeling zrl parcours route weging sprint klim klimmen rondes tijdrit ttt race of truth gewicht w/kg wkg vermogen 15 seconden 1 minuut 5 minuten 20 minuten geleend schuin indoor",
  },
  {
    title: "Sunday Race Club",
    text: "De SRC van MyWhoosh: inschrijven, je team per maand en per zondag wie kan.",
    href: "/hulp/wedstrijden#teams",
    terms:
      "src sunday race club mywhoosh whoosh zondag finale kwalificatie inschrijven deadline categorie cat weigh-in teamnaam team maand beschikbaar",
  },
  {
    title: "FTP-test",
    text: "Je trainer plant de test; jij vult de uitslag in en je FTP volgt.",
    href: "/hulp/schema#ftp-test",
    terms:
      "ftp test ramptest ramp 20 minuten twintig minuten drempel vermogen watt meten uitslag testen targetwatts invullen losse test beste minuut intervals eftp corrigeren aanpassen wijzigen verwijderen verkeerd ingevuld fout",
  },
  {
    title: "Strava koppelen",
    text: "OAuth-koppeling voor clubritten, badges, cols, fietsen en trainingscontext.",
    href: "/profiel?weergave=bewerken#strava",
    terms: "strava koppelen sync oauth activiteiten ritten limiet activiteitenrecht opnieuw",
  },
  {
    title: "Strava opnieuw koppelen",
    text: "Los ontbrekend activiteitenrecht op voor ritten, badges en stats.",
    href: "/hulp/koppelen#strava-rechten",
    terms: "strava opnieuw koppelen activiteitenrecht activity read vinkje toestemming ritten badges stats",
  },
  {
    title: "Ritten via intervals.icu",
    text: "Zonder Strava: je Garmin, Wahoo of Zwift via intervals.icu koppelen.",
    href: "/hulp/koppelen#ritten-via-intervals",
    terms:
      "intervals intervals.icu zonder strava geen plek limiet garmin wahoo zwift mywhoosh rouvy hammerhead polar suunto coros ritten ophalen overstappen herinnering slapend account",
  },
  {
    title: "Strava-ritten importeren (CSV, GPX of FIT)",
    text: "Importeer je hele historie (activities.csv) of ritten met spoor (GPX of FIT, meerdere tegelijk) op het dashboard.",
    href: "/hulp/koppelen#strava-import",
    terms:
      "strava export csv activities importeren upload bestand geen koppeling limiet gpx een rit losse rit meerdere bulk archief spoor cols segmenten zwblokken taal geen fietsritten gevonden",
  },
  {
    title: "Doorklikken naar je andere profielen",
    text: "Zwift-ID, Strava en intervals.icu invullen voor knoppen naar ZwiftPower, ZwiftRacing.app, Strava en intervals.",
    href: "/hulp/koppelen#externe-profielen",
    terms:
      "zwiftpower zwiftracing zwift racing app strava intervals icu zwift-id athlete id profiel link knop grijs externe profielen",
  },
  {
    title: "{kort} in je eigen agenda",
    text: "Je aanmeldingen en trainingen in Google Agenda, Outlook of Apple Agenda.",
    href: "/hulp/koppelen#agenda",
    terms:
      "agenda kalender abonnement abonneren ics ical webcal google agenda calendar outlook apple icloud iphone mac thunderbird synchroniseren sync link trainingen aanmeldingen",
  },
  {
    title: "{m:rennersniveau} goed instellen",
    text: "Wat je koppelt en invult zodat alle onderdelen van je steen meetellen.",
    href: "/hulp/training#zwbriljant",
    terms:
      "zwbriljant briljant steen edelsteen onderdelen ontbreken leeg durability durability-test test wedstrijd race aanvinken vermoeid verval kj 1000 2000 gewicht geslacht zwift-id zrs racen strava consistentie schema intervals instellen galerij vergelijken",
  },
  {
    title: "{kort} Rankings",
    text: "Welke ranglijsten er zijn en wat ervoor telt.",
    href: "/hulp/club#rankings",
    terms: "rankings ranglijst zitvleeskampioen kilometervreter klimmer meest actief lange adem buitenbeentje binnenvetter metronoom clubmens groeibriljant top 3 achievements kudo",
  },
  {
    title: "Badges en achievements",
    text: "Weekbadges, milestone badges en badges herberekenen.",
    href: "/hulp/club#badges",
    terms: "badges achievements weekbadges milestone herberekenen strava csv",
  },
  {
    title: "Mijn fietsen en onderhoud",
    text: "Fietsen tonen, handmatig toevoegen en slijtage bijhouden.",
    href: "/hulp/club#mijn-garage",
    terms: "fiets fietsen onderhoud ketting cassette banden remblokken slijtage strava",
  },
  {
    title: "Logboek: hoe je je voelt",
    text: "Voor vrouwelijke leden: houd per dag bij hoeveel last je hebt en waarvan. Alleen jij ziet wat erin staat.",
    href: "/hulp/kennis#logboek",
    terms: "logboek klachten menstruatie cyclus herstel belastbaarheid symptomen privacy",
  },
  {
    title: "Cols, segmenten en records",
    text: "Automatische herkenning, PR's en segmentranglijsten.",
    href: "/hulp/club#cols",
    terms: "cols segmenten records pr ranglijst kom qom zwb kom alpe ventoux stelvio",
  },
  {
    title: "{m:bibliotheek}",
    text: "Wie weet wat en wie heeft wat: kennis en uitleenspullen van leden, tips en een vraag stellen in de app.",
    href: "/hulp/club#zwbieb",
    terms: "wie weet wat kennis kenner ervaring onderwerp vraag vragen gesprek bericht berichten tip tips van leden advies hulp gravel bikefit sleutelen banden tubeless zwift racen zwbieb bieb wie heeft wat lenen uitlenen spullen fietskoffer momentsleutel fietsendrager seasucker dakdrager camper werkstandaard leeszaal kennisbank artikel artikelen lezen boeken plank",
  },
  {
    title: "Q&A",
    text: "Je vraag over de app stellen; het bestuur werkt hem uit en antwoordt.",
    href: "/hulp/problemen#qa",
    terms: "q&a qa vraag vragen stellen app werkt niet snap niet hoe kan ik bug fout probleem wens idee feedback bestuur antwoord beantwoord alleen voor het bestuur melding faq veelgestelde vragen ik ook dubbel",
  },
  {
    title: "Live volgen met Garmin of Wahoo",
    text: "Garmin: je LiveTrack-mail naar je clubadres. Wahoo: je vaste link koppelen.",
    href: "/hulp/live-volgen#livetrack",
    terms: "garmin wahoo edge elemnt livetrack live track live volgen kaart samen fietsen mail adres ontvangers contact deelinstellingen veiligheid tracking sessiedetails",
  },
  {
    title: "Berichten op je fietscomputer",
    text: "Garmin via {kort}-meldingen, Wahoo via Telegram.",
    href: "/hulp/live-volgen#ritberichten",
    terms: "bericht berichten melding meldingen fietscomputer garmin wahoo elemnt edge telegram bot koppelen organisator livechat hergroeperen",
  },
  {
    title: "{kort} als app installeren",
    text: "Zet de webapp op je beginscherm op iOS of Android.",
    href: "/hulp/beginnen#webapp-installeren",
    terms: "app installeren webapp telefoon beginscherm startscherm ios iphone ipad android chrome safari",
  },
  {
    title: "Naleving van een training",
    text: "Gepland tegenover gereden: duur, TSS, IF, zones en RPE.",
    href: "/hulp/schema#naleving",
    terms: "naleving volgens plan te licht te zwaar percentage tss if intensiteit duur rpe verwacht gepland gereden",
  },
  {
    title: "Rit bij een andere training",
    text: "Training op een andere dag gereden? Klik de rit aan en kies bij Hoort bij de training.",
    href: "/hulp/schema#rit-koppelen",
    terms:
      "rit koppelen hoort bij andere dag verkeerde training eerder gereden vooruit vroeg klaar morgen gisteren verschoven ingehaald gemist losse rit geen training loskoppelen",
  },
  {
    title: "Meerdere ritten als één training",
    text: "Training in stukken gereden? Klik de losse rit aan en kies Samenvoegen met.",
    href: "/hulp/schema#ritten-samenvoegen",
    terms:
      "ritten samenvoegen meerdere ritten één training stukken zwift group ride video rit losmaken paraplu bij elkaar duurtraining",
  },
  {
    title: "RPE bij een losse rit",
    text: "Zonder training gereden? Klik de rit in de kalender aan en vul je RPE in.",
    href: "/hulp/schema#rpe-losse-rit",
    terms: "rpe losse rit spontaan ongepland niet gepland extra rit zonder training inspanning zwaar herstel gevoel",
  },
  {
    title: "Rit invoeren zonder bestand",
    text: "Opname mislukt of bestand kwijt? Klik de training aan en kies Rit invoeren.",
    href: "/hulp/schema#rit-invoeren",
    terms:
      "handmatig invoeren rit toevoegen opname mislukt bestand kwijt vergeten op te nemen geen bestand training afvinken niet gereden tss vermogen hartslag verwijderen",
  },
  {
    title: "Dubbele rit verwijderen",
    text: "Dezelfde rit twee keer opgenomen? Klik de opname aan en kies Dubbele rit verwijderen.",
    href: "/hulp/schema#dubbele-rit",
    terms:
      "dubbele rit dubbel twee keer opgenomen opname horloge zwift garmin wahoo strava verwijderen weghalen dubbele workout",
  },
  {
    title: "Tijd per zone",
    text: "Gemeten minuten per zone bij een gereden training.",
    href: "/hulp/schema#tijd-per-zone",
    terms: "tijd per zone zones gereden gemeten minuten zonedata geen zonedata intervals garmin wahoo strava vermogen verdeling",
  },
  {
    title: "Meetcheck",
    text: "Wat het betekent als een meting opvalt, en wat je kunt doen.",
    href: "/hulp/training#meetcheck",
    terms: "meetcheck meting valt op signaal vermogensmeter trainer kalibreren kalibratie spindown nulpunt cranklengte dubbele registratie twee meters hartslag gewicht zwift-gewicht racevermogen afwijking opgelost toelichting captain",
  },
  {
    title: "Tegenstander nakijken",
    text: "Een renner uit je ZRL-startgroep nakijken en een klacht indienen bij Zwift of WTRL.",
    href: "/hulp/training#meetcheck-tegenstander",
    terms: "meetcheck tegenstander tegenstanders valsspelen gewicht klacht melden zwiftpower wtrl indienen startgroep zrl",
  },
  {
    title: "Watt, W/kg of % FTP",
    text: "Vermogen in watt, per kilo of als percentage van je FTP tonen in de trainingsruimte.",
    href: "/hulp/training#watt-wkg",
    terms: "w/kg wkg watt per kilo gewicht vermogen eenheid schakelaar ftp doel procent percentage %ftp weergave",
  },
  {
    title: "Kleuren van de blokken",
    text: "Zonekleuren zoals in Zwift, op je FTP.",
    href: "/hulp/schema#zonekleuren",
    terms: "kleur kleuren zone zones zwift grijs blauw groen geel oranje rood blok balk ftp vermogensmeter",
  },
  {
    title: "De regel onder elke week",
    text: "Gereden tegenover gepland, in rijtijd en TSS, per week in de maandkalender.",
    href: "/hulp/schema#weekregel",
    terms: "week weekregel weektotaal uren tss gepland gereden maand kalender ctl ramp",
  },
  {
    title: "Namen van trainingen",
    text: "Rustige en intensieve duur, tempo en sweet spot.",
    href: "/hulp/schema#trainingsvormen",
    terms: "naam namen titel trainingsvorm rustige duur intensieve duur extensieve tempo sweet spot sweetspot drempel kernwerk zwbeter worden intervals zwift",
  },
  {
    title: "Welke warming-up bij welke wedstrijd",
    text: "Vijf warming-ups, met bursts van 6 seconden.",
    href: "/hulp/schema#warming-up",
    terms: "warming-up warmup warm up inrijden opwarmen burst bursts sprint opener tijdrit tt ttt ploegentijdrit scratch puntenrace zrl race wedstrijd start",
  },
  {
    title: "Trainingsdoel en je schema",
    text: "Max. trainingsuren per week, beschikbare dagen en een dag aanpassen.",
    href: "/hulp/schema#trainingsschema",
    terms: "trainingsdoel doel schema uren per week max uren beschikbare dagen rustdag rustdagen hersteltraining herstelrit rustig fietsen aanpassen ai",
  },
  {
    title: "Jaarplan: mikpunten en periodes",
    text: "A-, B- en C-doelen, vakanties, drukke periodes en trainingskampen, en wat ze met je schema doen.",
    href: "/hulp/schema#jaarplan",
    terms:
      "jaarplan jaarplanning seizoen mikpunt mikpunten a-doel b-doel c-doel prioriteit piek rustperiode rust rustig vakantie winterstop drukke periode tijdlijn weg asfalt hek paaltje stippellijn grind finish clubevent kalender misschien event koppelen vlaggetje prioriteit wijzigen dubbel lijst mikpunt verwijderen bewerken verschuiven verplaatsen datum wijzigen trainingskamp kamp stage reisdag reisdagen reizen heenreis terugreis volume melding waarschuwing",
  },
  {
    title: "Een doeltijd voor je gran fondo",
    text: "Prognose, benodigde CP, welke klasse van je steen de tijd vraagt en de nadruk in je schema.",
    href: "/hulp/schema#doeltijd",
    terms:
      "doeltijd eindtijd finishtijd gran fondo toertocht outdoor event prognose haalbaar ambitieus cp groei groep alleen per kilo steen zwbriljant klasse eis eisen nodig drempel fitheid ctl belasting durability join joinscore klaar voor event aankunnen amstel marmotte",
  },
  {
    title: "Een doel aanpassen of verwijderen",
    text: "Een opgeslagen trainingsdoel bewerken of weghalen, en wat er met je schema gebeurt.",
    href: "/hulp/schema#doel-aanpassen",
    terms:
      "doel trainingsdoel aanpassen wijzigen bewerken veranderen verwijderen weghalen wissen fout typfout titel datum targetdatum doeltype uren schema blijft",
  },
  {
    title: "Waarom een schema hooguit twaalf weken loopt",
    text: "Blokken van twaalf weken, het volgende blok klaarzetten, en de bronnen.",
    href: "/hulp/schema#blokken",
    terms:
      "blok blokken twaalf weken 12 weken drie maanden 3 maanden schema lengte duur kort stopt eindigt einde afgelopen volgend blok klaarzetten verlengen doorgaan doel ver weg start schema nieuw schema trainer a-doel intervals intervals.icu koppelen concept opbouw periodisering bron bronnen onderzoek friel waarom",
  },
  {
    title: "Uitgangspunten: wat je schema meeweegt",
    text: "Waarop je schema is gemaakt, je persoonlijke voorkeuren en de vaste regels.",
    href: "/hulp/schema#uitgangspunten",
    terms:
      "uitgangspunten voorkeur voorkeuren persoonlijk meegewogen meewegen waarom schema prompt regels vaste regels onthoud onthouden motivatie intensief intensiever races duur trainer aanvullen coachchat herziening tsb herstel opbouw herstelweek",
  },
  {
    title: "Voor trainers: schema's vergelijken",
    text: "Blind kiezen tussen het schema van de AI en dat van de regelmotor.",
    href: "/hulp/schema#vergelijken",
    terms: "vergelijken trainer regelmotor motor ai blind a b beter gelijk oordeel schema keuze",
  },
  {
    title: "Doeltype en de laatste weken",
    text: "Waarom een gran fondo wel een taper krijgt en basisconditie of ZRL niet.",
    href: "/hulp/schema#doeltype",
    terms:
      "doeltype taper piek pieken laatste weken basisconditie base fitness ftp herstel opbouw rebuild zrl ladder gran fondo outdoor event targetdatum afbouwen volume",
  },
  {
    title: "Training en intervals.icu",
    text: "Trainingsdashboard, hersteldata, workouts en trainer-toegang.",
    href: "/hulp/training#trainingsruimte",
    terms: "training intervals icu herstel form workout trainer vermogen wahoo garmin",
  },
  {
    title: "Pacingplan bij een event",
    text: "Vermogen per stuk van het parcours, basisvoorstel, AI en neutralisatie.",
    href: "/hulp/racen#pacing",
    terms: "pacing pacingplan verdeling vermogen w/kg klim klimmen event gran fondo neutralisatie neutraal wagen verouderd doorrekenen reserve afdaling afdalen uitrollen knippen splitsen samenvoegen stukken indeling eindtijd doeltijd finishtijd tijd haalbaar",
  },
  {
    title: "Doeldag en reserve in het pacingplan",
    text: "3% opslag op een doeldag, W′ uit intervals.icu, grens op vermoeidheid en klimmen opvullen.",
    href: "/hulp/racen#pacing-doeldag",
    terms: "doeldag taper record piek opslag bonus w-accent anaerobe reserve intervals vermoeidheid durability kilojoule kj voorzichtig te laag opvullen klimmen wedstrijd",
  },
  {
    title: "Pacingplan voor een Zwift-wedstrijd",
    text: "Format, fiets, snelste fiets, slipstream, wegdek, start, sprint en powerups.",
    href: "/hulp/racen#pacing-zwift",
    terms: "zwift wedstrijd race tijdrit ploegentijdrit ttt drafting slipstream groep alleen fiets frame wielen upgrade stage gravel onverhard wegdek powerup veer aerohelm draft boost stoomwals aambeeld sprint start zwiftinsider snelste fiets fietsadvies zwiftbikes zwifterbikes garage zwift-fietsen mijn fietsen",
  },
  {
    title: "Krachtreeksen",
    text: "Kracht met eigen gewicht, thuis met gewicht, zwaar in de sportschool, en springen voor je botten.",
    href: "/hulp/kennis#kracht",
    terms:
      "kracht krachttraining springen sprongen botten botdichtheid squat lunge step-up benen bilspieren klimmen eenbenig rustdag spierpijn gym sportschool halter halterstang leg press kabel dumbbell kettlebell weerstandsband band zwaar herhalingen opbouw onderhoud",
  },
  {
    title: "{beter} racen",
    text: "Analyse van een gereden Zwift-race (ZRL, FRR of een geplakte link): tips, de ploeg of je eigen race, en je rit.",
    href: "/hulp/racen#racen",
    terms:
      "racen race analyse zrl frr flamme rouge etappe tijdslot klassement tijdrit itt link plakken zwiftpower ploegentijdrit ttt puntenrace uitslag ploegtijd tegenstander verloop tussentijd segment sprint klim kom vermogen w/kg zwiftpower los gelost eigen rit bestand np genormaliseerd intensiteit if w-balans wbal critical power hartslag cadans curve",
  },
  {
    title: "Begrippen bij je race",
    text: "Uitleg bij NP, IF, VI, FTP, CP, W′, decoupling, hartslagherstel, vorm, HRV, VAM, koppel, durability en ZRS.",
    href: "/hulp/racen#racen-begrippen",
    terms:
      "begrip begrippen uitleg woordenlijst np genormaliseerd if intensiteit vi variabiliteit ftp cp critical power w-accent wbal w-balans model kilojoule kj decoupling ontkoppeling hartslagherstel hrr lthr drempelhartslag vorm fitheid vermoeidheid ctl atl tsb hrv rusthartslag vam koppel torque durability zrs compliance klimmen hoogteprofiel afdaling versnellingen eindsprint groepjes brandstof koolhydraten",
  },
  {
    title: "Je race tegenover de verwachting",
    text: "Verwachte plek en punten op je ZRS en volgens ZwiftRacing, waar je punten vandaan kwamen, je sprints naast eerder en het racebriefje.",
    href: "/hulp/racen#racen-verwachting",
    terms:
      "verwachting verwacht voorspelling voorspeld zrs zwift racing score velo zwiftracing racebriefje briefje richttijd pr persoonlijk record punten fal fts fin podium sprintpunten klimpunten boven verwachting sterkste punt sprinter klimmer terugblik trend jouw races eerdere passages snelste pen plekken voor achter",
  },
  {
    title: "Protocollen",
    text: "Hitte, lage cadans, ademspiertraining, duurtest en supplementen: starten, afvinken en de grenzen.",
    href: "/hulp/kennis#protocollen",
    terms:
      "protocol protocollen kracht op de fiets torque duurtest duurvermogen ontkoppeling decoupling durability hitte hittetraining warmte acclimatisatie heet bad core sensor kerntemperatuur lichaamstemperatuur hemoglobine lage cadans toeren torque vo2max ademspiertraining ademtrainer supplement supplementen cafeine bicarbonaat natriumbicarbonaat nitraat bietensap ijsslush koolhydraten laden beta-alanine creatine darmtraining 150 gram per uur glycerol kersensap kersen herstel herstelshake eiwitshake eiwit vitamine d collageen gelatine pees blessure visolie omega-3 probiotica magnesium kramp bcaa cbd curcumine menthol mondspoelen zink vitamine c dosis gewicht nzvt kennisbank taper blokweek blokperiodisering 30/15 brain endurance concentratie stroop mentale vermoeidheid nieuwe methode veelbelovend experimenteel bewijs bewijsniveau stevig onderbouwd eerste aanwijzingen geen effect nadelig sterk bewijs matig bewijs beperkt bewijs afgeraden meta-analyse snelle start sprint onderhoud overgangsperiode bloedstroombeperking bfr occlusie",
  },
  {
    title: "Voeding",
    text: "Kennisbank met bronnen, een dagmenu met recepten op maat, een dagelijkse tip en een eetdagboek.",
    href: "/hulp/kennis#voeding",
    terms:
      "voeding eten koolhydraten eiwit recept recepten menu dagmenu naleving eetdagboek gegeten bijhouden favoriet delen gel sportdrank herstel nevo reds supplementen cafeine hydratatie drinken zout calcium ijzer vezels",
  },
  {
    title: "{beter} materiaal",
    text: "Kennisbank over materiaal en kleine winsten, met een rekenaar.",
    href: "/hulp/kennis#materiaal",
    terms:
      "materiaal aero aerodynamica luchtweerstand cda houding helm kleding skinsuit pak sokken aero-sokken overschoenen wielen frame banden bandenspanning tubeless rolweerstand ketting wax smeren gewicht ventilator fan vermogensmeter powermeter smart trainer kalibreren bikefit zadelhoogte schoenplaatjes cranklengte cranks neusstrips compressie inlegzolen rekenaar watt seconden marginal gains",
  },
  {
    title: "Houding meten",
    text: "Je houding live met de camera van je telefoon: van voren de vermoeidheid, van opzij de kniehoek (bèta).",
    href: "/hulp/kennis#houding",
    terms:
      "houding meten camera video telefoon webcam silhouet frontaal oppervlak vermoeidheid inzakken basis kniehoek knie onderin zadelhoogte zadel bikefit staand meten romp elleboog cadans richtwaarde zwift ride letter leg vast voor na vergelijken aerox",
  },
  {
    title: "Core & mobiliteit",
    text: "Korte series naast de fiets, zelf afvinken, los van je trainingsbelasting.",
    href: "/hulp/kennis#core-mobiliteit",
    terms:
      "core mobiliteit stabiliteit rug rugpijn onderrug plank stretchen rekken heup hamstring houding zithouding oefeningen serie afvinken kennisbank bronnen onderbouwing onderzoek literatuur vandaag series",
  },
  {
    title: "Figuur en spierkaart",
    text: "Wat de kleuren in het figuur en op de spierkaart betekenen.",
    href: "/hulp/kennis#spiergroepen",
    terms:
      "spiergroep spiergroepen spieren spierkaart figuur poppetje animatie kleur getraind deze week bilspieren quadriceps hamstrings kuiten buik",
  },
  {
    title: "{m:training}-samenvatting in Strava",
    text: "Het blokje dat na een rit onderaan je Strava-omschrijving komt.",
    href: "/hulp/training#strava-samenvatting",
    terms:
      "strava omschrijving beschrijving samenvatting join ctl gereedscore workout score tss fitness status opnieuw koppelen",
  },
  {
    title: "Workout op fietscomputer",
    text: "FIT-export, Wahoo-koppeling en Garmin-import.",
    href: "/hulp/workouts#fit-export",
    terms: "fit export fietscomputer wahoo garmin elemnt bolt roam workout",
  },
  {
    title: "Rondjes voor buiten",
    text: "Routevoorstellen vanaf je eigen vertrekpunt, met de wind mee naar huis.",
    href: "/hulp/workouts#routevoorstellen",
    terms:
      "route rondje buitenrit buiten gpx vertrekpunt thuis kaart wind tegenwind meewind komoot afstand hoogtemeters voorstel",
  },
  {
    title: "Zwift-events bij je training",
    text: "Passende Zwift-events bij een geplande training, met een percentage.",
    href: "/hulp/workouts#zwift-voorstellen",
    terms:
      "zwift event voorstel suggestie passend percentage match groepsrit group ride race pacegroep wkg categorie populariteit inschrijven",
  },
  {
    title: "Workout in Zwift",
    text: "Zwift koppelen aan intervals.icu, dan staat je training vanzelf klaar.",
    href: "/hulp/workouts#zwift-workout",
    terms:
      "zwift koppelen connect indoor trainer workout training zwo custom intervals icu ftp percentage smart",
  },
  {
    title: "Events en RSVP",
    text: "Kalender, routes, GPX, liveticker en aanmelden.",
    href: "/hulp/wedstrijden#events",
    terms: "event kalender rsvp route gpx aanmelden aangemeld liveticker voor mij filter verborgen ja nee misschien event aanmaken eventlink link plakken ophalen invullen zwift mywhoosh toertocht cover verwachting zwiftracing pen verwachte plek rennerstype",
  },
  {
    title: "Verjaardagsrondje",
    text: "Een verjaardagsrit plannen en aanmelden bij andere leden.",
    href: "/hulp/club#verjaardagsrondje",
    terms: "verjaardag verjaardagsrondje aanmelden rit jarig",
  },
  {
    title: "{m:blokkenjacht}",
    text: "De blokkenkaart: waar heb jij en waar heeft de club al gereden?",
    href: "/hulp/club#zwblokken",
    terms:
      "zwblokken blokken kaart heatmap verkennen gebied squadrats tegels ontdekken koning koningin vorst gouverneur titel provincie deelstaat zwift watopia makuri france london new york virtueel",
  },
  {
    title: "{m:bekers}",
    text: "De prijzenkast: een prestatie voordragen, de beker ontwerpen en feliciteren.",
    href: "/hulp/club#zwbekers",
    terms:
      "zwbekers beker bekers prijs prijzen prijzenkast kast trofee voordragen nomineren nominatie ontwerpen ontwerp bokaal schaal medaille gravure team teambeker feliciteren felicitatie keuren toekennen teruggestuurd",
  },
  {
    title: "Clubverhaal",
    text: "Een anekdote of verhaal met foto's insturen voor het verhaal van {kort}.",
    href: "/hulp/club#clubverhaal",
    terms:
      "clubverhaal verhaal verhalen anekdote anekdotes geschiedenis historie foto fotos insturen plaatsen hoofdstuk hoofdstukken scene tenue shirt periode poppetje juichen sprinten afzien klimmen afdalen avond beker",
  },
  {
    title: "Privacy en zichtbaarheid",
    text: "Profielvelden, live tracking en trainer-data delen.",
    href: "/hulp/club#privacy",
    terms: "privacy zichtbaarheid profiel live tracking trainer toestemming",
  },
  {
    title: "Beheer",
    text: "Events, achievements, teams, rollen, media en technische koppelingen.",
    href: "/hulp/beheer#beheer",
    terms: "beheer admin rollen rechten achievements events teams media notificaties strava sync",
  },
  {
    title: "Strava-sync beheren",
    text: "Leden zonder ritten syncen en badges + cols herberekenen.",
    href: "/hulp/beheer#stravabeheer",
    terms: "beheer admin strava sync leden ritten statistieken activiteitenrecht badges cols herberekenen",
  },
  {
    title: "Koppelingen van leden",
    text: "Per lid zien wat er gekoppeld is en wat er misgaat.",
    href: "/hulp/beheer#koppelingenbeheer",
    terms: "beheer admin koppelingen gekoppeld niet gekoppeld leden helpen strava intervals zwift telegram meldingen push agenda live status fout pop-up melding sturen",
  },
  {
    title: "Problemen oplossen",
    text: "Snelle checks voor badges, live tracking, trainingen en rechten.",
    href: "/hulp/problemen#problemen",
    terms: "probleem oplossen werkt niet badges live trainingen rechten fout",
  },
];

/** De hulpcategorie waar een resultaat staat, voor onder de titel. */
function categoryLabel(href: string) {
  const match = href.match(/^\/hulp\/([a-z-]+)/);
  return match ? helpCategory(match[1])?.label ?? null : null;
}

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

export function HelpSearch() {
  const [query, setQuery] = useState("");
  const normalizedQuery = normalize(query.trim());
  // Titels en teksten met de clubwoorden ({kort}, {m:…}) ingevuld.
  const texts = useClubTexts();
  const index = useMemo(
    () =>
      HELP_INDEX.filter((item) => {
        const key = helpHrefModule(item.href);
        return !key || !texts.off.includes(key);
      }).map((item) => ({
        ...item,
        title: fillClubText(item.title, texts),
        text: fillClubText(item.text, texts),
      })),
    [texts],
  );
  const results = useMemo(() => {
    if (normalizedQuery.length < 2) return [];
    return index.filter((item) =>
      normalize(`${item.title} ${item.text} ${item.terms}`).includes(
        normalizedQuery,
      ),
    ).slice(0, 8);
  }, [index, normalizedQuery]);

  return (
    <section className="rounded-lg border bg-card/90 p-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Zoek op Strava, badges, Garmin..."
          className="w-full rounded-md border border-input bg-background py-2 pl-9 pr-3 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>
      {normalizedQuery.length >= 2 && (
        <div className="mt-3">
          {results.length === 0 ? (
            <p className="text-sm text-muted-foreground">Geen resultaten.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {results.map((result) => (
                <li key={result.href}>
                  <Link
                    href={result.href}
                    className="block rounded-md border bg-background p-3 transition hover:border-primary/40"
                  >
                    <span className="text-sm font-semibold">{result.title}</span>
                    {categoryLabel(result.href) && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {categoryLabel(result.href)}
                      </span>
                    )}
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {result.text}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
