import {
  Bike,
  CalendarDays,
  Lightbulb,
  Medal,
  Mountain,
  ShieldCheck,
  Smartphone,
  Trophy,
  UserCircle,
  Users,
  Wrench,
} from "lucide-react";
import { canvasFor, OVERLAY_SIZES, webcamWindowFor, zwiftWindowFor } from "@/lib/youtube-live/overlay-size";

/** Canvas en plek van het Zwift-beeld, per grootte van het Zwift-beeld (0348, 0350, 0359). */
const ZWIFT_PLACES = OVERLAY_SIZES.map((size) => {
  const w = zwiftWindowFor(size.key);
  const c = canvasFor(size.key);
  const wide = size.layout === "wide" ? " ultrawide" : size.layout === "tall" ? " (Bart's versie)" : "";
  return `Zwift ${w.width}×${w.height}${wide}: canvas ${c.width}×${c.height}, positie ${w.x} en ${w.y}`;
}).join("; ");

/** Maat en plek van de webcam, per grootte van het Zwift-beeld (0373). */
const WEBCAM_PLACES = OVERLAY_SIZES.flatMap((size) => {
  const w = zwiftWindowFor(size.key);
  const cam = webcamWindowFor(size.key);
  if (!cam) return [];
  const wide = size.layout === "wide" ? " ultrawide" : "";
  return [`Zwift ${w.width}×${w.height}${wide}: webcam ${cam.width}×${cam.height}, positie ${cam.x} en ${cam.y}`];
}).join("; ");

// De inhoud van de hulp die als lijst op de categoriepagina's staat.

// De korte video's staan in lib/help-videos.ts: ook de starthelper op /welkom
// gebruikt ze.
export { HELP_VIDEOS, type HelpVideoId } from "@/lib/help-videos";

export const START_STEPS = [
  {
    title: "Maak je profiel compleet",
    text: "Naam, foto, regio, Zwift-ID en zichtbaarheid staan onder Profiel.",
    href: "/profiel?weergave=bewerken",
  },
  {
    title: "Strava-data toevoegen",
    text: "Koppel Strava met activiteitenrecht of importeer je ritten (CSV, GPX of FIT) op het dashboard.",
    href: "/dashboard#strava-sync",
  },
  {
    title: "Zet meldingen aan",
    text: "Voor events, live ritten, badges en trainingsschema's.",
    href: "/profiel?weergave=bewerken#meldingen",
  },
  {
    title: "Bekijk de kalender",
    text: "RSVP met Ja of Misschien als je mee wilt rijden.",
    href: "/kalender",
  },
];

export const GUIDES = [
  {
    id: "profiel",
    icon: UserCircle,
    title: "Profiel en ledenlijst",
    bullets: [
      "Je profiel bepaalt wat andere leden mogen zien.",
      "Onder je naam op Profiel staat een schuifknop met drie standen: het potlood om je profiel te bewerken, de mensen voor hoe andere leden het zien en de wereldbol voor je deelbare profiel. Profiel opent in het midden.",
      "Onder Interesses kies je welke eventtypes je wilt zien op de kalender, en welke afstand en hoogtemeters je grens zijn.",
      "Onder Onderdelen vink je uit wat je niet gebruikt, zoals {m:omnium} of {m:managerspel}, of bij {m:training} bijvoorbeeld Voeding of Materiaal. Dat verdwijnt dan uit het menu, de tegels van Club, de tabbalk van {m:training} en het dashboard. Een link die je krijgt, bijvoorbeeld in WhatsApp of een melding, werkt gewoon. Een nieuw onderdeel staat er vanzelf bij.",
      "Onder Dashboard vink je uit wat je op je dashboard niet wilt zien, zoals de trainingstegels als je niet met {m:training} traint. De volgorde blijft gelijk, en een nieuw onderdeel staat er vanzelf bij. De meldingen over je Zwift-ID en gewicht en het blok met je ritten en de Strava-sync blijven altijd staan.",
      "Onder Kopman maak je je eigen getekende renner: man of vrouw, huid, kapsel en haarkleur, het winter- of het zomershirt, de helmkleur en een bril. Heb je een foto, dan kies je bij Avatar of je foto of je kopman overal bij je naam staat; zonder foto is dat altijd je kopman. Heb je er nog geen gemaakt, dan staat er een standaardkopman: een vrouw als je bij Geslacht vrouw hebt gekozen, anders een man. Upload je een nieuwe foto, dan wordt je foto weer je avatar. Je kopman staat ook op je streams in de stijl Strip.",
      "Badges blijven zichtbaar op je profiel en in de ledenlijst.",
      "Onder Mijn fietsen tonen we je fietsen uit Strava (naam + kilometers); zonder Strava voeg je een fiets handmatig toe. Je kiest per fiets of die zichtbaar is en zet er een foto bij.",
      "Bestuur of beheerders keuren nieuwe leden goed.",
    ],
  },
  {
    id: "privacy",
    icon: ShieldCheck,
    title: "Privacy en zichtbaarheid",
    bullets: [
      "Live tracking is per rit opt-in en verdwijnt bij inactiviteit.",
      "Je profielvelden hebben eigen zichtbaarheidsschakelaars.",
      "Een trainer ziet je trainingsdata alleen als jij daar toestemming voor geeft.",
    ],
  },
  {
    id: "events",
    icon: CalendarDays,
    title: "Events en RSVP",
    bullets: [
      "Gebruik de kalender voor groepsritten, ZRL, Ladder en socials.",
      "Met Voor mij toont de kalender alleen events die bij je passen: de categorieën en types die je op je profiel aanvinkt, events van je eigen teams, en ritten binnen je grens voor afstand en hoogtemeters.",
      "Events waar je Nee op hebt geantwoord verdwijnen uit Voor mij. Onder Alles blijven ze staan, dus je kunt altijd van gedachten veranderen.",
      "Heb je Ja gezegd, je beschikbaar gemeld voor je team of sta je in de opstelling, dan blijft het event onder Voor mij staan, ook als het buiten je interesses of grenzen valt. Misschien telt niet als aanmelding.",
      "Vink je geen enkel eventtype aan, dan telt alles als interessant en verbergt Voor mij niets op interesse.",
      "Vul je op je profiel geen max afstand of hoogtemeters in, dan leidt {kort} die grens af uit je langste rit van het afgelopen jaar, plus 20 procent. Zonder ritten in {kort} blijft die grens leeg en wordt er niets op omvang verborgen.",
      "Onder de knop staat wat er verborgen is en waarom; met Alles zie je de hele kalender weer.",
      "Met Labels, naast Alles en Voor mij, kies je welke events je ziet, bijvoorbeeld alleen ZRL en Ladder. Je kunt er meerdere tegelijk aanvinken en ze werken samen met Alles en Voor mij; Wis labels toont alles weer.",
      "Training, Social en Goed doel zijn geen categorie maar een type dat erbij komt: een Zwift-event kan een training zijn, een buitenrit een social of een rit voor een goed doel. Een event heeft hooguit één type. Kies je Zwift en Training, dan zie je alleen de Zwift-trainingen.",
      "Een programma is een reeks events die bij elkaar horen, ook als ze van een andere categorie of een ander type zijn: bijvoorbeeld Road to WK GF met de kwalificaties, trainingskampen, social rides en trainingsritten, of alle races van een ZRL-seizoen. Elk event blijft op zijn eigen dag staan en draagt het programma als label. Klik op dat label voor de programmapagina met alle events op volgorde, ook de voorbije. Onder Labels filter je op programma.",
      "Elke categorie heeft een eigen kleur, als rand links van de regel en in het label: buitenritten van groen naar blauw, gravel amber, en alles wat virtueel is van rood via oranje (Zwift) naar geel (MyWhoosh). Een training is feller met een bredere rand, een social pastel, en een goed doel heeft een hartje in het label.",
      "Op eventdagen kan de liveticker deelnemers tonen die live tracken.",
      "GPX, routekaart en hoogteprofiel staan op de eventpagina.",
      "Maak je een event aan, plak dan bovenaan bij Eventlink de link van het event en kies Ophalen. Wat op die pagina staat, komt in de lege velden: titel, start en einde, locatie, beschrijving, de link zelf en een cover, en waar dat duidelijk is ook de categorie. Bij een Zwift-link komen er route, ronden en afstand bij, bij MyWhoosh afstand en hoogtemeters. Bij andere sites hangt het af van wat de organisator op zijn pagina zet; vaak zijn dat alleen titel, beschrijving en afbeelding. Wat je al had ingevuld blijft staan, en kijk de rest na voor je opslaat. De cover wordt bij het opslaan bij {kort} bewaard.",
    ],
  },
  {
    id: "teams",
    icon: Trophy,
    title: "Teams en wedstrijden",
    bullets: [
      "Teams tonen leden, rosterkoppelingen en bekende wedstrijdstanden.",
      "Een ZRL-raceweek staat als één event in de kalender, met de informatie die voor alle teams geldt. Daaronder heeft elk team zijn eigen race, met eigen starttijd, Zwift-link en opstelling. Plak je bij Bewerk de Zwift-link bij Eventlink en kies je Ophalen, dan komen starttijd, ronden en afstand van de Zwift-groep van dat team (A, B, C of D, uit de teamnaam).",
      "Heeft je team subteams, zoals B met B1 en B2? Dan is het hoofdteam een paraplu: je meldt je per raceweek beschikbaar bij het hoofdteam, op de teampagina of op de raceweek zelf, en de captain deelt je in bij een subteam. Het hoofdteam rijdt zelf geen races.",
      "Na een ZRL-raceweek staat op de raceweek Onderlinge tijden: alle {kort}-renners die dezelfde route reden in één ranglijst, ook als hun teams in verschillende divisies of events reden. Per sprint of klim onderweg staat je tijd vanaf je eigen start, met daaronder je achterstand op de snelste {kort}-renner op dat punt, en daarna je eindtijd. Ligt een segment op de finish, dan staat het er niet apart bij. Tik op een kolomkop om daarop te sorteren, nog een keer om om te draaien; het nummer vooraan blijft de plek op eindtijd. Reden de teams verschillende routes, dan is er een tabel per route. De tijden komen uit de Zwift-uitslag die {kort} na de race bewaart, ongeveer anderhalf uur na de start. Wie niet finishte, of geen Zwift-ID in zijn profiel heeft, staat er niet in. Rijden twee {kort}-teams in hetzelfde Zwift-event, dan volgt het team uit de opstelling.",
      "Voor een ZRL-race meld je je niet op Zwift aan maar met de WTRL-racepass van je team. Die staat bovenaan de race van je team, en op de raceweek bij elk team. Elke race heeft een eigen pass. Die komt elk uur van de racekalender op de clubsite; een beheerder kan hem per race aanpassen op Beheer → ZRL-beheer.",
      "Bovenaan een race staat Raceinfo: je pacingplan en links naar Zwift, ZwiftPower en ZwiftRacing, recon-video's, ZwiftInsider en de racepagina op de {kort}-site. Zwift, ZwiftPower en ZwiftRacing volgen uit de Zwift-koppeling. Bij een ZRL-teamrace zet het platform die koppeling zelf, met starttijd en route, zodra WTRL het event op Zwift publiceert; daarvoor moet de divisie van het team op Beheer → ZRL-beheer → WTRL-teams staan. Heeft de race een Zwift-route, dan staat er ook ZwifterBikes bij: die opent de route, zodat je ziet welke fiets daar het snelst is. Je vermogen, gewicht en lengte vul je daar zelf één keer in; ZwifterBikes onthoudt ze in je browser. De andere links zet een beheerder onderaan Bewerk. De race van je team toont ook de links en de route van de raceweek, en op de raceweek wijst Pacingplan naar de race van je eigen team.",
      "Bij een gewone Zwift-race of een FRR-etappe die binnen een week begint, staat op het event Verwachting ZwiftRacing: de leden die zich bij Zwift hebben aangemeld, met hun pen, de plek in die pen die ZwiftRacing verwacht (van hoeveel aanmeldingen) en hun rennerstype. Het komt van de eventpagina van ZwiftRacing en wordt een half uur bewaard; kent ZwiftRacing het event nog niet, dan staat het blok er niet. Na de start verdwijnt het.",
      "Bij een Zwift-event staat bij Raceinfo welke powerups het event uitdeelt, met de kans per powerup zoals de organisator die instelt. Standaard betekent dat de organisator niets heeft ingesteld en Zwift zijn gewone mix uitdeelt; Geen betekent dat powerups uit staan. Bij een (ploegen)tijdrit zonder eigen instelling staat er niets, omdat het event daar niet zegt of er powerups zijn. Welk nummer in de eventgegevens bij welke powerup hoort, maakt Zwift niet bekend; die indeling komt uit de community.",
      "Rond de start van een race met Zwift-event staat bij Raceinfo en op je dashboard de knop {m:live_race}, het live raceoverzicht; zie {m:live_race} hieronder.",
      "Bij elke ZRL-teamrace staat bij Raceinfo de knop Racebriefing, voor alle leden. Bovenaan staat het racebriefje, een spiekbriefje zoals in de TTT Planner. Het begint met Let op: wat er mis is met de opstelling. Daaronder het profiel, met de afstand en de hoogtemeters: de route getekend, met in markeerstift de afdaling die direct in een klim overgaat (daar gaat het veld op een lint en breekt het) en de slotklim omcirkeld, en bij een puntenrace of Race of Truth de sprints in groen en een rondesegment zoals de Jarvis Lap met een groene haak eronder. Onder de route staat welke powerup je in het startvak en bij welke boog krijgt, met het icoon uit Zwift. Legt het event per boog vast wat je krijgt (zoals in de ZRL), dan staat elke boog er met zijn eigen powerup. Kiest een boog uit een verdeling, zoals in de Club Ladder (bijvoorbeeld veer en draft boost, elk 50 %), dan staat bij Bogen één keer welke powerups er te halen zijn en met welke kans, met daaronder de bogen op de route. Een boog waarvan de app niet weet wat hij geeft, staat er niet bij; XP zonder kans betekent dat sommige bogen alleen XP geven. Een boog op de streep staat er ook niet bij. Onder de powerups staat de fiets: de snelste combinatie van frame en wielen voor de ploeg, met wat die wint op de Zwift Carbon, en als je je garage hebt ingevuld een regel garage met de snelste fiets die jij hebt en hoeveel langzamer die is. Daarna Belangrijke punten: de momenten per kilometer, met elke klim (hoogte, gemiddelde en steilste helling, en de duur voor de kop) en wat je er doet als het telt, en bij een ronde het begin, waar de rondetijd voor de FTS start, en de streep aan het eind, waar de FAL-punten vallen. Ernaast het plan van de captain, wat je onthoudt (de hoofdregel van het format omcirkeld), de rol per renner en wie je volgt. Met Deel als plaatje onder het briefje deel je het als afbeelding, bijvoorbeeld in de teamapp, ook voor leden zonder de app. De regel garage staat niet op het plaatje: dat is voor iedereen hetzelfde; op de telefoon opent het deelmenu, op de computer wordt het plaatje gedownload. Wie de race beheert, schrijft onder het briefje het plan en een rol per renner, en past met Briefje bewerken alles op het briefje aan: Belangrijke punten, Onthouden, Volgen, Let op en de aantekeningen in het profiel (markeerstift, omcirkeld, label, boog, sprint of ronde, van en tot welke kilometer). Weet je iets wat de app niet weet, zoals een escalator in New York die je een duw van zo'n 1200 W geeft, zet het er dan zo op. Wat je niet aanraakt, blijft het voorstel van de app en groeit mee met de data; met Voorstel terugzetten haal je een aanpassing weer weg. Bij een puntenrace of Race of Truth staat onder Belangrijke punten per sprint, KOM en rondesegment de richttijd: de snelste tijd uit de startgroep in de laatste 90 dagen, met de W/kg van die passage. Daaronder per renner van ons team de eigen beste tijd van de laatste 90 dagen en de watt die je voor de richttijd nodig hebt: die W/kg maal je eigen gewicht. Hoeveel slipstream er bij die passage was, zie je er niet aan, dus het is een richtgetal. De tijden haalt de app bij Zwift op nadat iemand de briefing opent; staat er “PR volgt”, kijk dan later nog eens. De tactiek komt uit de kennisbank racen: klimmen, positie, de finale, en de laatste boog waar je een powerup krijgt. De tijd over een klim is een schatting voor de kop van de groep (A 5, B 4,5, C 3,8 en D 3 W/kg); hoe lang jij erover doet, hangt van je eigen vermogen af. Onder het briefje staan het parcours en onze ploeg. Het veld met de verwachte uitslag per ploeg en per renner staat op de racepagina, op de plek van de uitslag; na de race staat daar de plaats van het team in de divisie. Onder het parcours staat Snelste fiets: de drie frames met wielen die op deze route het snelst zijn, met het verschil op de snelste en op de Zwift Carbon. Dat is gerekend met een renner van 75 kg en 183 cm op de middelste zFTP van onze renners (zonder zFTP 3,5 W/kg), met slipstream zoals het format die geeft, op stage 0, het niveau dat iedereen met dat frame heeft. Heb je je Zwift-fietsen ingevuld bij Mijn garage, dan staat eronder een regel Jij: de snelste fiets uit je eigen garage op je eigen upgradeniveau, met dezelfde renner en hetzelfde vermogen. De snelste van de lijst en die uit je garage staan ook op het briefje. Wat jij met je eigen plan het snelst rijdt, zie je onder Opzet in je pacingplan. Bij onze renners staan zFTP en zMAP uit WTRL, in oranje vanaf 97 % van de grens van de divisie: wie er in de race overheen gaat, krijgt strafpunten. Op het briefje staat bij elke renner onder Rollen de grens in watt: de W/kg-grens van de divisie maal het gewicht dat WTRL voor jou gebruikt. Rij je in de race een inspanning waardoor Zwift je zFTP of zMAP boven die waarde zet, dan ga je over de grens. De verwachte volgorde en punten per ploeg volgen uit de rating van ZwiftRacing: die van zijn eigen eventpagina als ZwiftRacing de race al kent (vELO gewogen naar het parcours), anders de vELO1 van iedere renner. Heeft minder dan 70 % van het veld zo'n rating, dan telt de Zwift Racing Score. De verwachte punten tellen zoals WTRL: bij een puntenrace en Race of Truth elk segment (FAL en FTS) en de finish met podium, alsof iedereen alles in die volgorde rijdt; bij een scratch alleen de finish en het podium. In een eerdere ZRL-race voorspelde ZwiftRacing de finish beter dan de ZRS. Onder Volgen staat ook het rennerstype van ZwiftRacing (sprinter, puncheur, klimmer, achtervolger, tijdrijder of allrounder). De vELO1 van een renner die net in het veld staat, haalt {kort} binnen een dag op. Dat is een verwachting, geen voorspelling: dagvorm, tactiek en wie er echt start, zitten er niet in. De rollen zijn een voorstel uit vermogen en score; de captain past ze aan. Onder Eerder staat je plek in de massastarts van deze ronde; de ploegentijdrit telt niet mee. De ZRS wordt een keer per dag bij Zwift ververst; een renner die net is ingeschreven, krijgt zijn score bij het volgende bezoek.",
      "Heb je voor de race een pacingplan gemaakt, dan staan boven het racebriefje twee tabs: Ploeg en Mijn plan. Mijn plan zet je eigen plan op hetzelfde papier: het profiel met je wattage per stuk, de stukken uit de planner met wattage, W/kg en inspanning, bij een klim of sprint hoe lang hij duurt en wanneer je er bent, het plan en de aandachtspunten, en onder Onthouden je gemiddelde, bij een tijdrit waar je bij de start niet boven gaat, je rol en de grens van de divisie. Is het plan verouderd, bijvoorbeeld omdat je FTP of de route veranderde, dan staat dat in rood bovenaan. Ook dit briefje deel je met Deel als plaatje. Op het pacingplan zelf brengt Racebriefje je er direct heen.",
      "Stelt de captain je op, dan sta je op ja voor de race van dat team, ook als je eerder nee zei, en komt de race in je trainingsschema. Verplaatst of haalt de captain je weg, dan vervalt die ja.",
      "Meld je je beschikbaar voor een ZRL-race, of zeg je Ja op de racepagina van je team, dan sta je meteen in het team waar die race bij hoort. Afmelden haalt je er niet weer uit; dat doet een teambeheerder.",
      "Bij ZRL-teams staan zFTP, zMAP, categorie en divisieadvies per renner, zoals WTRL ze toont. Een beheerder plakt daarvoor de teams van WTRL My Teams op Beheer → ZRL-beheer → WTRL-teams. Wie daar in een team staat, ook als uitgenodigde, komt ook in het {kort}-team; zonder account kom je in het rooster en word je lid zodra je je naam claimt. Wie bij WTRL vertrekt en via WTRL in het team kwam, gaat er ook bij {kort} uit.",
      "Op de pagina van een ZRL-hoofdteam zien captains en beheerders bij Subteams de knop Teamindeling. Die opent een eigen pagina met alle renners op één ranglijst, van sterk naar zwak, bij de eerstvolgende race; bovenaan kies je een andere raceweek. Tik op ZRS, zFTP, zMAP, 1m, 5m of 20m om daarop te sorteren. ZRS is de Zwift Racing Score uit Zwift, dezelfde als in de racebriefing; zonder Zwift-ID of score staat er een streepje. De 1, 5 en 20 minuten zijn het beste W/kg van de laatste 90 dagen, per duur de hoogste van twee bronnen: ZwiftRacing, dat alleen races in Zwift telt, en intervals.icu, dat al je ritten telt, ook trainingen en buitenritten. Wie intervals.icu niet heeft gekoppeld of geen account heeft, heeft alleen ZwiftRacing. Wijs een waarde aan om te zien uit welke bron hij komt. intervals.icu wordt elke week bijgewerkt, of meteen met de sync-knop op Teams; ZwiftRacing vaker. zFTP en zMAP zijn daaruit geschat: zMAP is 0,99 × 5 minuten, zFTP 0,99 × de critical power uit 5 en 20 minuten (vier keer de 20 minuten min de 5 minuten, gedeeld door drie), zonder 5 minuten 0,94 × 20 minuten. Dat zit gemiddeld 0,08 W/kg naast wat WTRL toont, en bij 9 op de 10 renners minder dan 0,14 (zFTP) of 0,22 (zMAP). Zonder vermogen staat de zFTP en zMAP uit de laatste WTRL-plak er schuin bij. Divisies gelden in een nieuwe ronde nog niet, dus de lijst kijkt alleen naar de grens van de categorie en naar Dev. Rood is te sterk: zFTP of zMAP op of boven de grens van de categorie erboven, of in het Dev-blok boven het Dev-plafond (beide waarden moeten eronder blijven). Oranje is krap: binnen 0,14 W/kg (zFTP) of 0,22 W/kg (zMAP) onder zo'n grens, waar de schatting aan de verkeerde kant kan vallen. Onder Dev staat bij elke renner of hij in Dev past (✓), krap zit (~) of te sterk is (✗). Je ziet de echte opstelling van de gekozen week, dezelfde als bij Teamkalender en selectie en in het racebriefje. Elk team toont hoeveel renners erin staan; meer dan vijf kleurt oranje. Wie nog geen team heeft, staat bij Niet ingedeeld, en wie niet kan bij Niet beschikbaar. Met het keuzevakje voor de naam zet je een renner in een team, los van zijn waarden, of haal je hem eruit (–); rood en oranje gaan dan over wie er echt in het team staat. Neem sortering over (de knop noemt de sortering die je gekozen hebt, bijvoorbeeld Neem 5m-sortering over) vult de week met blokken van vijf van wie beschikbaar is, in die sortering; het Dev-team is altijd het laatste blok. Kies je daarna een andere sortering, dan neem je die met dezelfde knop opnieuw over. Wis opstelling maakt de week weer leeg; wie eruit gaat, verliest ook de ja op zijn race. Ook voor de rest van de ronde kopieert de opstelling van deze week naar de volgende weken van dezelfde ronde; een week die al een opstelling had, wordt dan overschreven (je krijgt eerst de vraag). Rijdt een renner in één week voor twee teams, dan staat hij in beide blokken. Is de route van de race al bekend, dan staat er bij die week ook Racefit (zie hieronder). Op de telefoon gaan 1, 5 en 20 minuten dan weg, zodat de namen passen. In een team gezet is, net als bij de captain-selectie, een ja op de race van dat team. Niet iedereen gebruikt de app: een captain tikt dan op het vakje voor de naam om de beschikbaarheid voor die raceweek te zetten (leeg, ✓, ?, ✗), ook voor een renner zonder account. Een vakje met een stippellijn is door een captain gezet of nog leeg; zonder stippellijn koos de renner het zelf, en dat kan een captain niet veranderen. Zet de renner later zelf iets, dan geldt dat. Een ✓ van de captain telt als een eigen aanmelding: het lid komt in het team van die race en zijn schema reserveert de raceavond. De inschrijving bij WTRL zet je daar zelf. Met Gereden in plaats van Waarden staat er per subteam hoe vaak een renner dit ZRL-seizoen voor dat team reed, en het totaal. Staat de renner bij WTRL in dat team, dan is het het aantal dat WTRL zelf telt (de Race of Truth van ronde 1 telt daar niet mee), plus de races die daarna in de Zwift-uitslag staan; WTRL wordt bijgewerkt bij elke run van het WTRL-script. Staat hij er niet (meer), dan telt {kort} zelf uit de Zwift-uitslag van elke teamrace, of uit de WTRL-uitslag van de huidige ronde als die ontbreekt; dat getal staat schuin. Wijs een getal aan om de bron te zien. De opstelling telt niet mee. Een team zonder subteams, zoals ZRL C, is één blok van vijf. Je kiest daar een race van het team, en Racefit rekent met de route van die race. De kolom Dev staat er niet bij, en een captain kan er geen beschikbaarheid voor een renner aantikken: die geeft de renner zelf op.",
      "Racefit in de teamindeling is één W/kg per renner: hoe goed iemands vermogen past bij de route van die week. Hoe het getal is opgebouwd, staat hieronder bij Racefit.",
      "Het vermogen per renner in de teams en op de ladder (15 seconden tot 20 minuten, FTP en rennertype) komt uit intervals.icu. Koppel je intervals.icu, dan haalt {kort} het meteen op; daarna met de sync-knop op Teams en elke week vanzelf. Voor W/kg is je gewicht nodig: uit intervals.icu, en anders van je profiel. Kent geen van beide je gewicht, dan staat er op het dashboard en op de pagina van je team een melding die naar het veld op je profiel wijst. Ook met Bijhouden vanuit intervals.icu aan kun je het daar dan invullen; zet je later een gewicht in intervals.icu, dan neemt de sync dat over. Met Alles en Indoor bij het vermogen (op Teams, de teampagina, de teamindeling, de Club Ladder en de matchup van een ladderrace) kies je welke curve uit intervals.icu telt: Alles is elke rit, Indoor alleen ritten binnen, op de trainer en in Zwift, trainingen ook. Zo zie je het verschil tussen binnen en buiten. Wie de laatste 90 dagen niet binnen reed, heeft bij Indoor geen waarde; op de Club Ladder telt dan ZwiftRacing, dat toch al alleen Zwift-races telt. De keuze onthoudt {kort} voor alle pagina's. De indoorcurve komt mee met de volgende sync, dus na de sync-knop op Teams of de wekelijkse update.",
      "Op Club Ladder tik je een ladderteam aan voor zijn eigen pagina; ook via Teams kom je daar, want een ladderteam heeft geen losse teampagina. Bovenaan staat de ranking in zijn regio, van zeven plekken erboven tot drie eronder. Staat je team nog niet in de stand, dan zie je de hele ranking van de regio van je tegenstanders, om doorheen te scrollen. Volgens het race book daag je een ploeg uit tot zeven plekken hoger; bij die ploegen staat Advies. Bij een ploeg waartegen al een wedstrijd op de ladder staat, staat Gepland: dat opent het event van die wedstrijd. Ook een komende matchup waarvan het parcours nog niet vastligt heeft Advies; dat gaat naar het event, en alleen zonder event (zoals bij een nieuwe ploeg zonder plek in de stand) naar het advies op de teampagina. Ligt het parcours vast, dan vergelijkt de matchup op het event de ploegen. Captains zien onder Ranking de knop Uitdaging klaarzetten: {kort} haalt van ladder.cycleracing.club de captain van elke ploeg die je mag uitdagen, met zijn Discord-naam (zonder Discord-naam de vice-captain). Kies een of meer dagen en de tijd, vink de ploegen aan (een ploeg waartegen al een wedstrijd gepland staat, staat uit) en kopieer de titel en de tekst. Open Discord, maak in het race-organisation-kanaal van de Club Ladder een post en plak ze erin. Uitdagers zoeken doet hetzelfde voor de zeven ploegen onder je, die jou mogen uitdagen; de tekst vraagt dan om een uitdager. {kort} kan daar niet zelf posten: de Discord is van de Club Ladder.",
      "Elke wedstrijd van een {kort}-ladderteam op ladder.cycleracing.club komt vanzelf als Ladder race in de kalender, met route, rondes, powerups en links naar de wedstrijd op de ladder, het Zwift-event en de route op ZwiftInsider; een afgezegde wedstrijd verdwijnt weer. Bij Komende matchups tik je een wedstrijd aan, of Aanmelden en matchup, om naar dat event te gaan. Alles van één wedstrijd staat op het event: bovenaan Ben jij erbij?, daaronder de selectie of opstelling en dan de matchup. Bovenaan het event brengt de naam van je ladderteam je terug naar de teampagina; Ladder-site opent de wedstrijd op ladder.cycleracing.club. Een captain kiest op het event met Selectie wie er rijdt. In de lijst staat bij elk lid wat hij bij Ben jij erbij? koos, wie ja of misschien zei bovenaan. Geselecteerd telt als een ja op die race, net als een opstelling bij de ZRL. Staat er op de ladder zelf een opstelling, dan gaat die voor en heet het blok Opstelling. Onderaan de teampagina staan de teamresultaten, nieuwste bovenaan: de ladderpositie van nu, de uitslag van elke gereden wedstrijd (tegenstander, datum en score, eerst je eigen ploeg) en wat captains zelf toevoegden. Een wedstrijd met een event tik je aan voor de uitslag per renner op dat event. Wedstrijden van vóór 6 november 2026 hebben geen event; die openen de uitslag op ladder.cycleracing.club, met het pijltje erbij. Onder Beheer zetten captains de WhatsApp- en Discord-link en voegen ze een resultaat toe. Wie de captain op de ladder een startplek geeft, staat in de opstelling van het event en is opgegeven, zodat het schema met de race rekent. Renners zonder {kort}-account staan er met hun rosternaam. Een team dat een wedstrijd heeft of in de stand staat, telt als actief; staat het nergens meer, dan gaat het naar het archief.",
      "Favoriete parcoursen kiest het team uit alle Zwift-fietsroutes die volgens de ladder mogen: minstens 15 km met lead-in, in één of meer rondes, afgerond op 0,1 km zoals Zwift de afstand toont; event-only routes tellen mee. Een bovengrens in km is er niet: {kort} laat alleen parcoursen weg die volgens het racetijdmodel van de club langer dan 45 minuten duren, zoals Ven-Top, Road to Sky en Lutscher. Zo passen ook Montmartre Mixer en Watopia Figure 8. Per route staan de rondentallen die passen, met afstand en hoogtemeters. Het type (Vlak, Punch, Heuvels, Klim) is een eigen vuistregel: een klim van 3 km of 18 m/km is Klim, 1,5 km of 10 m/km Heuvels, 6 m/km, een steile korte klim of een bergop finish Punch. Leden met de rol teamcaptain zetten met de ster een route bij de favorieten of halen hem eruit; onder Alle ladderparcoursen zoek je op naam, type en wereld. Een klik op een route klapt het hoogteprofiel uit, over de lead-in en het kleinste rondental dat mag; klik je daarna nog eens op het blok, dan opent de route op ZwiftInsider.",
      "Advies vergelijkt je team met de gekozen tegenstander. Op het event van een ladderrace staat het als Parcoursadvies boven de matchup, zolang het parcours nog niet vastligt; daar zonder het overzicht per duur, want dat staat in de matchup. Aan jouw kant tellen de selectie van de matchup tegen die ploeg (of de opstelling van de ladder), of zonder selectie de renners die nu in het team zitten. Op de teampagina vinkt een captain onder Eigen selectie zelf aan met welke renners het advies rekent, in plaats van de beste vijf per parcours; Toepassen rekent opnieuw, Beste vijf zet het terug. Die keuze wordt niet bewaard en staat alleen in de link, dus je kunt er meerdere opstellingen mee proberen en hij blijft staan als je een andere tegenstander kiest. Aan de andere kant kiest {kort} vijf renners uit wie de laatste tien ladderraces voor de tegenstander reed, met de knoppen Overall, Sprint, Klim en Punch: zijn beste ploeg over alle ladderparcoursen, op 15 s en 1 minuut op het vlakke, op 5 en 20 minuten bergop, of op 1 en 5 minuten op korte steile stukken, met gewicht. Onder de knoppen staan die vijf, met in hoeveel van die tien races ze reden; met vijf of minder renners is er niets te kiezen en zie je één advies. Onder Renners van (de tegenstander) vink je zelf aan tegen wie het advies rekent, uit wie die tien races reed; Vijf per type zet het terug. Ook die keuze staat alleen in de link. Het vermogen per renner is het beste over 15 s, 1, 5 en 20 minuten. Van je eigen team komt het eerst uit intervals.icu (de curve over 90 dagen, gedeeld door het gewicht waarmee Zwift rekent; met Indoor alleen de ritten binnen), dan van ZwiftRacing over 90 dagen, dan het beste uit de bewaarde ladderraces. Van de tegenstander eerst ZwiftRacing, dan zijn ladderraces. Ontbreken de ZwiftRacing-waarden van een renner of zijn ze ouder dan een dag, dan haalt {kort} ze op nadat je het advies opent; ververs de pagina later voor de rest. {kort} vergelijkt renner tegen renner en niet het gemiddelde van een team: per duur zet het beide vijftallen op volgorde, onze beste tegen hun beste, nummer twee tegen nummer twee, tot en met vijf. Per paar staat het verschil in procenten, en het voordeel van die duur is de mediaan van die verschillen: het middelste paar. Zo bepaalt één renner die zijn paar ruim wint het voordeel niet, als de andere paren verliezen. Dat staat bovenaan per duur, met hoeveel paren je team wint (bijvoorbeeld 2/5) en de W/kg van elk paar (wij/zij); een duur telt pas vanaf drie paren. Daaronder staan onze vijf en hun vijf met naam in één tabel; tik op een duur om erop te sorteren, dan zie je wie die duur draagt. Heeft een kant minder renners met vermogen, dan vallen zijn ontbrekende plekken en hun zwakste weg. Wie van ons geen vermogen heeft, staat onder Zonder vermogen. Zonder selectie kiest {kort} per parcours onze vijf sterksten voor dat parcours; bij de route staat wie dat zijn. Groen is minstens 2% in het voordeel van je team, rood minstens 2% in het nadeel, grijs daartussen; zo kleuren ook de percenten bij de routes. Elke route weegt de duren naar wat hij vraagt, en het percentage bij een route is het voordeel op dat parcours. Elke klim telt bij de tijd die hij kost: een steil muurtje van een minuut bij 1 minuut, een klim van een kwartier bij 20 minuten; hoe meer hoogtemeters en hoe steiler, hoe zwaarder, want op een flauwe helling scheelt het wiel nog. Zonder bergop finish telt de sprint. Ook het gewicht telt mee: op het vlakke rijd je tegen de wind, en je luchtweerstand groeit veel minder hard dan je gewicht, dus bij gelijke W/kg is een zwaardere renner daar sterker; bergop scheelt het nog maar een paar procent. Per renner rekent {kort} zijn W/kg daarom per route om naar wat een renner van 75 kg op die hellingen nodig heeft om even hard te gaan, met de Zwift-fysica van de pacingplanner en in de groep, en zet de renners dan op volgorde. Dat geldt bergop en voor de sprint (15 s). Op de vlakke stukken van 1, 5 en 20 minuten telt gewone W/kg: in een groep met draft valt daar niemand weg, en het gewicht bepaalt alleen hoeveel moeite het kost. Het gewicht is wat Zwift gebruikt: uit de Zwift-uitslag van een ladderrace of een recente segmentpassage, de nieuwste; voor een {lid} zonder die twee het gewicht uit intervals.icu of van zijn profiel. Wie geen gewicht heeft, telt met het gemiddelde van zijn kant, en het telt pas mee als beide kanten het van minstens drie renners hebben. Bovenaan staat het gemiddelde gewicht van beide kanten, en bij een route staat Gewicht scheelt hier als het daar minstens 2% verschil maakt. Het overzicht per duur bovenaan blijft gewone W/kg. Daar komen de uitslagen per routetype van de laatste 90 dagen bij (wie won er vaker op zo'n parcours) en een kleine aftrek voor routes die de tegenstander zelf koos. Je ziet de drie beste routes met de redenen, en de beste favoriet als die er niet bij zit. Net als bij Favoriete parcoursen klapt een klik op een route het hoogteprofiel uit, en opent een tweede klik de route op ZwiftInsider.",
      "Op het event van een ladderrace staat Matchup: je team tegen de tegenstander, met per duur (15 s, 1, 5 en 20 minuten) de W/kg van beide teams en het verschil. Waar je team minstens 2% sterker is, staat het groen; binnen 2% heet het gelijk. Telt geeft aan hoe zwaar elke duur op dit parcours weegt, net als bij Advies, en de regel erboven telt dat op tot één voordeel voor dit parcours. Onder de duren staat het gemiddelde gewicht van beide kanten (vanaf drie renners met gewicht). Staat er telt mee, dan is het verschil per duur dat op dit parcours met gewicht, zoals bij Advies; de W/kg ernaast blijven gewone W/kg. Zonder bekend parcours telt gewicht niet mee. Zodra de renners zich op de ladder aanmelden, vergelijkt de matchup de vijf besten van wie zich aanmeldde (of, met startplekken, van de opstelling), met per renner zijn W/kg en ZRS. Dat vermogen komt voor je eigen team eerst uit intervals.icu (de curve over 90 dagen, met Indoor alleen de ritten binnen), net als bij Advies. Verder, en voor de tegenstander, is het het beste over 90 dagen van ZwiftRacing, zoals je het daar onder Power ziet; een renner zonder die waarden krijgt het beste uit zijn ladderraces, gemarkeerd met (ladder). Een ladderrace vraagt zelden het uiterste, dus die waarden liggen lager. Heeft je team zich nog niet aangemeld maar staat er een selectie, dan telt die. Met Overall, Sprint, Klim en Punch kies je welke vijf van de tegenstander meetellen, net als bij Advies: uit zijn aanmeldingen als dat er meer dan vijf zijn zonder startplek, anders uit wie de laatste tien ladderraces voor hem reed. Heeft de tegenstander zich aangemeld of opgesteld, dan staat zijn echte ploeg als eerste knop, Opstelling of Aangemeld. Bij die renners staat onder Races in hoeveel van die races ze reden. Tik op een kolomkop om de renners daarop te sorteren, nog een keer om de volgorde om te draaien. De kleur achter een waarde zegt waar de renner op die duur staat tussen alle renners van beide ploegen: hoe donkerder, hoe sterker; de lichtste krijgt geen kleur. Met Watt en W/kg boven de matchup kies je de eenheid: in watt is het W/kg maal het gewicht van elke renner, en wie geen gewicht heeft, staat er zonder waarde. Die keuze onthoudt {kort}, net als bij Teams; het verschil per duur blijft het voordeel op dit parcours. Heeft je team meer dan vijf renners met vermogen (aangemeld zonder startplek, of in de selectie), dan staat in de matchup Onze vijf: per vijftal wie er op de bank zit en de verwachte score tegen de vijf van de tegenstander, gerekend zoals het racebriefje. Elke regel is één ploeg. Het beste vijftal staat bovenaan met advies: wie daar onder Op de bank staat, valt af. Daaronder zie je wat het kost als je een ander op de bank zet, en onderaan staat wie je het minst kunt missen. Het rekent mee met de knop die je kiest (Overall, Sprint, Klim of Punch); zonder bekend parcours telt elke duur even zwaar. Wie geen vermogen heeft, telt niet mee en staat onder Zonder vermogen. Zonder aanmeldingen en selectie vergelijkt de matchup de teams uit hun ladderraces; daarvoor bewaart {kort} van een geplande wedstrijd de laatste acht gereden wedstrijden van je eigen ploeg en de laatste tien van de tegenstander. Ontbreken er nog renners van bewaarde wedstrijden, dan haalt {kort} die op als je het event opent; ververs de pagina even later voor de rest.",
      "Na de race staat op het event Uitslag: de score van beide ploegen, of je won, en de tien renners met hun plek, punten, tijd en gemiddelde W/kg, zoals de ladder ze geeft; de rijen van je eigen ploeg zijn gekleurd. Verwacht is de plek die de renner had moeten halen, gerekend zoals het racebriefje (vermogen uit de matchup gewogen naar het parcours, samen met de vELO1), maar alleen over wie er echt reed. Vermogen en vELO1 per renner zijn die van vóór de start: elke keer dat iemand vóór de start het event of het racebriefje opent, legt {kort} ze vast. Wie daar niet bij stond, zoals een wissel, krijgt die van nu, zonder deze race. Wie geen van beide heeft, krijgt geen verwachting en houdt in de rekensom zijn echte plek. Onder ± staat hoeveel plekken iemand beter (groen, +) of slechter (rood, −) finishte dan verwacht, en naast de uitslag de verwachte score met dezelfde renners. De uitslag komt van de ladder zodra de stand daar gesynct is; staan er nog geen renners, ververs dan even later.",
      "Bij een ladderrace staat bij Raceinfo ook de knop Racebriefing, met hetzelfde racebriefje als bij de ZRL: het profiel met powerups en fiets, de belangrijke punten per kilometer, het plan van de captain en de rollen, en Deel als plaatje. De telling is die van de ladder: 5 tegen 5, alleen de finish telt, de tien renners krijgen 10 tot 1 punt, en bij gelijke stand verliest de uitdager. Eén tegenstander inhalen is dus altijd 2 punten verschil, waar in de uitslag je ook rijdt. Onder Onthouden staat wie uitdaagt en de verwachte stand, met hoeveel plekken speling we hebben of hoeveel tegenstanders we moeten inhalen. Die verwachting zet de tien renners op volgorde van hun vermogen uit de matchup, gewogen naar het parcours en, als het in de matchup meetelt, met hun gewicht: per duur tegenover het gemiddelde van de tien, zodat een duur zonder waarde niet als zwak telt. Heeft minstens 70 % van de tien een vELO1 van ZwiftRacing (dezelfde als bij het teamprofiel), dan telt die even zwaar mee: vermogen zegt wat iemand kan trappen, vELO1 wat hij daar in races mee haalt. Samen voorspelden ze de uitslag van eerdere ladderraces beter dan elk apart. Een renner zonder vermogen en zonder vELO1 staat achteraan, zonder punten. Een kopman is er niet, want elke plek telt even zwaar voor de ploeg. Het rolvoorstel: wie in de voorste helft verwacht wordt, rijdt voorin en sprint om elke plek; wie achterin verwacht wordt, haakt aan en zit vóór een klim vooraan. Zijn er drie of meer van ons en zit er iemand achterin, dan rijdt de sterkste gaten dicht, want een ploeggenoot die bij de groep blijft, wint meer plekken dan het de sterkste kost. Bij elke renner staat welke tegenstander vlak voor hem verwacht wordt (pak) en wie vlak achter hem (houd achter je): daar zitten de 2 punten. De captain past de rollen aan. De momenten per kilometer gaan over de ploeg: vóór een klim gaan de aanhakers naar voren, op de klim lost niemand (en wie gaten dichtrijdt, haalt terug), en in de finale sprint iedereen, ook achterin, want van plek 9 naar 8 is evenveel waard als van 2 naar 1. Onder Volgen staan de tegenstanders die vlak voor of vlak achter een van ons verwacht worden, met hun W/kg op de duur die op dit parcours het zwaarst telt: daar wordt het verschil gemaakt; de sterkste die toch voor ons allemaal finisht, kost geen extra punten; op de racepagina staat tot de uitslag er is de hele verwachte uitslag, op de plek van de uitslag, met de verwachte score (eerst je eigen ploeg) naast de titel, groen als je ploeg op papier wint. Boven die tabel kies je welke duren je ziet (15 s, 1, 5 of 20 min, eerst de duur die op dit parcours het zwaarst telt) en of dat in W/kg of watt staat, met per duur kleur zoals op de Club Ladder: de hoogste waarde rood, de laagste groen; met een klik op een kolomkop sorteer je, nog een klik draait om. De punten blijven die van de verwachte volgorde. Het fietsadvies rekent met 95% van de 20 minuten van onze renners. Divisiegrenzen en segmentrecords horen bij de ZRL en staan er niet op.",
      "Tijdens een ladderrace staat bij Raceinfo en bij Jouw races op je dashboard de knop Live stand, van een kwartier voor tot drie uur na de start; ook in het streamcenter onder elke stream. Bij elke sprint, KOM en rondestreep zie je de volgorde van de tien renners met hun achterstand, en de score als de race daar zou eindigen. Bovenaan staat de laatste stand; daaronder de eerdere tussenstanden. Zodra renners binnen zijn, telt de finish. De stand ververst elke 15 seconden en komt van Zwift, binnen ongeveer een halve minuut na de doorkomst. Tussen twee punten in zie je de plekken in {m:live_race}. Na de race geldt de uitslag van de ladder op het event.",
      "In het {kort} teamprofiel op die pagina staan de renners van het team met ZRL-categorie, vELO1 (de legacy vELO van zwiftracing.app waar de ladder mee rekent: de hoogste over 30 dagen, of over 90 dagen als die er niet is), rennerstype, FTP en W/kg bij FTP en over 1, 5 en 20 minuten, met bovenaan de gemiddelden. Renners zonder {kort}-account staan er met hun rosternaam en geen account bij; van hen is alleen de vELO1 bekend. Tik op een kolomkop om daarop te sorteren; op een telefoon gaat dat met de knoppen boven de renners. Staat het team niet in de Ladderpuzzel, dan haal je een lid met het kruisje in het teamprofiel uit het team. Onderaan bij Renner aan de puzzel toevoegen kies je een lid of een rosternaam zonder account en zet je die bij de losse stukjes of meteen in een puzzelteam, ook als een lid zelf geen Ladder aanvinkte. Op de pagina van een ladderteam doe je hetzelfde onder het teamprofiel, en komt de renner meteen in dat team; een rosternaam die al in een ander ladderteam stond, verhuist mee. Onderaan bij Captains maak je een lid captain of co-captain van een ladderteam; staat hij nog niet in het team, dan komt hij erin. Het kruisje maakt hem weer gewoon lid; uit het team halen doe je in de puzzel, of bij een team buiten de puzzel in het teamprofiel.",
      "Onder het teamprofiel staat de Ladderpuzzel, met iedereen die op het profiel bij Interesses Ladder aanvinkt, in een ladderteam zit of aan de puzzel is toegevoegd. Elk ladderteam met een afgesproken band is een vak, van het sterkste team links naar het minst sterke rechts, en wie in geen van die teams zit, ligt eronder bij Losse stukjes. Per team toont een ladder van Diamond tot Copper hoeveel renners er op elke rank zitten. Een team beslaat volgens het race book hooguit 3 ranks; hoeveel renners er per rank zijn, maakt niet uit. Omlijnde ranks kunnen er nog bij zonder dat het team breder wordt. Beslaat een team meer ranks, dan staat het op Past niet en worden de hoogst gerankte renners rood: die scoren in een race 50%. Een renner zonder rank mag niet op het roster. Wie buiten de afgesproken band valt, krijgt een oranje rand (Past bijna). Alleen leden met de rol teamcaptain puzzelen mee; voor anderen is de puzzel alleen te bekijken. Zij slepen een stukje naar een ander team of kiezen het team in het stukje; een renner rijdt in één ladderteam, dus uit de andere teams in de puzzel gaat hij eruit. Ze zetten ook de rank per renner (de hoogste legacy-vELO-rank over 30 dagen van zwiftracing.app) en de band per team. Is de vELO1 van een renner bekend, dan staat die op zijn stukje en volgt zijn rank daaruit; een vastgezette rank blijft staan tot de vELO1 een hogere rank geeft, want volgens het race book zakt een rank tussen twee transferperiodes niet en telt stijgen meteen. Ze halen een team met het kruisje uit de puzzel of voegen er onderaan een toe. Bij Renner toevoegen zet je iemand op Zwift-ID bij de losse stukjes: met een {kort}-account als lid, zonder account met zijn rosternaam, zoals bij ZRL. Claimt hij die naam later, dan gaat zijn ladderteam mee naar zijn account. Doet iemand niet meer mee, dan haal je hem met Weghalen uit de puzzel; zijn eigen interesse op het profiel blijft staan. Zet je hem later weer in een team of voeg je hem opnieuw toe, dan doet hij weer mee.",
      "Vanaf seizoen 8 (eind december 2026) deelt de Club Ladder in op zMAP in plaats van ranks. Wie de puzzel mag indelen, ziet boven de puzzel de knoppen Nu en Seizoen 8. Bij Seizoen 8 staat op elk stukje de zMAP, en per team de spreiding (hoogste min laagste), de mediaan en tussen welke zMAP er nog iemand bij past. Een team mag hooguit 1,2 w/kg spreiding hebben; 5,8 of hoger telt daarbij als 5,8 en 2,5 of lager als 2,5. Is het meer, dan staat het team op Past niet: zo'n team gaat in seizoen 8 van de ladder tot het roster klopt. Elk stukje krijgt een kleur. Groen past. Rood valt buiten de grootste groep renners die binnen 1,2 past; dat zijn de renners die eruit moeten om het team te laten passen. Geel is een risico: de renner zit minder dan 0,09 w/kg van de rand van wat er nog past, zodat het team over de 1,2 kan gaan als zijn echte zMAP iets anders uitvalt. Tegen de grens van 5,8 of 2,5 is er geen risico, want verder telt niet. De ladder zet teams na de wissel op hun mediaan-zMAP, daarom staan de teams in deze stand van hoogste naar laagste mediaan. De zMAP komt van de Club Ladder zelf: de live-waarde op je profiel daar (If Reset Today), want die zet de ladder bij de wissel. In de tooltip staat ook de Spread Value waar de ladder nu mee rekent, als die anders is. {kort} haalt hem één keer per dag op, en bij Teams en resultaten ophalen. Heeft de ladder geen zMAP van een renner, dan staat er een schatting (schuin), zoals bij de ZRL-teamindeling: 0,99 keer je beste 5 minuten in W/kg over 90 dagen, per duur de hoogste van ZwiftRacing en intervals.icu, en zonder vermogen de zMAP uit de laatste WTRL-import. Gemiddeld zit de schatting zo'n 0,09 naast de echte zMAP. Geel blijft ook bij de zMAP van de ladder: die kan tot de wissel nog veranderen, en daarna telt de hoogste. Wie geen zMAP heeft, blijft grijs. Seizoen 8 is een concept: slepen of een team kiezen verandert daar alleen het concept, niet de echte teams in Nu. Wie je in het concept nog niet verplaatste, staat er in zijn huidige team. Opnieuw van Nu zet het hele concept terug op de indeling van nu. Weghalen, ranks, banden en teams toevoegen doe je in Nu.",
      "Een Flamme Rouge-tour (FRR) staat als één regel in de kalender, met een knop per etappe; die regel blijft staan tot de laatste etappe is gereden. Op de tour zie je alle etappes met hun tijdsloten, op een etappe de tijdsloten waarin je die etappe kunt rijden. Weet je al dat je meedoet, maar nog niet in welk slot, zeg dan ja op de tour zelf: dan zien de andere {leden} dat je meedoet, en staat elke etappe die nog komt in je schema, op de tijd van het eerste slot. Kies je op Zwift een slot, dan komt dat slot in je schema in de plaats van de etappe; bij nee of misschien op de tour gaan de etappes er weer uit. Je schrijft je in op Zwift. {kort} haalt de inschrijvingen daar om de paar uur op en zet je op ja voor het slot waarin je staat, met het slot in je schema; kies je op Zwift een ander slot, dan verhuizen je ja en het blok mee. Op de etappe zie je per slot welke {leden} rijden, en links naar het klassement, de truien en het reglement op de FRR-site en naar het Discord-kanaal van de tour.",
      "Bij de tour en bij elke etappe staan ook de {leden} in het algemeen klassement van FRR, per klasse, en onder Renners om in de gaten te houden de renners die in jouw klasse tot vijf plaatsen voor of achter je staan, of binnen een minuut eGAP. Bij elke renner staat in welk slot hij deze etappe rijdt; op de tour gaat dat over de eerstvolgende etappe. Met de ster volg je een renner, ook van buiten je klasse; met Volgen voeg je iemand toe met zijn Zwift-ID of ZwiftPower-link. Wie je volgt, ziet alleen jij. De eGAP is de achterstand op de leider van je klasse zoals FRR hem toont. Geeft FRR een renner een straf voor een upgrade, dan zit die in zijn eGAP en plaats, maar niet in zijn tourtijd; de straf staat er dan bij. Het klassement wordt ververst nadat een etappe is gereden, en telt alleen renners die de laatste etappe reden. Voor de eerste etappe is er nog geen klassement; dan zie je alleen je gevolgde renners. Je Zwift-ID moet op je profiel staan.",
      "Op de tour kies je bij {kort} in het klassement een etappe en zie je de stand na die etappe. Definitief is het klassement van de FRR-site; Voorlopig rekent {kort} zelf uit de finishtijden van Zwift, zoals hieronder beschreven, en is er meestal eerder. Heeft een etappe een van de twee nog niet, dan is die knop grijs. Volgen er van de laatste etappe nog tijdsloten, dan opent de lijst op de etappe ervoor. In het voorlopige klassement staat een {lid} zonder plaats als hij een etappe mist; renners die je zelf uit je klassement haalde, tellen er ook hier niet mee.",
      "Onder Voorlopig klassement staat je eigen FRR-klasse zoals {kort} hem zelf uitrekent, omdat FRR een etappe pas later verwerkt. De finishtijden komen per tijdslot uit Zwift en worden om de paar uur opgehaald. Per etappe en tijdslot zet de winnaar van je klasse de tijd, als hij elke etappe tot dan toe reed; iedereen daarachter verliest eGAP op hem, en het klassement telt dat over de etappes op. Reed de winnaar niet alles, dan krijgt de eerste renner die dat wel deed 1 seconde en rekent de rest vanaf hem. Een tijdrit gaat op individuele tijd: daar geldt hetzelfde over alle tijdsloten heen. Wie een etappe twee keer rijdt, telt met zijn eerste rit. Heeft FRR een etappe van een renner al verwerkt, dan neemt {kort} dat verlies over, met promoties en tijdstraffen erin. De eGAP is de achterstand op de leider van je klasse. Rechts staat het verschil met jou. Een straf die FRR al gaf, telt mee en staat erbij. Het is niet officieel: FRR kan tijden corrigeren, nieuwe straffen geven en renners naar een andere klasse zetten. Wie een etappe nog niet reed, staat apart onder Mist een etappe. Volgen er van een etappe nog tijdsloten, dan staat wie hem nog kan rijden onder Nog te rijden. Staat er een startgroep bij een renner, dan reed hij in een andere startgroep dan de rest van je klasse. Met het poppetje haal je een renner uit je klassement, bijvoorbeeld wie gepromoveerd is of in de verkeerde startgroep reed; hij zet dan ook geen tijd meer in zijn slot. Dat geldt alleen voor jou, en onder Verwijderd zet je hem terug.",
      "De Sunday Race Club (SRC) van MyWhoosh staat per zondag als één regel in de kalender, met daaronder de herenrace en de damesrace. De laatste zondag van de maand is de finale. Inschrijven doe je zelf op MyWhoosh, van maandag 09:00 tot donderdag 05:00 (Nederlandse zomertijd; in de winter een uur eerder): de knop staat op je race, samen met de starttijd per categorie en het weigh-in-venster. MyWhoosh deelt je categorie zelf in; die hoor je een dag voor de race.",
      "Voor een SRC-teamuitslag rijden 3 tot 5 renners uit dezelfde categorie onder dezelfde teamnaam; de beste drie tijden tellen. Je team ligt de hele maand vast, en voor de teamuitslag in de finale heb je in die maand twee afgeronde races nodig. Op een SRC-zondag in de kalender, of op Sunday Race Club (menu Club), klik je per zondag of je kunt. Deed je die maand nog niet mee, dan schrijft die klik je meteen in: heren of dames volgens je profiel, met je laatst gereden categorie. Race en categorie pas je aan op Sunday Race Club; daar kies je ook je team als er meer dan één is. Staat de race van die zondag al in de kalender, dan wordt dat meteen je antwoord op die race; anders gebeurt dat zodra MyWhoosh de race publiceert. Onder elk team zie je per zondag hoeveel renners er per categorie kunnen, en per renner hoeveel kwalificaties hij deze maand uitreed (finale ✓ vanaf twee). Rijd je niet onder een {kort}-teamnaam en heet je bij MyWhoosh anders dan in de app, dan koppelt een beheerder je één keer aan je naam in de uitslag; daarna tel je mee, ook voor de races van deze en vorige maand. Van team wisselen kan tot de eerste race van de maand. Met herinneringen aan krijg je een pushbericht op de avond voordat de inschrijving sluit (tenzij je zei dat je niet kunt), en tien minuten voor het weigh-in-venster als je in een categorie met weigh-in rijdt.",
      "ZRL- en Ladder-uitslagen komen waar het kan vanzelf binnen.",
      "Ontbreekt er iets, dan kan een beheerder het met de hand aanvullen.",
    ],
  },
  {
    id: "zwb-ds",
    icon: Smartphone,
    title: "{m:live_race}: live raceoverzicht",
    bullets: [
      "{m:live_race} is het raceoverzicht voor een tweede scherm tijdens een Zwift-race, bijvoorbeeld je telefoon naast Zwift op je tablet. Je hebt er geen Sauce of computer voor nodig.",
      "De knop {m:live_race} staat bij Raceinfo op de race en bij Jouw races op je dashboard, van een kwartier voor tot twee uur na de start. Hij verschijnt bij elke race in de kalender met een Zwift-event. Bij een ZRL-race en een ladderrace staat hij ook op de live stand, en op {m:live_race} staat een knop terug naar de stand.",
      "{m:live_race} opent in de Zwift-groep waarin jij staat, anders in de groep met de meeste {leden}. Met de knoppen bovenaan wissel je van groep.",
      "Bovenaan staat het hoogteprofiel van de hele race, met streepjes voor de sprints en KOM's en een stip per renner; de {leden} in clubkleur. Renners die dicht bij elkaar rijden, staan op een stapel, zodat je ziet hoe groot een groep is. Daaronder dezelfde weg uitvergroot, drie kilometer rond jou, of rond de kop als je zelf niet meerijdt. De stippen schuiven tussen twee standen door op hun laatste snelheid.",
      "Per {lid} zie je de plek in het veld, de achterstand op kop, W/kg nu en gemiddeld sinds de start, snelheid, cadans, draft en de helling waar hij of zij rijdt, en daaronder de kilometers die nog resten en de volgende sprint of KOM. {leden} die nog niet in beeld zijn, staan eronder.",
      "Onder Groepen staan de groepen van voor naar achter met hun achterstand, gemiddelde W/kg, snelheid, helling en de {leden} erin; open een groep om per renner W/kg nu, gemiddeld en snelheid te zien. Geeft Zwift geen gewicht, dan staat er watt in plaats van W/kg. Wie binnen is, staat onderaan.",
      "Zwift geeft maar een beperkt aantal standen per minuut, voor alle races samen. Een stand kan daarom een halve minuut oud zijn, en op een avond met veel races tegelijk ouder; tussendoor schat {m:live_race} de plek met de laatste snelheid. Renners die meer dan 5 seconden uit elkaar liggen, staan in een andere groep. Onder de titel staat hoe oud de stand is. Staat er Zwift remt af, dan haperde het bijwerken even.",
      "Hartslag toont {m:live_race} van niemand. Wat we opvragen en hoe lang we het bewaren, staat in de privacyverklaring.",
      "Zwift je op een computer, dan geeft Sauce for Zwift dezelfde informatie seconde voor seconde, met de renners om je heen.",
    ],
  },
  {
    id: "livestreamen",
    icon: Smartphone,
    title: "{m:livestream}: je race streamen op YouTube",
    bullets: [
      "Rijd je een race, dan kun je hem live uitzenden op je eigen YouTube-kanaal. Andere {leden} kijken mee op de race en naast de live stand.",
      "Eén keer instellen: zet livestreamen aan op je YouTube-kanaal. YouTube vraagt daarvoor je telefoonnummer, en de eerste keer duurt het tot 24 uur. Koppel daarna YouTube onder Profiel. Met Streamsleutel tonen zie je de server en de sleutel. Die vul je één keer in; ze blijven gelijk, ook als je opnieuw koppelt.",
      "Windows-pc of Mac: installeer OBS Studio (gratis). Kies bij Instellingen, Stream de dienst YouTube - RTMPS en vul de streamsleutel in; kies niet Account koppelen. Maak een scène met het Zwift-venster en je microfoon, en stel bij Sneltoetsen een toets in voor Start en Stop streamen: die werkt ook als Zwift op de voorgrond staat. Kies bij Uitvoer een hardware-encoder (NVENC, AMD of Apple), zodat Zwift niet hapert.",
      "iPad of iPhone: installeer een screencast-app, bijvoorbeeld Larix Screencaster, en vul de server en de sleutel in. Start de screencast voordat je Zwift opent. Loopt het niet soepel, sluit de iPad dan met een kabel aan op een Mac en neem hem op in OBS.",
      "Apple TV en Android worden niet ondersteund. Rijd je op een Apple TV, stream dan vanaf een pc, Mac of iPad.",
      "Op de race tik je op Stream klaarzetten. Dat kan als je bent aangemeld of in de opstelling staat, of als je captain of co-captain bent van het team van de race, ook als je zelf niet rijdt. Dat kan vanaf twee weken voor de start. De app maakt een openbare uitzending met de naam van de race, met een thumbnail in de clubkleuren en, als de route bekend is, het parcours met afstand en hoogtemeters. Klap Stijl open om te kiezen hoe overlay en thumbnail eruitzien: Tegels, Rugnummer, Zeefdruk of Strip, allemaal in de clubkleuren. Je ziet elke stijl meteen op je eigen stream. Bij Tegels en Zeefdruk kies je ook Donker of Licht. Bij Strip staat je eigen kopman op overlay en thumbnail; die maak je op je profiel onder Bewerken, bij Kopman (de link Kopman aanpassen brengt je erheen). Sla je hem daar op, dan gaan de thumbnails van je komende streams in Strip meteen opnieuw naar YouTube. Je volgende stream krijgt dezelfde stijl. Met Thumbnail vernieuwen maak je hem opnieuw; weigert YouTube hem, bevestig dan je telefoonnummer in YouTube Studio zodat eigen thumbnails aan staan. Start OBS of je screencast-app een paar minuten voor de start: YouTube gaat vanzelf live, en stopt vanzelf als jij stopt. Thumbnail, overlay en de beschrijving op YouTube zijn in het Engels, voor kijkers van buiten de club, met de starttijd in Nederlandse tijd (CET of CEST).",
      "Stream je al op je eigen manier op YouTube? Plak dan bij de race de link van je stream (bijvoorbeeld youtube.com/live/… of youtu.be/…) en tik op Koppelen. Daar hoef je YouTube niet voor te koppelen. De stream moet openbaar zijn, insluiten moet aan staan, en het moet een livestream zijn, geen gewone video. Een kanaallink werkt niet: kopieer de link van de stream zelf. Een gekoppelde stream staat in de speler, op de kalender en in het streamcenter, net als een klaargezette. De app zet er geen thumbnail op, en met Weghalen gaat hij alleen uit de app: op YouTube blijft hij staan. De overlay voor OBS kun je wel gebruiken.",
      "Streamt een ander lid, of een renner van een ander team? Plak de link van die stream bij de race onder Stream toevoegen. Dat kan elk lid, ook als je niet meerijdt, en hij staat dan ook in het streamcenter, waar je kiest bij welke race hij hoort. Op de stream staat de naam van het YouTube-kanaal. Zo'n stream geeft geen melding en krijgt geen overlay of thumbnail van de app. Wie hem toevoegde, kan hem weghalen, en dan gaat hij alleen uit de app. Je eigen stream zet je er los van klaar of koppel je zoals hierboven.",
      "Met microfoon: draag een headset, zodat Discord en de TTT-bot niet via je speakers in de stream komen. Zet geen muziek op de achtergrond: dan dempt of blokkeert YouTube de opname.",
      "Rijden er meer {leden} met een stream, dan kies je met de knoppen boven de speler wiens beeld je ziet. Je eigen stream haal je weg met Weghalen onder de speler. Vóór de start verdwijnt de uitzending dan ook van YouTube; daarna blijft de opname op je kanaal.",
      "Op de kalender staat bij een race met een stream de knop Live (of Stream vóór de start, Terugkijken erna). Is er die avond maar één stream, dan ga je naar de speler op de race. Zijn er meer, bijvoorbeeld van de teams in een ZRL-raceweek of van een paar Club Ladder-races op dezelfde avond, dan kom je in het streamcenter: daar zie je alle streams van die avond tegelijk. Heeft de race zelf meer streams, dan staat er Live · en het aantal. Dezelfde knop staat op de pagina van de raceweek. Onder elke stream staan de links van zijn race: Race, de Ladder-site of de live stand, Zwift, ZwiftPower en ZwiftRacing. Met TV zet je de streams schermvullend op zwart, met het label en de luidspreker op elke stream; het scherm blijft dan aan. Cast het tabblad naar je tv (in Chrome of Edge via Casten) of sluit je laptop aan met HDMI; het geluid van de stream die je kiest, gaat mee. Met Esc of het kruisje ga je terug. Op de computer starten ze vanzelf, zonder geluid. Tik op de luidspreker onder een stream om het geluid daar aan te zetten; bij de andere gaat het dan uit. Zet je het geluid in een speler zelf aan, dan gaan de andere ook stil. Op een telefoon start je elke stream zelf, zodat je niet al je mobiele data kwijt bent. Tik je daar op TV, dan starten ze allemaal zonder geluid: spiegel dan je scherm naar de tv met de knop van je telefoon. Op Android gaat het beeld vanzelf dwars; op een iPhone houd je hem zelf dwars, met de draaivergrendeling uit. Boven de streams staat per stream een knop: tik erop om hem uit beeld te halen of terug te zetten. Een stream uit beeld kost geen data. Met Groot staat één stream breed bovenaan en de rest klein eronder; tik bij een kleine stream op het pijltje om hem groot te zetten, dan krijgt hij ook het geluid. Je keuze blijft op dit apparaat bewaard voor die avond, ook in TV. Een stream die je later klaarzet, zie je als je de pagina opnieuw laadt. De streams lopen niet gelijk: elke stream heeft zijn eigen vertraging op YouTube.",
      "Heeft je tv een browser (zoals een Samsung- of LG-tv, of een Fire TV-stick), dan kan hij het streamcenter zelf tonen, zonder laptop of telefoon. Open in de browser van de tv het adres van de app met /tv erachter: daar staat een code van zes tekens en een QR-code. Scan de QR-code met je telefoon, of tik in het streamcenter op Tv koppelen en vul de code in, en tik op Koppelen. Gebruik je de app vanaf je beginscherm, tik de code dan in de app in: de camera opent de browser, en daar ben je misschien niet ingelogd. Daarna toont de tv elke keer de streams van die avond, zonder geluid, tot 4 uur 's nachts; een nieuwe stream verschijnt binnen een halve minuut. Met de pijltjes op de afstandsbediening geef je het geluid aan een andere stream. Zijn er geen streams, dan staat dat er. Je gekoppelde tv's staan op je profiel, waar je ze ook ontkoppelt; een tv die 90 dagen niet kijkt, wordt vanzelf ontkoppeld. Of je tv vier streams tegelijk vlot afspeelt, hangt van de tv af.",
      "Gaat de eerste stream van een race live, dan krijg je een melding, als Een race van {kort} gaat live op YouTube aan staat bij Meldingen op je profiel. Op je dashboard staat de race dan onder Overige events, en bij de speler staat een rode stip bij wie nu live is. YouTube wordt elke paar minuten nagekeken, dus de melding kan even op zich laten wachten.",
      `Onder je eigen stream staat de knop Overlay-link voor OBS. Kies bij Stream klaarzetten, of later naast die knop, hoe groot je Zwift-beeld in OBS is (de maat van je Zwift-venster); je volgende stream krijgt dezelfde. Het canvas volgt daaruit: zet in OBS bij Instellingen, Video de Basisresolutie op dat canvas en de Uitvoerresolutie op wat je naar YouTube stuurt, bijvoorbeeld 1920×1080. Voeg in OBS een Browser-bron toe met de overlay-link, met de breedte en hoogte van het canvas, en zet hem boven je Zwift-bron. De overlay is een kader in de kleuren van de club: bovenin het clublogo, de race en de sponsors, links de route. Eén sponsor kan altijd in beeld staan: zet op de sponsorpagina bij die sponsor Vast in overlay aan, de rest wisselt ernaast. Zet het Zwift-beeld in het gat rechtsonder, op ware grootte: klik met rechts op je Zwift-bron, kies Transformeren en dan Transformatie terugzetten, en daarna Transformatie bewerken en zet alleen de positie: ${ZWIFT_PLACES}. Rij je op een ultrawide scherm (21:9), kies dan je ultrawide maat: Zwift staat dan over de hele breedte, met de route en de stand in een balk eronder. Is je Zwift-beeld 1920×1120 (Zwift in een gemaximaliseerd venster op een 1920×1200-scherm), kies dan Bart's versie: het canvas is 2400×1350 en de balk boven is wat lager. Daarbij is er geen ruimte voor een webcam. Stream je ook met een webcam, zet dan Webcam aan: de overlay laat linksonder een gat vrij voor je webcambeeld (bij ultrawide links in de balk onder) en de stand toont dan hooguit 10 rijen, met de routenaam op één regel. Zet je webcambron in OBS onder de overlay en geef hem bij Transformatie bewerken deze maat en positie: ${WEBCAM_PLACES}. Het gat is 3:2, bij ultrawide 16:9; heeft je webcam een andere verhouding, snij hem dan bij met het filter Bijsnijden/Opvullen in plaats van hem uit te rekken. Bij een ZRL-race staat links de live teamstand, met je eigen ploeg gemarkeerd. Bij een ladderrace staan daar de score van beide ploegen en de tien renners op volgorde bij de laatste boog, met hun punten; je eigen ploeg gemarkeerd. Zet je daar liever het venster van Sauce voor de ladder neer, zet de stand dan uit. Met Live stand in de overlay zet je die aan of uit, ook tijdens het streamen; de overlay volgt binnen 15 seconden. Zet ?teams=8 achter de link voor minder ploegen. Had je al een overlay-link van een ZRL-race in OBS staan, dan blijft die werken, met de stand altijd aan.`,
      "Starten vanaf je telefoon, met OBS op een Windows-pc of Mac: installeer de hulp-app. Op Windows tik je op je profiel bij YouTube op Installeren op Windows en dubbelklik je op het bestand. Op een Mac open je Terminal en plak je: curl -fsSL https://raw.githubusercontent.com/stjinne89/zwb-platform/main/stream-hulp/installeren.sh | bash. Tik op je profiel op Hulp-app koppelen en plak de koppelcode als de installatie erom vraagt. Zet in OBS bij Extra, WebSocket Server-instellingen de server aan; de installatie vraagt het wachtwoord dat daar staat.",
      "Op racedag start je eerst OBS en dan de hulp-app, met Stream-hulp op je bureaublad, en laat je dat venster open. Bij je stream op de race staan dan OBS starten en OBS stoppen, met ernaast of OBS streamt. Staat er Hulp-app staat niet aan, start hem dan opnieuw. Een nieuwe koppelcode maakt de oude ongeldig: plak hem opnieuw bij de installatie. Op een iPad of iPhone kan dit niet; daar start je de screencast zelf.",
      "Wil je niet zelf op OBS starten tikken, zet dan bij je stream OBS vanzelf starten aan. De hulp-app start OBS dan op de geplande tijd van de uitzending, tien minuten voor de start van de race. Laat OBS open met je racescène klaar en de hulp-app aan. Staat je computer op dat moment uit of in slaap, en is de hulp-app meer dan een minuut te laat, dan start hij niet meer; start dan zelf. Haal je de stream weg of zet je de schakelaar uit, dan start hij ook niet. Stoppen doe je zelf, in OBS of met OBS stoppen. Had je de hulp-app al voor december 2026, installeer hem dan opnieuw: een oude versie kent OBS vanzelf starten niet.",
      "Vraagt de app je om YouTube opnieuw te koppelen, doe dat dan op je profiel. Je streamsleutel blijft hetzelfde. Verdwijnt je stream van de race, dan kon YouTube hem niet meer vinden of staat hij op privé; zet hem dan opnieuw klaar.",
    ],
  },
  {
    id: "rankings",
    icon: Trophy,
    title: "{kort} Rankings",
    bullets: [
      "Alle ritten tellen mee, of ze nu via Strava, intervals.icu of een import binnenkwamen. Een rit die twee keer binnenkwam telt één keer.",
      "Alle lijsten gaan over één week, van maandag tot en met zondag: Zitvleeskampioen (meeste uren), Kilometervreter, Klimmer van de week (hoogtemeters), Meest actief (ritten), Lange adem (langste rit in tijd), Buitenbeentje (buiten) en Binnenvetter (op de rollenbank); die twee kun je bekijken in kilometers of in uren.",
      "Verder: Metronoom (op hoeveel dagen je fietste), Clubmens (events waar je ja op zei, plus de dagen dat je live meereed via Samen fietsen) en Groeibriljant (hoeveel punten je {m:rennersniveau}-steen erbij kreeg sinds de steen van vorige week).",
      "Groeibriljant toont alleen leden die hun {m:rennersniveau}-steen delen. Verberg je je steen, dan sta je er niet in en zie je de lijst niet.",
      "Je ziet de top 3 en je eigen plek. Tik op een lijst voor de hele ranglijst.",
      "Elke lijst heeft een weekbadge. Wie na afloop van de week bovenaan staat, krijgt hem; staan er meer op de eerste plek, dan krijgen ze hem allemaal. Buitenbeentje telt in kilometers, Binnenvetter in uren.",
      "Een rit die later binnenkomt telt nog twee weken mee. Daarna ligt de weekbadge vast.",
      "De Groeibriljant-badge krijg je alleen als je je {m:rennersniveau}-steen deelt. Zet je het delen uit, dan verdwijnen je Groeibriljant-badges.",
    ],
  },
  {
    id: "badges",
    icon: Medal,
    title: "Badges en achievements",
    bullets: [
      "Weekbadges en milestonebadges komen uit je ritten: via Strava, intervals.icu of een import.",
      "Krijg je een melding over activiteitenrecht? Koppel Strava opnieuw en zet het vinkje voor activiteiten aan.",
      "Geen plek voor Strava? Laat je ritten binnenkomen via intervals.icu (zie Ritten via intervals.icu), of importeer op het dashboard je historie (activities.csv) of ritten met spoor (GPX of FIT).",
      "Het aantal Strava-koppelingen is beperkt. Ben je 90 dagen niet in de app geweest, dan vervalt je koppeling; twee weken vooraf krijg je een melding.",
      "Ontkoppel je Strava op je profiel, dan kies je zelf: Ritten bewaren laat je opgehaalde ritten, segmenttijden en fietsen in {kort} staan, Ritten wissen haalt ze weg. Er komt daarna niets nieuws meer binnen. Badges en {m:blokkenjacht} blijven altijd.",
      "Milestonebadges blijven altijd op je profiel staan.",
      "Klik op een badge om te zien welke drempel erbij hoort.",
    ],
  },
  {
    id: "cols",
    icon: Mountain,
    title: "Cols, segmenten en records",
    bullets: [
      "{kort} herkent cols en segmenten automatisch uit je Strava-ritten.",
      "Je recordtijd komt rechtstreeks van Strava; per segment zie je de {kort}-ranglijst.",
      "Nieuw record niet zichtbaar? Klik op {kort} Rankings op 'Badges herberekenen'. Recordtijden haalt de knop één keer per dag bij Strava op.",
    ],
  },
  {
    id: "onderhoud",
    icon: Wrench,
    title: "Mijn garage",
    bullets: [
      "Houd slijtbare onderdelen (ketting, cassette, banden, remblokken …) bij op basis van je Strava-kilometers.",
      "Kies per onderdeel een slijtage-range (enige, normale of hoge slijtage) of vul een eigen kilometerdrempel in.",
      "Je krijgt een melding zodra een onderdeel toe is aan vervanging; op het dashboard zie je wat bijna of over de drempel is.",
    ],
  },
  {
    id: "community",
    icon: Users,
    title: "Community, polls, media en ritverslagen",
    bullets: [
      "Met een poll vraag je de club snel om een keuze.",
      "Onder Media staan nieuws, mededelingen, video's en podcasts.",
      "Schrijf na een gereden event een ritverslag met vaste kopjes: voorbereiding, verloop, uitslag en leerpunten. Je hoeft niet alles in te vullen; je eigen uitslag staat er al bij als die bekend is.",
      "Anderen kunnen op je verslag reageren; met Deel stuur je het via WhatsApp door.",
    ],
  },
  {
    id: "zwbieb",
    icon: Lightbulb,
    title: "{m:bibliotheek}",
    bullets: [
      "{m:bibliotheek} (onder Club) is de bieb van de leden. Onder Kennis zie je per onderwerp wie er ervaring mee heeft, met hun tips. Onder Spullen zie je wie iets wil uitlenen, zoals een fietskoffer, momentsleutel, fietsendrager of camper.",
      "Onder Leeszaal staan alle artikelen uit de kennisbanken trainen, voeding en core & mobiliteit bij elkaar, per onderwerp, met een zoekveld. Onder een artikel staan clubleden die er ervaring mee hebben; bij een onderwerp onder Kennis staan de artikelen die erover gaan.",
      "Doe mee via Mijn {m:bibliotheek}: kies tot zes onderwerpen en tot vijftien spullen, met eventueel een korte toelichting. Daar stop je ook; je onderwerpen en spullen verdwijnen dan, je tips en gesprekken blijven.",
      "Staat jouw onderwerp of spul er niet tussen, typ het dan onder Ander onderwerp of Ander spul. De app laat eerst zien wat er al op lijkt. Je kunt er vijf per dag toevoegen. Kies geen onderwerp over je gezondheid: dat ziet de hele club.",
      "Vraag het aan opent een gesprek met dat lid, alleen voor jullie twee, ook om iets te lenen. Ophalen, terugbrengen en schade spreken jullie samen af. Je krijgt een melding bij een antwoord, en een icoon bovenin zolang er iets ongelezen is.",
      "Krijg je in een gesprek een antwoord dat de club ook moet weten, kies dan Bewaar als tip. De tip komt op naam van wie het schreef; die krijgt een melding en kan hem aanpassen of verwijderen. Je eigen berichten kun je niet als tip bewaren: dat beslist de ander.",
      "Een tip kan ook bij een event horen: onder Van leden op de eventpagina, samen met tips bij de cols op de route.",
      "Je tips pas je aan of verwijder je in de lijst of onder Mijn {m:bibliotheek}. Het bestuur kan een tip verbergen, en een onderwerp hernoemen of verbergen.",
    ],
  },
  {
    id: "training",
    icon: Bike,
    title: "Training en trainer-toegang",
    bullets: [
      "Koppel intervals.icu voor geplande workouts en trainingsbelasting.",
      "Je doeltype bepaalt of het schema naar één piekdag toewerkt of doorbouwt tot het eind.",
      "Vink bij je beschikbaarheid Kracht aan op de dagen dat je krachttraining doet. Het schema zet daar geen sleutelsessie (sweet spot, drempel, VO2max, anaeroob of sprint), en liefst ook niet de dag erna. Deed je gisteren of vandaag krachttraining, dan wordt een sleutelsessie van vandaag rustige duur. Krachttraining telt niet mee in je belasting.",
      "Je kiest zelf welke trainer jouw trainingsdata mag zien.",
      "AI maakt conceptschema's; de trainer keurt publicatie goed.",
      "Sla je een doel op, dan krijgt je trainer een melding dat er een concept gedraaid kan worden.",
      "In de coachchat vraag je waarom je schema eruitziet zoals het eruitziet, en wat je trainingsdata zeggen.",
      "Op zondagavond vanaf 18:00 opent je weekoverzicht: per scherm wat je die week deed (ritten, schema, belasting, vermogen, je {m:rennersniveau}-steen, teams, voeding en core, club), het oordeel van de coach, en als laatste je beschikbaarheid voor de week erna. Tik rechts voor verder, links voor terug, houd vast om te pauzeren. Wat je die week niet gebruikte, krijgt geen scherm. Reed je een ZRL-race met je team, dan toont het teamscherm je eigen race: je plek en punten tegenover de verwachting op je ZRS, je deel van de ploegpunten en waar je het meeste won of verloor; in een ploegentijdrit je W/kg naast de ploeg en of je bij de ploeg finishte. Daaronder de plaats van je ploeg.",
      "Op de laatste pagina van het weekoverzicht schuif je per dag je tijd; je ziet erbij voor welke events je al beschikbaar, opgesteld of aangemeld bent, en waar een event meer tijd vraagt dan je opgaf. Opslaan werkt je schema bij, net als op de schemapagina.",
      "Het oordeel in het weekoverzicht schrijft de AI-coach als je {beter} voor je training gebruikt; anders is het een korte samenvatting uit vaste regels. De pop-up komt vanzelf tot en met woensdag; op het dashboard staat de hele week een ingang naar het overzicht van de laatst afgesloten week.",
      "Je trainer ziet bij een gereden training suggesties uit de uitvoering, en onder Races de tips uit je Zwift-races; hij beslist zelf wat hij je als feedback stuurt.",
    ],
  },
  {
    id: "zwbgame",
    icon: Bike,
    title: "{m:managerspel}: Zwift-koers, jouw tactiek",
    bullets: [
      "Speel via Club → {m:managerspel} een Zwift-race tegen clubgenoten, op echte Zwift-routes van 15 tot 25 km: Flat Route, Hilly Route, Cobbled Climbs, Greater London Loop, Tempus Fugit, Innsbruckring en Glasgow Crit Circuit, met hun eigen ronden, sprints en KOM's. Een route staat er pas als het hoogteprofiel in de routebibliotheek zit. Een race van 30 tot 40 minuten speelt in ongeveer zes minuten: de tijd loopt versneld. Waar de koers beslist wordt, loopt hij langzamer, zodat je kunt kiezen: bij de start, een aanval in de buurt, een gat dat valt, de voet en de top van een klim, een sprint of KOM, en de laatste kilometer. Een gouden label naast de klok zegt welk moment het is.",
      "Club Ladder: jouw ploeg van vijf tegen een andere clubploeg van vijf, zoals op ladder.cycleracing.club. De finishplekken 1 tot en met 10 krijgen 10, 9, 8 … 1 punt; de ploeg met de meeste punten wint. Jij bent altijd de uitdager, dus een gelijke stand is verlies. Je daagt een ploeg uit tot zeven plekken boven je. Win je, dan neem je hun plek in en schuift iedereen daartussen één plek omlaag. Rij je in een {kort}-ladderteam, dan rijden je herkenbare teamgenoten mee; open plekken gaan naar clubgenoten van jouw niveau. De tegenstanders zijn negen clubploegen rond jouw niveau, de zwakste onderaan. De ladder bewaart je browser.",
      "ZRL: jouw ploeg tegen vijf clubploegen van gelijke sterkte, volgens de WTRL-regels. Staat er een {kort}-ZRL-race met route in de clubkalender, dan staat die route bovenaan: zo oefen je de race van de week. Rij je in een ZRL-team, dan rijden je herkenbare teamgenoten mee (bij B1 of B2 dat subteam). Kies het format. Puntenrace: FAL (eerste over de streep van een sprint of KOM: evenveel punten als starters, dan één minder per plek), FTS (de tien snelste tijden over een segment: 15, 12, 10, 8, 6, 5, 4, 3, 2, 1), finish (evenveel punten als starters, aflopend) en podium (10, 8, 6, 4, 2). Race of Truth: dezelfde punten, zonder slipstream. Scratch: alleen finish en podium. Ploegentijdrit: alleen het wiel van je eigen ploeg, de tijd van je vierde renner telt, met minder dan vier binnen heeft je ploeg geen uitslag. De ploeg met de meeste punten (of de snelste tijd) krijgt evenveel leaguepunten als er ploegen zijn, dan één minder per plek.",
      "FRR-tour: vier etappes na elkaar met hetzelfde veld van 24 renners rond jouw niveau: een vlakke rit, een heuvelrit, een tijdrit en een slotrit. De tijdrit is zoals op Zwift: iedereen start tegelijk, zonder slipstream en zonder powerups. Het klassement (geel) telt je tijdverlies op de winnaar per etappe op; alleen wie elke etappe uitrijdt, staat erin. Finishpunten per etappe: 25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, daarna 1 punt; in de tijdrit dubbel. Sprints en klimmen scoren alleen op de snelste tijd over het segment (geen punten voor wie eerst boven is), met dezelfde schaal voor de beste vijftien: een klim maal zijn moeilijkheid (1 tot 5, naar de hoogtemeters), sprints in een vlakke rit maal 1,3. Groen gaat naar de meeste sprintpunten, de bolletjes naar de meeste klimpunten, blauw naar alle punten samen. Kom je meer dan 20% na de winnaar binnen, dan kost de bezemwagen je 20 punten op het totaal. Je tour blijft in je browser tot je hem stopt of uitrijdt.",
      "Vrije race: jij tegen maximaal 23 clubgenoten rond jouw niveau, zoals een Zwift-categorie. Bij een klein roster vullen fictieve gasten het veld aan.",
      "Je rijdt in een van vier standen: Sparen (1), Meerijden (2), Naar voren (3) of Aanvallen (4); ook met pijltje omhoog en omlaag. Meerijden houdt je in het wiel en volgt het tempo van de groep, maar geen aanval. Gaat er iemand weg, dan wordt de knop Volg (ook met 2): daarmee ga je mee in het wiel van de aanvaller. Doe je niets, dan valt er een gat. Over de top van een klim neemt Meerijden even gas terug; wie dan geen gat wil, kiest Naar voren. Valt er een gat van meer dan zo'n 20 meter, dan rijd je je eigen tempo tot je zelf iets doet. Sparen trapt niet meer dan nodig en nooit boven je drempel. Naar voren rijdt op je drempel in de wind, en met een groep achter je iets harder (een beurt op kop). Aanvallen gaat er ver boven en wordt in de laatste 400 meter Sprinten. Tik op een renner in het koersoverzicht om diens wiel te volgen.",
      "Zoals in Zwift sinds Pack Dynamics 4: in het wiel heb je minder luchtweerstand, en hoe verder achter in een rij, hoe meer (als tweede ongeveer een kwart, als vierde ruim een derde). De slipstream reikt achter een groep verder dan achter één renner. Op het vlak scheelt dat veel, op een steile klim bijna niets; daar telt vermogen per kilo. Naast de renner op kop zit je zelf in de wind, dus voorbijgaan kost echt vermogen. Een groep rijdt alleen hard als renners om de beurt op kop gaan. De start gaat hard: wie dan spaart, mist de kopgroep. Op een steile afdaling brengt Sparen je in supertuck, maar alleen buiten het wiel.",
      "W′ is je reserve boven je drempel: aanvallen, gaten dichtrijden en sprinten kosten W′. Onder je drempel vult hij weer, langzaam. Is hij leeg, dan kom je niet meer boven je drempel en zet het spel je terug op Meerijden. Frisheid daalt met elke lucifer die je afsteekt en met lang hard rijden; minder frisheid kost drempel en sprint voor de rest van de race. In het wiel sparen houdt je fris voor de finale.",
      "Powerups krijg je onder een sprint- of KOM-boog en op de rondestreep, één tegelijk. Gebruik ze met de spatiebalk, net als in Zwift. Veer maakt je 30 seconden lichter (klimmen), Aerohelm geeft 15 seconden minder luchtweerstand (sprint, aanval), Draft boost geeft 40 seconden meer slipstream (alleen in het wiel). Burrito: 20 seconden krijgt niemand achter je slipstream (wegrijden op het vlak). Spook: 15 seconden ziet niemand je aanval, niet in de laatste 400 meter. Aambeeld: 15 seconden zwaarder, alleen in een afdaling (met supertuck). Stoomwals: 30 seconden rol je over onverhard als over asfalt. Het aambeeld krijg je alleen op een route met een echte afdaling, de stoomwals alleen op een route met onverhard.",
      "Onverhard, gravel en kasseien staan als bruine strook in het hoogteprofiel en op de weg. Een racefiets rolt daar veel trager, zoals in Zwift: het werkt als een korte klim. Zit vooraan als het onverhard begint; wie aanvalt, doet dat daar.",
      "Ploegorders in de ladder en de ZRL (5, 6, 7, 8): Vrij rijden laat je ploeggenoten hun eigen koers rijden. Breng me terug laat een ploeggenoot met de meeste reserve op je wachten en je terugslepen naar de groep. Lead-out laat een ploeggenoot in de laatste kilometer de sprint voor je aantrekken. Pak de punten (alleen in een ZRL-puntenrace en Race of Truth) stuurt je snelste ploeggenoot op de FAL- en FTS-punten af; de tegenstanders doen dat altijd. Maak het hard (9): je ploeggenoten in jouw groep rijden tempo op kop, om sprinters te lossen. Niet meewerken (0): zit jij voor, dan rijden je ploeggenoten in de groep erachter niet mee op kop en halen ze je dus niet terug. Ga mee (G): je ploeggenoten springen meteen mee met elke aanval van een andere ploeg. Om beurten aanvallen (O): wordt jouw aanval teruggehaald, dan valt een uitgeruste ploeggenoot meteen aan, zodat de rest opnieuw moet jagen. Bij de lead-out rijdt in de laatste 800 meter een tweede ploeggenoot vooruit, als springplank. De andere ploegen rijden per race een eigen plan (hard maken, meegaan of om beurten aanvallen) en zetten altijd een lead-out op. In een ploegentijdrit kies je Korte beurten (5, snel maar zwaar), Lange beurten (6, rustiger maar trager) of Wacht op de vierde (7: wie op kop rijdt, neemt gas terug als de vierde renner meer dan 10 meter achter ligt). De tussenstand van de ploegen staat bovenin, ook per groep.",
      "In de tijdrit en de Race of Truth is er geen wiel: Meerijden is je eigen tijdrittempo. Met de knoppen min en plus (of de toetsen - en +) zet je dat tempo in stappen van 3% tussen 91% en 103% van je drempel. Wie te hard begint, heeft aan het eind geen W′ meer.",
      "In de koerslijst laat een vlam zien wie nu aanvalt (hard en uit het wiel), en een icoon het rennerstype: bliksem voor een sprinter, berg voor een klimmer, pijl omhoog voor een puncher, meter voor een diesel, fiets voor een allrounder. Een aanval vanuit het wiel zien anderen pas als de aanvaller eruit komt: dat is de slingshot.",
      "Na de finish staat het koersverloop per kilometer: in welke groep je zat (goud is de kopgroep), hoeveel W′ je over had, en hoe lang je in de wind reed. Erboven staan je aanvallen en powerups, en rood waar je W′ leeg was of waar je gelost werd. Daaronder dezelfde momenten als lijst. Zo zie je waar de koers voor jou beslist werd.",
      "Oefenen: zeven korte koersen met elk één doel. Eerste selectie (haal de kopgroep na de start), Over de top (blijf bij de groep over drie korte klimmen), Slingshot (win de sprint uit het wiel), Overbruggen (sluit aan bij een groep van vijf, met een afdaling ertussen), Wegrijden (win na het onverhard), Puntenjacht (kom als eerste over twee van de drie bogen) en Ploegentijdrit (je vierde renner is sneller dan die van een ploeg net boven jullie niveau; dat lukt alleen met beurten op kop). Een oefening wordt niet bewaard of hervat; je browser onthoudt alleen welke je haalde.",
      "Iedere renner heeft per race een dagvorm tussen -6% en +6%; die van jezelf zie je onder de bediening. Bots rijden per race met een eigen karakter: hoe aanvallend ze zijn en hoe ver van de streep ze hun finale inzetten. Ze vallen aan waar koersen breken: over de top van een klim, onderaan een afdaling, op onverhard, vlak nadat een aanval is teruggehaald, en vaker als de koers al lang hard ging.",
      "Je kwaliteiten komen automatisch uit het platform: de Intervals-vermogenscurve als je die hebt gekoppeld, anders FTP en gewicht uit je profiel. Vlak volgt je FTP in watts, klimmen je watts per kilo en sprint je 15-secondenvermogen. In de race rekent iedereen met hetzelfde referentielichaam, dus de game laat geen echte watts zien. Zonder FTP of gewicht rijd je met een basisprofiel van 100. Rosterleden zonder account rijden altijd met een basisprofiel.",
      "Via Spelinstellingen kun je herkenbare deelname uitschakelen; dan rijd je niet mee in het peloton of de ploeg van anderen. Kloppen je platformgegevens niet, sla dan een eigen spelprofiel op. Eigen meting vraagt FTP en gewicht; sprint- en korte vermogens zijn optioneel. Met Platformgegevens gebruiken zet je dat terug.",
      "Een Intervals-spelprofiel gebruikt een 90-dagencurve, met alleen meetpunten waarvan de activiteit een bevestigde toegestane bron heeft. Vul je gewicht zelf in. Een geschikt 20-minutenpunt is nodig; de game schat FTP als 95% daarvan. Onbekende bronnen en Strava-data worden uitgesloten. Bijwerken kan maximaal drie keer per uur. Een eigen spelprofiel vervalt na 30 dagen; daarna gelden weer je platformgegevens. Herkenbare deelname wijzigen wist ook je eigen spelprofiel.",
      "Pauzeer met de pauzeknop, Esc of P. Een verborgen tabblad pauzeert automatisch. Hervatten controleert het ledenroster opnieuw; afgemelde leden worden gasten en ingetrokken of gewijzigde sportprofielen worden basisrenners. Per browser en account blijft één race maximaal zeven dagen hervatbaar. Een nieuwe race vervangt de vorige. Uitslagen en ladder zijn alleen lokaal; uitslagen wis je bij Jouw laatste koersen.",
      "Draai je telefoon liggend: tijdens de race vult het spel dan het hele scherm, met de standen onder je rechterduim, powerup en ploegorders links en het hoogteprofiel rechtsboven. Tik op een groep in de groepenbalk om die groep in beeld te zien; tik op je eigen groep om weer jezelf te volgen. Met de knop voor volledig scherm verdwijnt ook de adresbalk; op telefoons die het toestaan draait het beeld mee. 3D · zuinig verlaagt de grafische belasting. Zonder WebGL blijven koersoverzicht en bediening bruikbaar. Bij een geblokkeerde browseropslag kun je wel spelen, maar niet betrouwbaar bewaren.",
      "Beheerders kunnen ongeclaimde rosterleden uitsluiten of weer toevoegen via /zwbgame/beheer. Er is nog geen multiplayer of gedeeld klassement.",
    ],
  },
  {
    id: "clubkampioenschap",
    icon: Medal,
    title: "{m:clubkampioenschap}",
    bullets: [
      "Eén avond met twee races: een korte scratch en een langere puntenrace. Je rijdt in een van vier pennen: A, B of C volgens je pacing category in Zwift, of de damespen. Je schrijft je in bij het Zwift-event zelf.",
      "Leden en de renners uit het clubroster tellen mee. Zet als lid je Zwift-ID in je profiel, anders kom je niet op de startlijst. Gasten mogen meerijden; ze vallen uit de uitslag voordat de punten verdeeld worden, dus ze schuiven niemand op.",
      "Scratch: de winnaar van je pen krijgt 40 punten, daarna telkens 2 minder; elke finisher krijgt minstens 1 punt. Puntenrace: per tussensprint 10 tot 1 punt voor de eerste tien, op de finish 20 tot 1 voor de eerste twintig. Rijd je alleen de puntenrace, dan tellen die punten niet.",
      "Je eindstand is de som van beide races. Bij een gelijke stand beslist de puntenrace, daarna wie vaker won en dan de beste klasseringen.",
      "Tussensprints: net als bij de ZRL telt elke doorkomst van een segment op de route, sprint of KOM, ook bij elke ronde opnieuw. Beheer kan doorkomsten uitzetten. Wie eerst over de streep komt in jouw pen, krijgt de punten; na je eigen finish telt niets meer.",
      "Tijdens de races staat bovenaan de pagina een live stand per pen, elke 15 seconden bijgewerkt. Met de Sauce-mod zie je je pen ook in Zwift. Na de race zet beheer de uitslag uit Zwift erin; die telt dezelfde tussensprints.",
      "Belofte: per pen een prijs voor de best geklasseerde development-renner. In A, B en C ben je dat als je zFTP én zMAP onder het WTRL Dev-plafond van je pen blijven. In de damespen is het de beste renster met Zwift-categorie C of lager.",
      "Je zFTP en zMAP komen uit WTRL als je ZRL rijdt. Anders vul je ze zelf in op de kampioenschapspagina (W/kg, zoals Zwift ze in je profiel toont). Vóór de race zet beheer alle waarden vast; wat daarna verandert, telt niet meer. Andere leden zien alleen of je development bent, niet je waarden.",
      "Beheer zet het kampioenschap op onder Beheer → {m:omnium}: een seizoen van de soort {m:clubkampioenschap}, een editie met de Zwift-event-ID's, per Zwift-subgroep de pen, en dan de startlijst en de uitslag ophalen. Een pen kiest beheer altijd zelf, omdat de damespen in Zwift ook A kan heten. Onder Development haal je de waarden op en zet je ze vast; onder Prijzen maak je per pen een prijs van de soort Belofte.",
    ],
  },
  {
    id: "voorzpwelbokaal",
    icon: Trophy,
    title: "{m:voorspelspel}: wedden op het veldrijden",
    bullets: [
      "Via Club → {m:voorspelspel} zet je {ballen} in op de elitewedstrijden van dames en heren in het veldrijden. Tik op Meedoen; je begint het seizoen met 10 {ballen}.",
      "Op het bord staan per renner drie quoteringen: wint, podium (top 3) en top 10. Daaronder staan twee duels: wie van de twee eindigt hoger. Tik een quotering aan, kies met + en − hoeveel ballen erop gaan en tik Op de lei zetten. Een raak briefje betaalt inzet × quotering terug op je saldo; die winst kun je weer inzetten.",
      "Per wedstrijd zet je hoogstens 5 ballen in, dames en heren apart, ook als je saldo groter is. Met 10 ballen speel je dus beide wedstrijden voluit; staat je saldo lager, dan kies je.",
      "Je kunt inzetten en intrekken tot de start van die wedstrijd. Je quotering ligt vast op het moment dat je inzet, ook als het bord daarna nog verandert.",
      "De quotering komt uit de veldritrating van CyclingFlash. Elke renner krijgt een kracht e^(rating ÷ 35); de kans om te winnen is zijn kracht gedeeld door de som van alle krachten op de startlijst. Podium en top 10 komen uit 20.000 gesimuleerde koersen met dezelfde krachten, een duel is kracht A ÷ (kracht A + kracht B). De quotering is 1 ÷ kans, naar beneden afgerond op de ladder van een gokkantoor (1,05 · 1,10 · … · 33 · 50). Onder 1,05 staat er een streepje, boven 50 wordt het 50. Renners zonder rating rekenen met 600.",
      "Per wedstrijd is er een bonusvraag met vaste antwoorden. Antwoorden kost niets; een goed antwoord levert 1 {bal} op. Het platform kijkt hem na uit de uitslag.",
      "Niet gestart: je inzet komt terug. Opgegeven telt als niet gefinisht. In een duel waarin geen van beiden finisht, krijg je je inzet terug. Gaat een wedstrijd niet door, dan krijgt iedereen zijn inzet terug.",
      "Briefjes toont al je inzetten van dit seizoen met wat ze opleverden. Op de lei staat iedereen die meedoet, met saldo. Na de laatste wedstrijd van het seizoen wint het hoogste saldo. Sta je op nul, dan kom je terug via de bonusvragen.",
      "Met Stoppen onder je briefjes wis je je deelname van dit seizoen, met al je inzetten en antwoorden.",
      "Beheerders zetten wedstrijden op het bord via /voorzpwelbokaal/beheer: ratings ophalen, met Seizoenskalender alle komende wedstrijden van Wereldbeker, Superprestige, HG Cross en de kampioenschappen (BK, NK, EK, WK) in de lijst zetten of een losse eventlink van CyclingFlash toevoegen, de startlijst ophalen (dat zet ook de echte starttijd) en na de koers de uitslag ophalen en afrekenen. Weigert CyclingFlash de server, plak dan de paginabron.",
    ],
  },
];

// Volledige wegwijzer: wat doet elke pagina/sectie van de app.
export const OVERVIEW: { href: string; name: string; text: string }[] = [
  { href: "/dashboard", name: "Dashboard", text: "Je startscherm: je training, je fitheid, je events, de uitslagen van de afgelopen week (ZRL en Club Ladder per team, en bij andere races de beste plek van onze leden per categorie) en daarna de rest van de club. Hier koppel en synchroniseer je ook je ritten, of importeer je ze (CSV/GPX)." },
  { href: "/kalender", name: "Kalender", text: "Alle events: groepsritten, ZRL, Ladder en socials. RSVP met Ja of Misschien, en filter met Voor mij op wat bij je past, of per label op soort event of programma." },
  { href: "/samen-fietsen", name: "Samen fietsen", text: "Live kaart van wie er nu rijdt, met livechat. Tracking stel je in via je Garmin of Wahoo." },
  { href: "/teams", name: "Teams", text: "Teams, rosters en ZRL-/Ladder-standen, inclusief de TTT-planner." },
  { href: "/src", name: "Sunday Race Club", text: "Je SRC-team per maand en per zondag wie er kan, per categorie." },
  { href: "/clubkampioenschap", name: "{m:clubkampioenschap}", text: "Scratch en puntenrace voor leden in vier pennen: het programma, de startlijst en de stand per pen." },
  { href: "/leden", name: "Leden", text: "Ledenlijst met categorie en badges; filter op regio of categorie." },
  { href: "/stats/rankings", name: "{kort} Rankings", text: "De ranglijsten van deze en vorige week, de Hall of fame en het herberekenen van badges." },
  { href: "/zwbeter-worden", name: "{m:training}", text: "Schema's, AI-coach, je {advies}, belasting en de koppelingen." },
  { href: "/zwbeter-worden/vermogen", name: "Mijn vermogen", text: "Je powercurve en de vergelijking met de club." },
  { href: "/zwbeter-worden/racen", name: "{beter} racen", text: "Je gereden Zwift-races (ZRL, FRR, andere Zwift-races, ook buiten de kalender, of via een geplakte link): tips, de ploeg of je eigen race, en je rit uit intervals.icu. Onder Racetips: tips van leden over racen in Zwift en buiten. Onder Kennisbank: tactiek in een Zwift-race, met bronnen." },
  { href: "/zwbeter-worden/materiaal", name: "{beter} materiaal", text: "Kennisbank over materiaal en kleine winsten, met een rekenaar wat een verandering je oplevert, en je houding meten met de camera (bèta)." },
  { href: "/mijn-garage", name: "Mijn garage", text: "Je fietsen en de slijtage van hun onderdelen, met een melding zodra er iets toe is aan vervanging. Per fiets ook je wielen en banden, voor de bandendruk op Vandaag." },
  { href: "/profiel/cols", name: "Cols & segmenten", text: "Welke cols en segmenten je deed, met je PR en de {kort}-ranglijst." },
  { href: "/ritverslagen", name: "Ritverslagen", text: "Schrijf een verslag bij een gereden event; anderen reageren." },
  { href: "/community", name: "Community", text: "Mededelingen en clubnieuws." },
  { href: "/polls", name: "Polls", text: "Snelle stemmingen vanuit de club." },
  { href: "/uitdaging", name: "{m:uitdaging}", text: "De goededoelenrit van de club: zet je doel, je sponsordoel en wat je al hebt opgehaald, en zie het totaal van de ploeg. Na de rit vul je in hoe vaak je boven kwam." },
  { href: "/qa", name: "Q&A", text: "Je vraag over de app, met het antwoord van het bestuur." },
  { href: "/updates", name: "App-updates", text: "Elke donderdag kort wat er nieuw is in de app en wat er opgelost is. Na 17:00 zie je de samenvatting één keer als pop-up." },
  { href: "/media", name: "Media", text: "Nieuws, nieuwsbrieven, podcasts, video's en Instagram." },
  { href: "/stats", name: "Stats", text: "Club: de cijfers en ranglijst van alle leden. Ik: je eigen ritten, vermogen en records." },
  { href: "/sponsors", name: "Sponsors", text: "Onze sponsoren en ledenvoordeel." },
  { href: "/clubverhaal", name: "Clubverhaal", text: "Je anekdotes en verhalen met foto's voor het verhaal van {kort}." },
  { href: "/zwbekers", name: "{m:bekers}", text: "De prijzenkast van de club: per jaar een kast met bekers voor prestaties die aandacht verdienen." },
  { href: "/voorzpwelbokaal", name: "{m:voorspelspel}", text: "Wedden met {ballen} op het veldrijden: het bord, je briefjes en de lei." },
  { href: "/profiel?weergave=bewerken", name: "Profiel", text: "Je gegevens, zichtbaarheid, je fietsen, koppelingen (Strava/intervals) en account." },
];

export const GARMIN_LIVETRACK_STEPS = [
  "Maak op Samen fietsen je persoonlijke adres en kopieer het. Het wordt één keer getoond.",
  "Zet je Edge aan, open Garmin Connect en wacht tot de Edge verbonden is.",
  "Ga naar Veiligheid en tracking → LiveTrack → Deelinstellingen → Ontvangers.",
  "Maak daar een nieuw contact aan met het adres. Een contact in je telefoon is niet nodig.",
  "Start een LiveTrack-sessie en kijk bij Sessiedetails of het adres als ontvanger staat. Je verschijnt binnen een paar minuten op de kaart.",
  "Zet Automatisch starten aan, dan start LiveTrack voortaan bij elke rit vanzelf.",
];

export const WAHOO_LIVETRACK_STEPS = [
  "Open de ELEMNT-app, ga naar Live Track en kopieer je vaste link (wahooligan.com/users/live/…).",
  "Plak de link op Samen fietsen bij Wahoo en klik Koppelen.",
  "Start een rit op je ELEMNT terwijl je telefoon verbonden is. Je verschijnt op de kaart zodra iemand Samen fietsen of de eventpagina opent; dat kan een paar minuten duren.",
];

export const LIVETRACK_NOTES = [
  "Je Wahoo-link blijft bij ons: andere leden zien je positie op de {kort}-kaart, niet de link.",
  "Per rit hoef je niets te doen. Na de rit verdwijn je vanzelf.",
  "Klik op Samen fietsen op een renner voor snelheid, afstand, vermogen en cadans. Hartslag zie je alleen bij wie Hartslag delen met leden aanzet.",
  "Geen bolletje op de kaart? Je fietscomputer heeft dan nog geen GPS-fix. Binnen lukt dat meestal niet.",
  "Laat Garmin Connect of de ELEMNT-app op de achtergrond draaien; zonder telefoonverbinding komt er niets door.",
  "Een nieuw adres maken vervangt het oude meteen. Koppeling stoppen of ontkoppelen werkt direct; haal het adres daarna ook weg in Garmin Connect.",
];

export const RIDE_MESSAGE_GARMIN_STEPS = [
  "Zet op je profiel de {kort}-meldingen aan op je telefoon en vink Bericht op mijn fietscomputer aan. Op een iPhone werkt dat alleen als {kort} als app op je beginscherm staat.",
  "Zet in Garmin Connect de meldingen van je telefoon aan voor je Edge of horloge. Op Android kies je daar per app; vink {kort} of je browser aan.",
  "Test het met Testbericht op Samen fietsen.",
];

export const RIDE_MESSAGE_WAHOO_STEPS = [
  "Installeer Telegram op je telefoon. De ELEMNT toont geen {kort}-meldingen, wel die van Telegram.",
  "Klik op Samen fietsen bij Berichten via Telegram op Koppelen en dan op Open Telegram. Druk in Telegram op Start.",
  "Zet in de Wahoo-app bij je ELEMNT de meldingen voor berichten aan (bij een oudere ELEMNT heet dat Alerts).",
];

export const RIDE_MESSAGE_NOTES = [
  "De maker van een event stuurt een bericht vanuit de livechat; elk lid kan op Samen fietsen een bericht sturen aan iemand die live rijdt.",
  "Berichten zijn één regel van hoogstens 160 tekens.",
  "Hangt er ook een smartwatch aan je telefoon, dan krijgt de ELEMNT de melding soms niet.",
  "Met Testbericht op Samen fietsen stuur je jezelf een bericht, om te zien of het op je fietscomputer verschijnt.",
  "Stoppen kan met Ontkoppelen op Samen fietsen, of met /stop in Telegram. Het vinkje op je profiel zet beide kanalen uit.",
];

export const WAHOO_STEPS = [
  {
    title: "Open de Wahoo-instellingen op intervals.icu",
    text: "Ga op intervals.icu naar Settings (instellingen) en scroll naar het Wahoo-blok.",
  },
  {
    title: "Connect to Wahoo",
    text: "Klik op 'Connect to Wahoo', log in met je Wahoo-account en geef toestemming.",
  },
  {
    title: "Zet 'Upload planned workouts' aan",
    text: "Vink het vakje aan om geplande workouts te uploaden. De workouts van de komende 7 dagen gaan dan automatisch naar de Wahoo Cloud.",
  },
  {
    title: "Synchroniseer je ELEMNT",
    text: "De workouts verschijnen op je ELEMNT onder Planned Workouts (sync via wifi of de ELEMNT-app). Geen bestand downloaden nodig.",
  },
];

export const ZWIFT_STEPS = [
  {
    title: "Open de Zwift-instellingen op intervals.icu",
    text: "Ga op intervals.icu naar Settings (instellingen) en zoek het Zwift-blok.",
  },
  {
    title: "Connect",
    text: "Klik op 'Connect' en geef toestemming. Log eerst in op het Zwift-account dat je zelf gebruikt.",
  },
  {
    title: "Zet ritten aan bij de workout-types",
    text: "Kies welke types naar Zwift gaan en zorg dat ritten aanstaan. De workouts van de komende week gaan dan automatisch mee.",
  },
  {
    title: "Start Zwift",
    text: "De training van vandaag staat op het beginscherm, of via Workouts → Custom → Intervals.icu.",
  },
];

export const ZWIFT_NOTES = [
  "Zet je FTP in Zwift gelijk aan die in {kort}: de blokken gaan als percentage van je FTP mee, dus een afwijkende FTP geeft andere watts.",
  "Alleen vermogen en cadans gaan mee, geen hartslagdoelen.",
  "Alleen de komende week wordt vooruitgestuurd, niet je hele schema.",
  "Je Zwift-ritten komen vanzelf terug in intervals.icu, dus je belasting in {kort} blijft kloppen.",
  "Dag aangepast? Publiceer opnieuw, dan gaat de nieuwe versie bij de volgende sync mee.",
];

export const ZWIFT_MATCH_FACTORS = [
  {
    title: "Duur:",
    text: "hoe dicht het event bij de geplande tijd zit. Weegt het zwaarst.",
  },
  {
    title: "Intensiteit:",
    text: "de W/kg van de pacegroep omgerekend naar een percentage van jóúw FTP. Dezelfde groepsrit is voor een lichtere of sterkere renner een andere training.",
  },
  {
    title: "Belasting:",
    text: "de geschatte TSS van het event naast die van je geplande training.",
  },
  {
    title: "Terrein:",
    text: "klimwerk bij tempo, drempel en VO2max; vlak bij duur en herstel.",
  },
  {
    title: "Starttijd:",
    text: "hoe ver de start afligt van het moment waarop je training staat.",
  },
  {
    title: "Populariteit:",
    text: "weegt het lichtst, en telt hoe druk een event is vergeleken met andere events op hetzelfde uur van de dag. Rijden er {leden} mee, dan zie je dat erbij.",
  },
];

export const ZWIFT_MATCH_NOTES = [
  "Voorstellen gaan over ongeveer de komende elf uur: verder vooruit geeft Zwift zijn kalender niet vrij. Voor de training van vandaag of vanavond staat er dus iets, voor die van overmorgen niet.",
  "Vul je FTP en gewicht in op je profiel. Zonder die twee kunnen we de W/kg van een pacegroep niet naar jouw intensiteit omrekenen en blijft er weinig te vergelijken over.",
  "Bij een groepsrit wijzen we de pacegroep aan die het tempo van je training rijdt, niet de snelste groep waar je in mag.",
  "Bij een race telt de categorie wél als toelatingseis: valt je W/kg buiten elke categorie, dan stellen we de race niet voor.",
  "Races en tijdritten verschijnen alleen bij een geplande race of een harde sessie, nooit bij een duur- of hersteltraining.",
  "Een event kiezen is een notitie bij je training: je duur, je blokken en wat er naar intervals.icu ging blijven ongewijzigd. Wil je de training even lang maken als het event, pas dan zelf de duur aan.",
  "Inschrijven doe je in Zwift zelf; de knop brengt je naar de eventpagina.",
  "Staat er niets? Dan was er niets dat goed genoeg paste. Liever geen voorstel dan een verkeerd voorstel.",
];

export const OUTDOOR_ROUTE_NOTES = [
  "Zet eerst een vertrekpunt op je profiel: je prikt een punt op de kaart, je vult geen adres in. {kort} bewaart die plek afgerond op ongeveer honderd meter en geen ander lid kan erbij.",
  "De afstand volgt uit de geplande duur en intensiteit, met je FTP en gewicht erbij. Staan die niet op je profiel, dan doet {kort} geen voorstel, want elke afstand zou dan een gok zijn.",
  "Bij wind legt het eerste rondje het láátste stuk met de wind mee: het stuk waar je moe bent. Over een heel rondje kun je de wind niet ontlopen: je komt terug waar je begon, dus je krijgt altijd een deel tegen. Bij windstilte zijn het gewoon drie kanten op.",
  "Een drempel- of tempotraining krijgt een rondje met meer hoogtemeters, een duur- of hersteltraining een vlakker rondje.",
  "De rondjes komen van een routeplanner op OpenStreetMap-data, niet van {kort}: ze houden rekening met fietspad, ondergrond en drukte, maar ze zijn niet door een mens gereden. Kijk hem na voordat je vertrekt.",
  "De drie rondjes staan samen op één kaart, elk in een eigen kleur. Klik een lijn aan (of de regel eronder) om de gegevens te zien en dat rondje te kiezen.",
  "Met GPX zet je het rondje op je fietscomputer. Op een telefoon open je het bestand met Delen in de Wahoo-app (ELEMNT ACE, BOLT 3 en ROAM 3 lezen FIT, GPX en TCX), of je importeert het in Garmin Connect onder Training & Planning \u2192 Banen.",
  "Rechtstreeks naar je fietscomputer sturen kan nog niet. Garmin heeft zijn ontwikkelaarsprogramma in 2026 op pauze gezet, dus er is voor nieuwe partijen geen weg naar Garmin Connect. Voor Wahoo bestaat die weg wel; of we die bouwen is nog niet besloten.",
  "Een rondje blijft staan tot je opnieuw om een voorstel vraagt.",
];

export const DATA_FRESHNESS_HELP = [
  "Onder Training → Belasting staat per bron wanneer er voor het laatst iets binnenkwam.",
  "Strava-ritten haal je zelf op met Strava syncen op het dashboard; nieuwe ritten kunnen tot een half uur duren.",
  "Hersteldata (slaap, HRV, rust-hartslag) komt van je horloge of ring via intervals.icu. {kort} haalt op wat daar staat, maar levert je apparaat niets aan, dan blijft het leeg.",
  "De herstelwaarden zijn gemiddelden over de laatste 7 dagen. Staat je bron langer stil, dan zie je streepjes.",
  "Controleer bij lege hersteldata eerst op intervals.icu of je wellness-koppeling (Garmin, Polar, Oura, Whoop) nog actief is.",
];

export const INTERVALS_CONNECT_STEPS = [
  "Open in intervals.icu Settings en daarna Developer Settings.",
  "Kopieer je persoonlijke API-key.",
  "Plak de sleutel in {kort} bij Training en kies Koppelen.",
];

export const INTERVALS_RIDE_STEPS = [
  {
    title: "Maak een gratis account op intervals.icu",
    text: "Een gratis account is genoeg; supporter worden hoeft niet.",
  },
  {
    title: "Koppel je toestel rechtstreeks",
    text: "In intervals.icu bij Settings → Connections: Garmin, Wahoo, Zwift, MyWhoosh, Rouvy, Hammerhead, Polar, Suunto of Coros. Niet via Strava: ritten die via Strava binnenkomen, geeft intervals.icu niet aan ons door.",
  },
  {
    title: "Koppel intervals.icu in {kort}",
    text: "Open in intervals.icu Settings → Developer Settings, kopieer je API-key en plak die in {kort} bij Training → Doelen.",
  },
  {
    title: "Open intervals.icu af en toe",
    text: "Een gratis account slaapt in als je 90 dagen niet op intervals.icu bent geweest, en dan komen er geen ritten meer binnen. {kort} herinnert je elke 60 dagen.",
  },
];

export const INTERVALS_RIDE_NOTES = [
  "Je ritten komen elk uur binnen, of meteen met Ritten ophalen op het dashboard. De eerste keer halen we een jaar op.",
  "Zwift apart koppelen in intervals.icu: Garmin stuurt Zwift-ritten niet door.",
  "Oudere ritten: importeer het archief dat Strava je mailt (Settings → Download or delete your account) in intervals.icu, of upload activities.csv hieronder.",
  "Wat via intervals.icu niet kan: kudos en de kilometers per fiets in Mijn garage. Badges, weekstanden, {m:blokkenjacht}, cols en je trainingsschema werken wel. Segment- en coltijden meet {kort} zelf uit het spoor; die staan met GPS in het klassement.",
  "Heb je nu Strava gekoppeld? Op je profiel kun je overstappen. Je Strava-ritten blijven staan; nieuwe ritten komen via intervals.icu. Zo komt er een Strava-plek vrij voor een ander lid.",
  "Overstappen en Ritten via intervals.icu gaan alleen door als intervals.icu je ritten van de afgelopen twee maanden zelf heeft, en niet via Strava. Koppel daarom eerst je toestel rechtstreeks. Komen er later toch alleen ritten via Strava binnen, dan krijg je een melding.",
  "Wil je Strava houden maar je ritten uit intervals.icu? Zet op je profiel bij Strava Ritten via intervals.icu aan. Strava blijft dan gekoppeld voor de {beter}-samenvatting in je beschrijving en de kilometers per fiets. Ritten die al van Strava kwamen, blijven staan. Een fietsrit die intervals.icu alleen via Strava krijgt, zoals een rit van Whoop, haalt {kort} binnen het uur zelf bij Strava op. Zet je het weer uit, dan haalt Strava je ritten opnieuw op.",
];

export const ADMIN_GUIDES = [
  {
    id: "eventbeheer",
    title: "Events, routes en uitslagen",
    bullets: [
      "Een cover verschijnt op de eventpagina, kalender en bij ritverslagen.",
      "De externe link kan verwijzen naar een route op Strava, Komoot, RideWithGPS of Garmin.",
      "De live timing-link is voor een actuele timingfeed; {kort} toont daaruit alleen herkende leden.",
      "De uitslagenlink wordt gebruikt om klasseringen en tijden van {kort}-leden op te halen.",
      "Een GPX-bestand levert route, afstand, hoogtemeters en startpunt. Een nieuwe upload vervangt de bestaande route.",
      "Rijdt een event rondjes, upload dan de GPX van één ronde en vul Rondes in, of bij rijden tot de tijd op is de Koersduur in minuten. Het trainingsschema van wie zich aanmeldt rekent dan met de hele koers in plaats van met één ronde; de koersduur gaat daarbij voor de eindtijd.",
      "Beheer → Programma's: maak een programma aan en hang er events aan. Met Events koppelen kies je een periode en eventueel een categorie of type; Zoek events toont de events die er nog niet in zitten, en je vinkt aan welke je koppelt. Met Alles zet je een heel ZRL-, FRR-, SRC- of Ladderseizoen in één keer in een programma. Van een raceweek of tour wordt alleen het hoofdevent gekoppeld; de teamevents, etappes en tijdsloten eronder tellen vanzelf mee. Een los event hang je aan een programma in het eventformulier, en een event kan in meerdere programma's zitten. Een gearchiveerd programma is niet meer te kiezen, maar zijn pagina blijft bestaan. Bij hernoemen blijft de link van het programma gelijk.",
      "Events van de {kort}-club op Zwift, zoals de Monday Ride, komen elk uur vanzelf op de kalender zodra Zwift ze aanmaakt: met omschrijving, wereld, route, cover en de ingeschreven leden als deelnemer, net als een event dat je met een Zwift-link aanmaakt. Clubevents op kalender (Eventscan) doet hetzelfde meteen. Wat al op de kalender staat, blijft staan; alleen het parcours volgt Zwift tot de start. Pas je het parcours in {kort} zelf aan, dan blijft dat staan tot het op Zwift weer verandert. Een clubevent dat je van de kalender verwijdert, komt niet vanzelf terug; Clubevents op kalender zet het wel terug.",
      "Beheer → FRR-kalender zet een hele FRR-tour in de kalender vanuit de Zwift-tag van de tour (bijvoorbeeld frrignite): een event voor de tour, daaronder een event per etappe en daaronder een event per tijdslot. Opnieuw opslaan of Nu verversen vult alleen aan. Uitslagen ophalen haalt de finishtijden van alle gereden tijdsloten bij Zwift op, voor het voorlopige klassement; Zwift begrenst dat, dus bij een lange tour klik je een paar keer tot er geen slots meer volgen. De GC-code is de code van de tour in de klassementstabel van FRR (zoals FTQ.5). Die is pas na de eerste etappe bekend; staat hij er niet, dan noemt de melding bij Klassement welke codes FRR toont.",
      "Beheer → SRC-kalender haalt de Sunday Race Club van MyWhoosh op en zet alle zondagen van deze en volgende maand klaar; de races komen erbij zodra MyWhoosh ze publiceert (een week vooraf). Daarna houdt een cron dat elk uur bij. Hier maak je ook de SRC-teams aan, met de teamnaam zoals de renners die bij MyWhoosh invullen. Staat een lid niet in de uitslag, kies dan bij Renner zoeken in de uitslag een gereden race, zoek op naam en koppel de renner aan het lid. De races van deze en vorige maand worden dan bij de volgende sync opnieuw opgehaald, of meteen met Nu verversen. Dit vraagt het recht Sunday Race Club beheren (standaard bestuur, community-beheerders en event-organisers; aan te passen op Beheer → Rechten). Wie dat recht heeft, teambeheerders en captains van een SRC-team kunnen op Sunday Race Club leden aan een maand toevoegen of eruit halen, ook na de eerste race.",
    ],
  },
  {
    id: "communitybeheer",
    title: "WhatsApp-groepen",
    bullets: [
      "Plak een WhatsApp-invitelink en kies Ophalen om beschikbare groepsgegevens in te vullen.",
      "Bij bulkimport staat iedere invitelink op een eigen regel; dubbele en ongeldige links worden overgeslagen.",
      "Een groep kan algemeen zijn of aan een team of event worden gekoppeld.",
    ],
  },
  {
    id: "mediabeheer",
    title: "Media en imports",
    bullets: [
      "Gebruik als publicatiedatum de oorspronkelijke datum van het bericht, document of de aflevering.",
      "Beschrijvingen ondersteunen markdown.",
      "Bij podcasts kun je per platform een link toevoegen; RSS is bedoeld voor overige podcast-apps.",
      "Een automatische import kun je opnieuw draaien; wat er al stond, wordt bijgewerkt.",
      "YouTube- en Instagram-imports werken nadat technisch beheer de bronkoppelingen heeft ingesteld.",
      "De laatste drie Instagram-posts en de stories van de afgelopen 24 uur staan als foto's op het dashboard. Instagram wordt elk uur vanzelf opgehaald; Instagram ophalen doet het meteen.",
      "Openbare posts waarin @zwb_cycling op de foto is getagd, staan er tussen, met de accountnaam erbij. Ongewenste post? Verwijder hem op Media; hij komt dan niet terug.",
    ],
  },
  {
    id: "rollenbeheer",
    title: "Rollen, rechten en notificaties",
    bullets: [
      "De rechtenmatrix (Beheer → Rechten) bepaalt per communityrol welke beheeracties zijn toegestaan. Elk beheerscherm hoort bij één recht: Kalenderbronnen (eventscan, Zwift-routes), Competities (ZRL-beheer, FRR), Sunday Race Club, Omnium, Koppelingen (koppelingen van leden, Strava-sync, segmenten en storingsmeldingen), Pushberichten aan alle leden, Tips en citaten (Community beheren), Badges, {m:managerspel} en Rechten zelf. Wie een recht niet heeft, ziet het scherm ook niet in het beheermenu.",
      "Content modereren geeft het recht om posts, reacties, eventchat, ritverslagen, foto's en verjaardagsberichten van anderen weg te halen. Alle events beheren geeft het recht om andermans events te bewerken of te verwijderen.",
      "Onder Onderdelen zet je per communityrol een module dicht. Een lid kan dan niet meer bij die module: het menu, de tegels en het dashboard tonen hem niet, een link geeft Niet gevonden en meldingen van die module blijven weg. Zit een lid in meer rollen, dan telt de ruimste: is de module voor een van zijn rollen open, dan kan hij erin. Beheerders kunnen er altijd in. Een module die een dichte module nodig heeft, zoals {m:managerspel} {m:teams}, gaat mee dicht. Gegevens blijven bewaard; zet je de module weer open, dan is alles terug.",
      "Ledenrollen beheren mag rollen geven, maar de rol Bestuur (alle rechten) alleen als je ook rechten beheert. Beheerdersrechten (admin) kan alleen een admin geven.",
      "Technische admins behouden altijd volledige toegang.",
      "Een bestuursmelding gaat alleen naar apparaten van leden die aankondigingen hebben ingeschakeld.",
      "De doorkliklink van een melding opent standaard het dashboard.",
    ],
  },
  {
    id: "badgebeheer",
    title: "Achievements beheren",
    bullets: [
      "Ken milestonebadges handmatig toe wanneer een prestatie niet betrouwbaar uit Strava kan worden afgeleid.",
      "De keuzelijst toont eerst de badges die alleen met de hand kunnen, daarna de automatische.",
      "Weekbadges blijven via de weekfinalisatie lopen.",
      "Intrekken verwijdert alleen de handmatige toekenning bij het gekozen lid.",
      "De beveiligde Strava-synctaak werkt gekoppelde Strava-profielen automatisch bij.",
      "Plan die taak iedere 15 tot 30 minuten. Houd segmentdetails uit de frequente run om binnen de Strava-limieten te blijven.",
      "Laat de planner een POST-verzoek sturen naar /api/strava/sync met STRAVA_SYNC_SECRET als Bearer-token.",
    ],
  },
  {
    id: "stravabeheer",
    title: "Strava-sync beheren",
    bullets: [
      "Gebruik Beheer > Strava-sync om gekoppelde leden zonder ritten in de statistieken te vinden.",
      "Sync een lid handmatig of start de volledige historie voor alle leden die nog niet zichtbaar zijn.",
      "Leden zonder activiteitenrecht moeten zelf opnieuw koppelen en het activiteitenvinkje aanzetten.",
      "Badges + cols herberekenen draait op bestaande ritten en doet geen extra Strava-calls.",
      "Opheffen maakt de plek van een lid direct vrij. Na 90 dagen zonder bezoek gebeurt dat automatisch, zolang de limiet 10 koppelingen is.",
    ],
  },
  {
    id: "koppelingenbeheer",
    title: "Koppelingen van leden",
    bullets: [
      "Beheer > Koppelingen toont per lid wat er gekoppeld is: Strava, intervals.icu, Zwift, Telegram, meldingen, de agendalink en live volgen. Rood is een probleem, oranje vraagt aandacht, groen loopt.",
      "Tik op een lid voor de tijdstippen, de foutmelding en wanneer het lid voor het laatst in de app was en reed.",
      "Kies bij Mist of misgaat een koppeling: je ziet de leden die hem niet hebben of bij wie hij misgaat, met de problemen bovenaan. Het getal is wie hem mist, het oranje getal wie er een probleem mee heeft. Zonder Strava telt niet als je ritten via intervals.icu komen, zonder Zwift-ID niet als je zei niet te zwiften.",
      "Pop-up naar … stuurt de leden die de koppeling missen een melding in de app: wat er nog niet gekoppeld is, wat ze daardoor missen, een knop om te koppelen, en een link naar de uitleg op /hulp en, waar die er is, de korte video. De tekst kun je voor het versturen aanpassen. Ze zien hem bij hun volgende bezoek. Wie er al een open heeft staan, krijgt geen tweede; wie intussen zelf koppelde, ziet hem niet meer. Bij het lid staat wanneer hij verstuurd en gezien is.",
      "Voor Zwift is er geen pop-up: wie geen Zwift-ID heeft, krijgt die vraag al bij elk bezoek.",
      "Strava zonder recht op activiteiten, of ingetrokken op strava.com: het lid koppelt opnieuw op zijn profiel, met het vinkje voor activiteiten aan. Zonder schrijfrecht blijft alleen de samenvatting in de Strava-beschrijving weg.",
      "Faalt de Strava-sync, start hem dan voor dat lid op Beheer > Strava-sync. Helpt dat niet, laat het lid opnieuw koppelen.",
      "intervals.icu mogelijk ingeslapen: een gratis account slaapt in na 90 dagen zonder bezoek. Het lid opent intervals.icu en vinkt de herinnering op het dashboard af. Faalt het ophalen van ritten, dan klopt de API-key vaak niet meer; het lid plakt een nieuwe bij Training → Doelen.",
      "Zwift weigert de activiteitenlijst: controleer het Zwift-ID op het profiel van het lid.",
      "De agenda-app haalt niet meer op: het abonnement staat waarschijnlijk niet meer in de agenda-app. Het lid voegt de link opnieuw toe, of maakt een nieuwe op zijn profiel.",
      "Bij meldingen staat per toestel wanneer er voor het laatst een melding heen ging. Geen toestel: het lid zet meldingen aan op zijn profiel; op een iPhone alleen als {kort} als app op het beginscherm staat.",
      "Sleutels, tokens, chatnummers en de links zelf staan niet op deze pagina.",
      "Club Ladder: aanmeldingen, captains, het kerkhof en de teamhistorie staan op de ladder achter een login, en de ladder kent alleen inloggen met Google of Discord. Log in op ladder.cycleracing.club, open de ontwikkelaarstools (F12) → Application → Cookies → ladder.cycleracing.club en kopieer de waarde van connect.sid. Plak die bij Club Ladder en kies Opslaan; de app bewaart hem alleen als de ladder er echt mee inlogt.",
      "Elk uur bezoekt de app de ladder met die sessie; zo blijft hij geldig. Log daarna niet uit op de ladder, want dan vervalt hij. Wil je in je eigen browser wel kunnen uitloggen, kopieer de cookie dan uit een incognitovenster en sluit dat zonder uit te loggen.",
      "Verloopt de sessie toch, dan krijgen beheerders de melding Integratie faalt met ladder erin, en staat bij Club Ladder Verlopen. Plak dan een nieuwe cookie.",
    ],
  },
  {
    id: "ttt-beheer",
    title: "TTT Planner en exports",
    bullets: [
      "Het plan maak je op zwiftgopher.com/TTT; {kort} bewaart het daarna bij het team en het event.",
      "Kies event en team en klik op Zwift-ID's kopiëren: de ID's van de opstelling, of van het hele team als er nog geen opstelling is, één per regel. Plak ze in het vak Zwift IDs op ZwiftGopher.",
      "Maak het plan in ZwiftGopher af en kies daar Export JSON, Export Link of Export Text. Plak de JSON, de link of de tekst in het importvak, of kies het bestand, en klik op Importeren.",
      "Export JSON en Export Link nemen volgorde, kopbeurt-watts en -duur, Zwift-ID, FTP, gewicht en IF mee. Export Text heeft alleen naam, watts en duur.",
      "Heb je alleen de afbeelding uit ZwiftGopher (Create Image), bijvoorbeeld uit een groepsapp? Kies hem met Bestand of plak hem in het importvak. De app leest de tabel op je eigen toestel; de afbeelding wordt niet verstuurd. Naam, watts, duur en IF komen dan in het vak: controleer ze voor je op Importeren klikt.",
      "Renners met een {kort}-account worden herkend aan hun Zwift-ID. Teamtags zoals ({kort}) gaan uit de naam.",
      "Opnieuw importeren in een bestaand plan vervangt de renners; publicatie en botlink blijven staan.",
      "Op de pagina van een TTT-race opent de captain het plan of begint een nieuw plan, met team en event al ingevuld.",
      "Een ZRL-TTT telt maximaal 5 renners, andere TTT's 8.",
      "Een plan is een concept tot de captain het publiceert. Daarna ziet het hele team het op de racepagina.",
      "Het Spiekbriefje in de planner (alleen voor captains en beheerders) zet vuistregels, het kopvermogen van het plan tegenover het doel van 105 tot 115% van de gemiddelde FTP, en de lessen uit eerdere ZRL-ploegentijdritten bij elkaar: per race waar de ploeg tijd won of verloor op de dichtstbijzijnde ploeg, en per renner, ook als die toen bij een ander {kort}-team reed.",
      "De knop Botlink kopieert een link waarmee de TTT-bot in Discord het plan ophaalt: plak hem achter /ttt plan. Wie de link heeft, ziet namen, Zwift-ID's en kopbeurten; met Link intrekken werkt hij niet meer. Hoe je de bot zelf installeert en met je stem bestuurt (\"Coach, klim\"), staat onderaan de TTT Planner bij TTT-bot installeren.",
      "Met Sauce for Zwift toont het venster TTT-plan het plan uit ZwiftGopher boven Zwift; het zit in de Sauce-mod die de TTT-bot meeinstalleert. Sleep de Export JSON erin of plak hem. Per renner licht het vermogen op dat bij zijn plek in de rij hoort: op kop de kopbeurt, daarachter het wiel op plek 2, 3 of 4 en verder. Nu toont de plek en het vermogen van de laatste seconden: groen binnen 5% van het doel, oranje te laag, rood te hoog.",
    ],
  },
  {
    id: "teambeheer",
    title: "Teams en roosters",
    bullets: [
      "Hoofdteams kunnen onderliggende race-, ladder-, sociale en outdoorteams bevatten.",
      "Teambeheerders kunnen leden, captainrollen en opstellingen per team beheren.",
      "Zet de WhatsApp- en Discord-link van een team onder Beheer op de teampagina; het logo verschijnt daarna bovenaan bij de teamnaam.",
      "De WhatsApp-link van een team staat ook in de lijst op Community, want het is dezelfde groep.",
      "Een discord.gg-invite laat iedereen erbij; een discord.com/channels-link opent direct het kanaal maar werkt alleen voor wie al in de server zit.",
      "Vermogensdata en uitslagen haal je opnieuw op met de beheeracties bovenaan.",
    ],
  },
];

// Q&A (migr. 0254, 0258): vragen over de app zelf, met "Ik ook" en de FAQ.
export const QA_HELP = [
  "Loop je vast, mis je iets of snap je een scherm niet? Kijk eerst bij de veelgestelde vragen bovenaan Q&A; staat hij er niet bij, stel hem dan daar. Je komt er via de tegel Q&A op het dashboard of via Q&A in je persoonlijke menu. Het bestuur werkt hem uit en antwoordt.",
  "Staat jouw vraag er al? Tik dan Ik ook. Je krijgt dan ook een melding bij het antwoord, en het bestuur ziet welke vragen vaak terugkomen. Die komen in de FAQ. Anderen zien alleen hoe vaak een vraag gesteld is, niet door wie.",
  "Je vraag staat met je naam in de lijst, zodat leden met dezelfde vraag het antwoord ook zien. Zet Alleen voor het bestuur aan als alleen het bestuur hem mag lezen, bijvoorbeeld als het over jouw account of je ritten gaat.",
  "Je krijgt een melding als je vraag is beantwoord, als je die onder Profiel aan hebt staan. Een vervolgvraag stel je als nieuwe vraag. Je eigen vraag kun je altijd verwijderen; aanpassen kan niet.",
  "Je kunt vijf vragen per dag stellen. Vragen aan andere leden, bijvoorbeeld over materiaal of een route, horen in {m:bibliotheek}.",
  "Wie vragen mag beantwoorden (het recht Vragen over de app beantwoorden), ziet ook de vragen voor het bestuur, krijgt een melding bij een nieuwe vraag en kan een vraag afschermen of verwijderen. Een vraag die er al staat, voeg je met Dubbel samen met het origineel: de vrager telt dan als Ik ook. Een beantwoorde vraag voor iedereen zet je met In FAQ bij de veelgestelde vragen. De tegel Q&A op het dashboard laat zien hoeveel vragen er wachten.",
];

export const TROUBLESHOOTING = [
  "Zie je geen badges? Koppel Strava en start een sync, of importeer activities.csv, GPX of FIT op het dashboard.",
  "Strava meldt ontbrekend activiteitenrecht? Koppel opnieuw via Profiel of het dashboard en zet het activiteitenvinkje aan.",
  "Verschijn je niet live met je Garmin? Check of Samen fietsen een laatste mail toont. Staat daar niets, kijk dan in Garmin Connect bij LiveTrack → Sessiedetails of je adres als ontvanger staat, en of Automatisch starten aan staat.",
  "Verschijn je niet live met je Wahoo? Open je Wahoo-link zelf: staat je rit daar niet, dan heeft de ELEMNT-app geen verbinding. Anders verschijn je binnen een paar minuten nadat iemand Samen fietsen opent.",
  "Bolletje staat stil of viel weg? Meestal een dekkinggat. De kaart pakt het vanzelf weer op.",
  "Geen trainingen in beeld? Controleer je intervals.icu API-key.",
  "Geen fietsen onder Mijn fietsen of Mijn garage? Koppel je fiets in Strava aan je ritten en draai daarna een Strava-sync.",
  "Mis je rechten? Vraag bestuur of communitybeheer om je rol te controleren.",
  "Werkt iets niet meer zoals vlak na de installatie? Loop de welkomstrondleiding op /welkom opnieuw door.",
];
