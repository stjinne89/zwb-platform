import Link from "next/link";
import { BackLink } from "@/components/app-ui";
import { formatPrivacyVersion } from "@/lib/privacy";
import { aiProcessorName } from "@/lib/ai/settings";
import { ClubContactLink, ClubName, ClubShortName, ClubText, MemberNoun, ModuleName } from "@/components/club-texts-provider";
import { getClub } from "@/lib/club";

export async function generateMetadata() {
  const { name } = (await getClub()).texts;
  return {
    title: `Privacyverklaring — ${name}`,
    description: `Hoe ${name} met je persoonsgegevens omgaat: welke data we verwerken, waarom, hoe lang en welke rechten je hebt.`,
  };
}

// Uit de versielijst, niet met de hand. Deze regel stond op "31 mei 2026"
// terwijl de tekst sindsdien vier keer inhoudelijk was gewijzigd; met een los
// bijgehouden datum loopt dat vroeg of laat weer uiteen.
const UPDATED = formatPrivacyVersion();

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

export default function PrivacyPage() {
  const AI = aiProcessorName();
  return (
    <main className="mx-auto max-w-2xl space-y-8 px-6 py-12">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold text-foreground">Privacyverklaring</h1>
        <p className="text-sm text-muted-foreground">
          Laatst bijgewerkt: {UPDATED}. Deze verklaring legt uit hoe het
          {" "}<ClubName />-platform met je persoonsgegevens omgaat, conform de Algemene
          Verordening Gegevensbescherming (AVG/GDPR).
        </p>
      </header>

      <Section title="1. Wie verwerkt je gegevens?">
        <p>
          <ClubName /> (de wielerclub en haar bestuur) is verwerkings­verantwoordelijke
          voor de gegevens die via dit platform worden verwerkt. Vragen over
          privacy of een verzoek over je gegevens? Mail naar{" "}
          <ClubContactLink className="text-primary underline" />
          .
        </p>
      </Section>

      <Section title="2. Welke gegevens we verwerken">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong><ModuleName module="managerspel" />:</strong> goedgekeurde leden en het clubroster vormen het
            deelnemersveld van dit besloten clubspel. Je naam is zichtbaar bij je
            renner. Voor elk lid leiden we spelkwaliteiten (vlak, klimmen, sprint en
            rennerstype) af uit gegevens die al in het platform staan: FTP en gewicht
            van je profiel en, als je Intervals hebt gekoppeld, je gesynchroniseerde
            vermogenscurve. Klimmen volgt je vermogen per kilo. Clubleden zien in de
            game alleen die afgeleide kwaliteiten, geen watts of gewicht. Zonder FTP
            en gewicht rijd je met een basisprofiel. De Intervals-curve kan
            activiteiten bevatten die je via Strava in Intervals hebt gezet; daarop
            filteren we bij deze afleiding niet. Wellness en medische gegevens worden
            niet gebruikt. Je kunt herkenbare deelname uitschakelen in de
            spelinstellingen; dan kom je niet in het peloton van anderen. Leden zonder
            account kunnen dit via het bestuur doen. Je kunt ook een eigen meting of
            een Intervals-spelprofiel met bevestigde, niet-Strava herkomst opslaan dat
            de platformgegevens vervangt. Daarvan bewaren we afgeleide spelkwaliteiten,
            bron en meetperiode; ingevoerd gewicht en ruwe vermogenswaarden worden niet
            in de game opgeslagen. Een eigen spelprofiel vervalt na 30 dagen, bij
            terugzetten naar platformgegevens en bij ontkoppelen van Intervals. Lopende solo-races staan maximaal zeven dagen
            bruikbaar in je browser, zonder namen of vermogensprofielen. Bij hervatten
            controleren we deelname en toestemming opnieuw. Alleen je eigen laatste
            twintig uitslagen blijven lokaal bewaard totdat je die wist. Browserdata
            op andere apparaten kunnen we niet op afstand wissen.
          </li>
          <li id="voorzpwelbokaal" className="scroll-mt-20">
            <strong><ModuleName module="voorspelspel" />:</strong> alleen als je zelf op Meedoen tikt.
            Dan bewaren we per seizoen dat je meedoet, je inzetten (renner, soort
            inzet, quotering en aantal <ClubText text="{ballen}" />) en je antwoorden op de
            bonusvragen. Clubleden zien op de lei je naam met je saldo, hoeveel
            ballen er nog openstaan en hoeveel inzetten raak waren. Je inzetten en
            antwoorden zien andere leden pas vanaf de start van die wedstrijd. De
            quoteringen komen uit de openbare veldritratings, startlijsten en
            uitslagen van CyclingFlash; daar gaan geen gegevens van jou heen. Met
            Stoppen op je briefjes wis je je deelname van dat seizoen, met al je
            inzetten en antwoorden.
          </li>
          <li id="uitdaging" className="scroll-mt-20">
            <strong><ModuleName module="uitdaging" />:</strong> alleen als je zelf op Doe mee tikt.
            Dan bewaren we per rit hoe vaak je omhoog wilt, hoe vaak het lukte, je
            sponsordoel, het bedrag dat je zelf als opgehaald invult en de link naar
            je actiepagina. Goedgekeurde leden zien dat met je naam. We halen niets
            op bij het actieplatform. Met Afmelden wis je je deelname; verwijder je
            je account of verdwijnt de rit, dan gaat hij mee.
          </li>
          <li>
            <strong>Account- en profielgegevens:</strong> naam, e-mailadres,
            profielfoto, regio, ZRL-categorie, Zwift-/Strava-ID, FTP en gewicht
            (voor zover je die invult), biografie en zichtbaarheids­voorkeuren,
            en welke onderdelen je in de app en op je dashboard verborgen hebt (alleen voor
            jezelf zichtbaar).
            Je fietsen (naam, merk en model, afstand en foto) zien andere leden op
            je profiel, behalve de fietsen die je daar verbergt. Zet je je
            publieke profiel aan, dan zien bezoekers daarvan ze ook. Vink je
            Ladder aan bij je interesses, zit je in een ladderteam of zet een
            captain je in de Ladderpuzzel, dan zien ingelogde leden je naam,
            geslacht en ladderteam in die puzzel op de Club Ladder-pagina. Zit
            je in een ladderteam, dan staan in het teamprofiel daar ook je
            ZRL-categorie, Zwift Racing Score (of, zodra ZwiftRacing gekoppeld
            is, je vELO 2), rennerstype, FTP en W/kg (bij FTP en over 1, 5 en
            20 minuten), zodat de captains de ladderteams kunnen indelen. Je gewicht staat er niet los bij,
            maar volgt uit FTP en W/kg. Voor die indeling legt een captain ook
            je ladderrank vast (de rank die zwiftracing.app openbaar toont) en
            in welk ladderteam je rijdt. Dat kan ook voor renners zonder
            {" "}<ClubShortName />-account: dan staat hun naam uit het rooster met Zwift-ID, rank,
            eventueel geslacht en hun Zwift Racing Score (of vELO 2) op de Club
            Ladder-pagina, tot ze hun naam claimen. Wie de ladderteams indeelt,
            ziet in de Ladderpuzzel per renner ook een geschatte zMAP, uit
            dezelfde gegevens als bij de ZRL-teamindeling hieronder; dat geldt
            ook voor renners zonder account. Waar de Club Ladder een zMAP van
            een renner toont, halen we die op en gebruiken we hem in plaats van
            de schatting. Voor de matchup en het
            route-advies rekenen we met het gewicht uit de Zwift-uitslag van
            bewaarde ladderraces en uit segmentpassages van de racebriefing, ook
            van renners van andere clubs; voor een <MemberNoun /> zonder die twee met
            het gewicht uit intervals.icu. Het gewicht staat nergens los: wel het
            gemiddelde van een ploeg vanaf drie renners, en in de matchup en de
            verwachte uitslag op de racepagina per renner het vermogen in
            watt naast W/kg, waaruit het gewicht af te leiden is, ook van
            renners van andere clubs. Voor de verwachting bij een ladderrace
            rekenen we naast vermogen met de vELO1 van ZwiftRacing, zoals
            zwiftracing.app die openbaar toont, ook van renners van andere
            clubs; die leggen we vóór de start vast bij de verwachting.
            Tijdens een ladderrace zien ingelogde leden een live stand uit de
            startlijst, de doorkomsten bij sprints en klimmen en de finishtijden
            van Zwift: per renner naam, plek en achterstand, ook van renners van
            andere clubs. Streamt een lid de race, dan staan naam, plek en
            punten van de tien renners ook in de overlay van die stream, en zien
            de kijkers ze dus ook. Dat bewaren we niet in de database, alleen
            even in een cache; na de race geldt de uitslag van de ladder.
            Tot een minuut voor de start toont die overlay een voorprogramma:
            per deelnemer naam, ploeg, avatar (niet als je die op je profiel
            verbergt), beste W/kg over 15 seconden en 1, 2, 5 en 20 minuten en
            de verwachte uitslag; bij een onderlinge wedstrijd met geloot teams
            ook de loting met ieders zMAP. Van renners van andere clubs alleen de
            naam en de W/kg van ZwiftRacing, zonder foto.
          </li>
          <li>
            <strong>ZRL-teamgegevens van WTRL:</strong> voor de ZRL-teams nemen
            beheerders van WTRL over wat daar per teamlid staat: naam, Zwift-ID,
            zFTP (in watt en per kilo), zMAP (per kilo) en de status in het team.
            Dat gebeurt ook voor teamleden zonder <ClubShortName />-account. Ingelogde leden zien
            deze waarden op de teampagina, met de categorie en de divisie die
            daaruit volgen. Bij een volgende import worden de gegevens van dat team
            vervangen. Staat iemand bij WTRL in een team, dan zetten we hem ook in
            het bijbehorende <ClubShortName />-team; zonder <ClubShortName />-account komt zijn naam in het
            rooster van dat team, tot hij zijn naam claimt. Op de pagina van een
            ZRL-team met subteams zien captains en beheerders per renner het beste
            W/kg over 1, 5 en 20 minuten van de laatste 90 dagen, zoals
            ZwiftRacing.app dat openbaar toont, en een daaruit geschatte zFTP en
            zMAP. Heb je intervals.icu gekoppeld, dan telt per duur de hoogste
            van die twee, ook uit trainingen en buitenritten. Dat geldt ook voor renners zonder <ClubShortName />-account.
            Staat de route van een race vast, dan zien zij ook per renner hoe
            dat vermogen bij het parcours past; daarin telt het gewicht uit je
            profiel mee, maar het gewicht zelf staat er niet bij. Een
            captain van zo&apos;n team kan daar voor een raceweek ook je
            beschikbaarheid invullen, ook als je geen account hebt; wat je zelf
            invult, gaat voor.
          </li>
          <li>
            <strong>Belofte van het clubkampioenschap:</strong> voor de
            Belofte-prijs gebruiken we je zFTP en zMAP uit WTRL of je eigen
            opgave, en bij de damespen je Zwift-categorie, die we via je
            Zwift-ID uit je Zwift-profiel lezen. Alleen het bestuur ziet de
            waarden; andere leden zien alleen of je development bent. De waarden
            liggen vast op de peildatum en horen bij dat seizoen. Renners uit het
            clubroster zonder account doen ook mee: hun naam uit het rooster,
            Zwift-ID, pen en uitslag staan in de stand voor leden, en voor de
            Belofte gebruiken we hun zFTP en zMAP uit WTRL.
          </li>
          <li>
            <strong>TTT-plannen:</strong> een ploegleider kan een plan delen met
            de TTT-bot in Discord via een geheime link. Wie die link heeft, ziet de
            plannaam en per renner naam, Zwift-ID, kopbeurtvermogen en -duur. De
            ploegleider kan de link intrekken. Zet een ploegleider bij het starten
            van de TTT-bot spraak aan, dan luistert de bot in het spraakkanaal
            alleen naar die ploegleider. De spraak wordt op de computer waar de bot
            draait omgezet in tekst; er gaat niets naar ons of naar een andere
            dienst en er wordt geen opname bewaard.
          </li>
          <li id="racen" className="scroll-mt-20">
            <strong><ClubText text="Analyse van Zwift-races ({beter} racen):" /></strong> na een
            ZRL-race bewaren we uit de uitslag en de segmentresultaten van Zwift
            per renner ook het gemiddelde vermogen, het gewicht, het soort
            vermogensmeter, het beste vermogen over 15 seconden en 1, 5 en 20
            minuten, het finishmoment, per sprint of klim het vermogen en de Zwift
            Racing Score van vóór de race. Dat is
            wat Zwift ook in de game en op ZwiftPower laat zien, en het geldt voor
            iedereen in de groep, ook renners zonder <ClubShortName />-account en van andere
            clubs. Hartslag nemen we niet over. Wie de race reed of in de
            opstelling stond, de captains van het team en wie teams beheert, zien
            voor de renners van het team vermogen, W/kg, de segmenten en tips per
            renner (die laatste alleen captains en beheerders); het gewicht staat er niet los
            bij, maar volgt uit vermogen en W/kg, net als op ZwiftPower. Plant een
            captain een ploegentijdrit in de TTT Planner, dan ziet die per renner
            van het plan ook diens eerdere ZRL-ploegentijdritten bij andere
            {" "}<ClubShortName />-teams: W/kg, vermogen op de klimmen en of je loste. Reed je
            zelf mee en heb je intervals.icu gekoppeld, dan halen we bij het
            openen je rit per seconde, je vermogenscurve van de laatste 90 dagen,
            je wellness van die dag en de vier weken ervoor (HRV, rusthartslag,
            slaap) en de training uit je schema waar de rit aan gekoppeld is op
            om je eigen rit te analyseren. Die analyse ziet alleen jij, en we
            bewaren haar niet, met één uitzondering: haalt de app de klimmen uit
            het hoogteprofiel van je rit, dan bewaren we per klim je tijd, je
            gemiddelde vermogen en W/kg, om ze de volgende keer op dezelfde route
            te vergelijken. Ook dat ziet alleen jij. Upload je bij je race een
            opname van de Director Sportif (een mod voor Sauce), dan rekent je
            browser die door en bewaren we alleen je eigen uitkomsten: hoe lang
            je alleen, op kop of achter een wiel reed, je plek in de groep bij
            elke sprint en klim, waar je loste, je powerups en de draft die je
            kreeg. De opname zelf en de renners om je heen (die staan er anoniem
            in) bewaren we niet. Dat ziet alleen jij, en je haalt het weg met
            één tik. Bij een FRR-etappe, een andere Zwift-race uit de
            kalender of een race waarvan je de link plakt, bewaren we de uitslag
            en de segmenttijden van je startgroep; vermogen, gewicht en naam alleen
            van <MemberNoun plural />, van anderen alleen plek, tijden en de Zwift Racing
            Score van vóór de race. Met die score rekenen we je verwachte plek en
            punten uit. Staat de uitslag van een race ook op ZwiftRacing.app,
            dan bewaren we daarvan voor <MemberNoun plural /> de plek die ZwiftRacing vóór
            de start verwachtte, de echte plek en het aantal finishers in de pen.
            Dat ziet alleen jij, bij je eigen race. Je eigen races leggen we naast elkaar: je eerdere passages
            over dezelfde sprint of klim, je PR en de richttijd van het
            racebriefje. Die terugblik ziet alleen jij. Om je eigen races te
            vinden, ook buiten de kalender, lezen we via je Zwift-ID je lijst met
            Zwift-races en bewaren we per race welk Zwift-event het was (nummer en
            naam). Die lijst ziet alleen jij. Een geplakte race
            halen we alleen op als je zelf in de uitslag staat. Andere <MemberNoun plural />{" "}
            in zo&apos;n race zien jouw plek, tijd en W/kg uit de uitslag van Zwift
            (gemiddeld en over je beste 5 en 20 minuten), zoals Zwift die ook zelf
            toont; je gewicht en je eigen rit zien ze niet. Bij een gewone
            Zwift-race of FRR-etappe toont het event vóór de start de{" "}
            <MemberNoun plural /> die zich bij Zwift aanmeldden, met pen, verwachte plek en
            rennerstype van ZwiftRacing. Die halen we van de openbare eventpagina,
            bewaren we een half uur en zien alleen ingelogde leden.
          </li>
          <li id="meetcheck" className="scroll-mt-20">
            <strong>Meetcheck:</strong> elke dag kijken we of een meting van je
            opvalt tegenover wat je eerder reed. Daarvoor gebruiken we gegevens die
            al in het platform staan: van je Strava-ritten met vermogensmeter van
            de laatste zes maanden het vermogen, de hartslag, de rijtijd, of het
            binnen of buiten was en de naam van het apparaat, je FTP-historie, en
            uit de ZRL-uitslagen van Zwift je gewicht en je beste 20 minuten. Valt
            er iets op, dan bewaren we het soort signaal, vanaf wanneer, het
            percentage of verschil in kilo, en het aantal ritten of races en de
            naam van het apparaat. Je krijgt één keer een melding. Je kunt het
            signaal afsluiten met &quot;opgelost&quot; of een toelichting van
            hooguit 280 tekens; die bewaren we bij het signaal. Jij ziet al je
            signalen. Een trainer aan wie je toegang gaf, en wie in de club
            trainers toewijst, ziet alleen de signalen uit je ritten (twee meters
            die het oneens zijn, een nieuw apparaat), ook afgesloten, met je
            toelichting. Een signaal over je racevermogen ziet ook de captain of
            co-captain van je ZRL-team, een week nadat het opkwam, ook afgesloten,
            met je toelichting. Signalen over je gewicht ziet alleen jij. Een
            signaal heeft geen gevolgen voor je opstelling, categorie,
            ranglijsten of badges, en gaat niet naar WTRL, ZwiftPower of Zwift.
            We verwijderen het 60 dagen nadat het niet meer opvalt, en meteen als
            je je account verwijdert.
          </li>
          <li id="meetcheck-tegenstander" className="scroll-mt-20">
            <strong>Meetcheck bij tegenstanders (ook zonder account):</strong> een
            lid dat een ZRL-race meereed, of de captain van dat team, kan in de
            race-analyse een renner uit dezelfde startgroep nakijken die geen
            account bij <ClubShortName />{" "}heeft. Op dat moment rekenen we uit de
            ZRL-uitslagen van Zwift die we al bewaren (alleen races waarin een
            team van de club reed) van die renner de beste 20 minuten in W/kg, de
            verandering van zijn gewicht in procenten en of het vermogen geschat
            is, en tonen we of iets opvalt. Kilo&apos;s tonen we niet. Het doel is
            eerlijke competitie: wie iets ziet, kan het zelf melden bij Zwift of
            WTRL. De grondslag is ons gerechtvaardigd belang en dat van de
            andere renners bij een eerlijke race. We bewaren de uitkomst niet,
            sturen niets naar Zwift of WTRL en de renner krijgt geen bericht. Ben
            je zo&apos;n renner en wil je dat we jouw uitslagen hiervoor niet
            gebruiken, of wil je weten wat we van je hebben, mail dan naar{" "}
            <ClubContactLink className="text-primary underline" />.
          </li>
          <li id="zwb-ds" className="scroll-mt-20">
            <strong><ModuleName module="live_race" /> (live raceoverzicht):</strong> tijdens een Zwift-race
            uit de kalender vragen we bij Zwift van de renners in de startgroep de
            actuele stand op: afstand in de race, snelheid, vermogen, cadans,
            draft, rijtijd en verbruikte energie, met de naam en het gewicht uit
            de startlijst; het gewicht alleen om W/kg te rekenen, het staat
            nergens los. Dat geldt
            ook voor renners zonder <ClubShortName />-account en van andere clubs, en het is wat
            Zwift ook in de game laat zien. Alleen ingelogde leden zien het
            overzicht, met W/kg per renner. Hartslag lezen en bewaren we niet. De
            laatste stand per renner bewaren we hooguit zes uur; daarna wissen we
            hem.
          </li>
          <li id="livestream" className="scroll-mt-20">
            <strong><ModuleName module="livestream" /> (je race streamen op YouTube):</strong>{" "}
            alleen als je zelf YouTube koppelt. Dan bewaren we je kanaal-ID en
            kanaalnaam en, versleuteld, de toegangssleutels van Google waarmee
            de app op jouw kanaal één vaste stream en per race een uitzending
            aanmaakt. Je streamsleutel bewaren we niet. Zet je bij een race een
            stream klaar, dan bewaren we bij die race het nummer van de
            uitzending; ingelogde <MemberNoun plural /> zien de stream met je naam op de
            race, naast de live stand en, zolang hij live is, op het dashboard.
            Of de uitzending live is, vragen we elke paar minuten bij YouTube op
            met het nummer van de uitzending, zonder jouw sleutels, en we bewaren
            die status bij de stream. Gaat de eerste stream van een race live, dan
            krijgen <MemberNoun plural /> die die melding aan hebben een pushbericht met je
            naam en de race. De uitzending zelf staat openbaar op je
            eigen kanaal, met je stem als je een microfoon gebruikt, en in beeld
            ook andere renners met hun Zwift-naam, zoals in de game. Daarvoor
            gebruiken we de YouTube API Services; voor de uitzending gelden de{" "}
            <a href="https://www.youtube.com/t/terms" className="text-primary underline">
              Servicevoorwaarden van YouTube
            </a>{" "}
            en het{" "}
            <a href="https://policies.google.com/privacy" className="text-primary underline">
              Privacybeleid van Google
            </a>
            . De speler in de app komt van youtube-nocookie.com: YouTube zet pas
            cookies als je op afspelen tikt. Ontkoppel je, dan trekken we de
            toestemming bij Google in en wissen we de sleutels; dat kan ook bij
            Google zelf, onder{" "}
            <a
              href="https://myaccount.google.com/permissions"
              className="text-primary underline"
            >
              Apps met toegang tot je account
            </a>
            . Koppel je ook de hulp-app op je computer (om OBS vanaf je telefoon
            te starten), dan bewaren we versleuteld een kanaal en een geheim om
            die app opdrachten te sturen, en de stand van OBS (streamt, klaar of
            niet bereikbaar) met wanneer de app zich laatst meldde. De app stuurt
            alleen die stand; geen beeld en geen bestanden. Zet je OBS vanzelf
            starten aan, dan bewaren we die keuze bij je stream en krijgt de
            hulp-app de geplande starttijd en de naam van die race. De opdrachten lopen
            via Supabase, de databasedienst van de app. Koppel je een tv, dan
            bewaren we bij jou een sleutel voor die tv (alleen als hash), wanneer
            je hem koppelde en wanneer hij laatst keek; de tv toont alleen de
            streams van die avond. Ontkoppel je hem, of kijkt hij 90 dagen niet,
            dan verdwijnt hij. Streams die al bij races staan, blijven staan tot
            je ze weghaalt.
            Bij het opheffen van je account verdwijnt alles, behalve de video&apos;s
            op je eigen kanaal.
          </li>
          <li id="racebriefing" className="scroll-mt-20">
            <strong>Racebriefing (ZRL):</strong> voor een ZRL-race van een
            {" "}<ClubShortName />-team vragen we bij Zwift van iedereen in de startgroep de Zwift
            Racing Score en categorie op, ook van renners zonder <ClubShortName />-account en
            van andere clubs; dat is wat Zwift in de game toont. Bij
            ZwiftRacing.app halen we daarnaast de openbare eventpagina van de
            race op: per renner de rating voor deze race, de verwachte plek, het
            beste vermogen in W/kg over 15 seconden tot 20 minuten en het
            rennerstype. Kent ZwiftRacing de race nog niet, dan halen we per
            renner de vELO1 en het rennerstype van zijn openbare rennerpagina;
            daarvoor vragen we de pagina&apos;s van de Zwift-ID&apos;s in de
            startgroep op. Gewicht en FTP
            nemen we daarvoor niet over. Bij een puntenrace of Race of Truth
            vragen we daarnaast per sprint, KOM en rondesegment (zoals de
            Jarvis Lap) op de route bij Zwift de
            snelste passage van de laatste 90 dagen op van iedereen in de
            startgroep: tijd, gemiddeld vermogen en je gewicht op dat moment. Op
            het racebriefje staat per segment de snelste tijd uit de startgroep,
            met naam en W/kg, en per renner van het eigen team de eigen beste
            tijd met watt en W/kg en de watt die nodig is voor die snelste tijd.
            Bij elke renner van het eigen team staat ook de grens van de divisie
            in watt: de W/kg-grens maal het gewicht dat WTRL gebruikt (zFTP in
            watt gedeeld door zFTP in W/kg).
            Daaruit is het gewicht van teamgenoten af te leiden; het gewicht van
            renners van andere teams tonen we niet. We bewaren deze gegevens
            hooguit 90 dagen. Ingelogde leden zien ze in de briefing, en het
            briefje kan als plaatje worden gedeeld.
            Streamt een lid een ZRL-race, dan toont de overlay tot een minuut
            voor de start een voorprogramma dat de kijkers dus ook zien: per
            renner van het eigen team naam, avatar (niet als je die op je
            profiel verbergt), zMAP van WTRL en beste W/kg over 15 seconden en
            1, 2, 5 en 20 minuten; de verwachte top 5 van de startgroep met naam
            en ploeg (foto alleen van eigen renners); en de verwachte uitslag
            van de ploegen.
          </li>
          <li>
            <strong>Sunday Race Club (MyWhoosh):</strong> doe je mee aan de SRC,
            dan leggen we per maand vast onder welk <ClubShortName />-team je rijdt, in welke race
            en in welke categorie je verwacht te rijden, en per zondag of je kunt.
            Na elke race halen we de openbare uitslag van MyWhoosh op. Daaruit
            bewaren we alleen renners onder een <ClubShortName />-teamnaam, leden die aan hun
            MyWhoosh-account zijn gekoppeld, en renners met precies de naam van een
            lid (als koppelvoorstel voor een beheerder): naam, MyWhoosh-ID, team,
            categorie, plaats en tijd. Vermogen, gewicht en prijzengeld nemen we
            niet over. Van de andere teams bewaren we alleen teamnaam, teamtijd en
            plaats. Ingelogde leden zien dit op de SRC-pagina en bij de race. Een
            beheerder kan je MyWhoosh-ID aan je profiel koppelen; dat ID staat dan
            op je profiel en kun je daar zelf aanpassen.
          </li>
          <li>
            <strong>Zwift-fietsen:</strong> vul je bij Mijn garage in welke frames,
            op welk upgradeniveau, en welke wielen je in Zwift hebt, dan bewaren we
            die lijst om in je pacingplan en in de racebriefing de snelste fiets
            uit je eigen garage te tonen. Alleen jij ziet die lijst; je past hem
            aan of maakt hem leeg op dezelfde plek.
          </li>
          <li>
            <strong>Wielen en banden:</strong> vul je bij Mijn garage per fiets je
            bandbreedte, bandtype, velgtype, fietsgewicht en maximale druk in, dan
            bewaren we die om op Vandaag je bandendruk uit te rekenen. Daarin telt
            ook het gewicht uit je profiel. Alleen jij ziet deze gegevens; je past ze
            aan op dezelfde plek, en ze verdwijnen als de fiets verdwijnt.
          </li>
          <li>
            <strong>Eigen materiaal in de rekenaar:</strong> voeg je in de
            materiaalrekenaar een eigen helm, fiets, wielen of banden toe, dan
            bewaren we de naam en wat je invult (zoals velghoogte, bandbreedte en
            fietsgewicht) om de winst te schatten. Alleen jij ziet dit; je wijzigt
            of verwijdert het in de rekenaar.
          </li>
          <li>
            <strong>Lengte en eigen recepten:</strong> vul je je lengte in, dan
            gebruiken we die om de porties in het receptenboek op jou af te
            stemmen en om in je pacingplan voor een Zwift-event je luchtweerstand
            te berekenen. Je lengte is alleen voor jou zichtbaar, en een recept
            dat je zelf maakt ook, tenzij je het deelt met alle leden. Dan zien
            leden het recept, en je naam en profielfoto als je die aanzet; staan
            die uit, dan toont de app geen naam bij het recept. Haal je een
            recept op van een link, dan haalt onze server die pagina op; de
            receptsite ziet daarbij niet wie je bent. De foto bij zo&apos;n recept
            laadt je browser rechtstreeks van die site. Scan je een barcode voor
            een eigen recept, dan vragen we het product op bij Open Food Facts;
            daarbij gaat alleen de barcode mee, niet wie het vraagt. Markeer je een recept
            als favoriet of als &quot;niet voor mij&quot;, dan bewaren we dat;
            alleen jij ziet het. Stel je een
            eigen recept voor aan de club, dan ziet een beoordelaar het. Na
            goedkeuring ziet elk lid het, met jouw naam erbij. Een dieetfilter
            in het receptenboek wordt niet bewaard. Kies je zelf een recept voor
            een dag in je menu, dan bewaren we welk recept, op welke dag en bij
            welk moment; alleen jij ziet dat. Pas je bij een event je
            voedingsplan aan, dan bewaren we je keuzes per event: de zwaarte, de
            intensiteit, de duur, het vocht en de koolhydraten per uur, en het
            plan dat daaruit volgt. Alleen jij ziet ze; met &quot;Terug naar het
            advies&quot; wis je ze. Na het event zetten we op de eventpagina dat
            plan naast je gereden duur en kJ uit intervals.icu of Strava en, als
            je Naleving aan hebt, wat je bij Tijdens de rit vastlegde. Dat
            rekenen we uit bij het tonen en bewaren we niet apart; alleen jij
            ziet het.
          </li>
          <li>
            <strong>Gezin:</strong> vul je op je profiel in wie er mee-eet
            (aantal volwassenen en kinderen, met een hele of halve portie) en
            bij welke maaltijden, dan bewaren we die aantallen om je
            boodschappenlijstje voor meerdere dagen uit te rekenen. Namen,
            leeftijden of andere gegevens van gezinsleden vragen we niet. Alleen
            jij ziet dit; het staat niet op je profiel voor andere leden en gaat
            niet naar je trainer. Het lijstje zelf wordt niet bewaard: delen,
            kopiëren en afdrukken gebeurt op je eigen apparaat.
          </li>
          <li>
            <strong>Eetdagboek (alleen met opt-in):</strong> wat je eet, leggen
            we alleen vast als je Naleving zelf aanzet en daarvoor tekent. We
            bewaren dan per maaltijd de datum, het moment, de producten en de
            hoeveelheden, en rekenen daaruit je koolhydraten en eiwit. Een
            caloriedoel of je gewichtsverloop hoort daar niet bij. Alleen jij
            ziet je eetdagboek, tenzij je je eigen trainer laat meekijken (een
            aparte toestemming die je weer kunt intrekken); andere leden zien het
            nooit. Je
            kunt pauzeren, losse maaltijden verwijderen en alles wissen; zet je
            Naleving uit, dan verwijderen we het hele eetdagboek. Zoek je een
            verpakt product op met de barcode, dan vragen we het op bij Open Food
            Facts; daarbij gaat alleen de barcode mee, niet wie het vraagt. Zet
            je daarnaast &quot;Tekst herkennen&quot; aan (een aparte
            toestemming), dan gaat je omschrijving van een maaltijd naar {AI},
            dat herkent wat erin zit en de hoeveelheden schat. We houden alleen
            bij wanneer je de herkenning gebruikte, voor
            de daglimiet. Je eetdagboek staat in je data-export.
          </li>
          <li id="protocollen" className="scroll-mt-20">
            <strong>Protocollen (alleen met opt-in):</strong> start je een
            protocol, zoals hittetraining of een supplement voor een wedstrijd,
            dan teken je daar apart voor. We bewaren welk protocol je volgt, de
            start- of wedstrijddatum en welke taken je per dag afvinkt. Bij een
            supplement zegt dat iets over wat je inneemt, en een protocol als
            collageen bij revalidatie laat zien dat je een blessure hebt. Jij en je eigen
            trainer zien het; het bestuur en andere leden niet. Doses rekent de
            app bij het tonen uit het gewicht in je profiel; die worden niet
            apart opgeslagen. Loopt er een trainingsprotocol (hitte of lage
            cadans), dan gaan de naam en de datums mee naar {AI} bij elke
            schemageneratie; voedingsprotocollen gaan niet mee.
            Volg je een hitteprotocol en heb je intervals.icu gekoppeld, dan
            kijken we bij je ritten op hittedagen of er een kerntemperatuur van
            een CORE-sensor in staat. Daarvan bewaren we per rit alleen de
            hoogste waarde, hoeveel minuten je op of boven 38,5 °C was, na
            hoeveel minuten je die drempel haalde, hoe lang je reed en hoeveel
            van de rit de sensor mat; niet de meting zelf. Voldoet de rit aan de
            hittesessie, dan vinkt de app hem voor je af; anders legt hij uit
            waarom niet. Dat oordeel rekent de app zelf uit met vaste regels. Jij en je eigen trainer zien die waarden; ze gaan niet
            naar {AI}.
            Je kunt een protocol altijd stoppen; de gegevens verdwijnen als je
            je account opheft.
          </li>
          <li id="zweettest" className="scroll-mt-20">
            <strong>Zweettest (alleen met opt-in):</strong> vul je een
            zweettest in, dan teken je daar bij de eerste test apart voor. Je
            geeft je gewicht voor en na de rit, hoe lang je reed en hoeveel je
            dronk; de app rekent daaruit je zweetverlies per uur. We bewaren per
            test alleen de datum, de duur, binnen of buiten, of het warm was en
            dat zweetverlies per uur. Je gewicht van voor en na bewaren we niet.
            Het ritplan rekent met je laatste test hoeveel je per uur drinkt en
            hoeveel bidons je meeneemt. Alleen jij ziet je tests; je trainer,
            het bestuur en andere leden niet, en ze gaan niet naar {AI}. Je
            kunt elke test wissen, en ze staan in je data-export.
          </li>
          <li id="houding" className="scroll-mt-20">
            <strong>Houding meten:</strong> meet je je houding met de camera, dan
            verwerkt je browser het beeld op je eigen toestel. Het beeld en de
            metingen gaan niet naar <ClubShortName /> of een ander, en we bewaren er niets van;
            sluit je de pagina, dan is alles weg. De rekenmodellen laadt je
            browser van <ClubShortName /> zelf.
          </li>
          <li id="zwbieb" className="scroll-mt-20">
            <strong><ModuleName module="bibliotheek" />, eerst &ldquo;Wie weet wat&rdquo; (alleen met
            opt-in):</strong> doe je mee of stel je een vraag, dan teken je daar
            apart voor. We bewaren de onderwerpen waar je ervaring mee hebt en
            de spullen die je wilt uitlenen, met je korte toelichting, de tips
            die je plaatst en de gesprekken die je voert, met wanneer je ze las.
            Voeg je zelf een onderwerp of spul toe, dan bewaren we ook dat jij
            het toevoegde; de moderatie ziet dat. Onderwerpen, spullen en tips
            zien goedgekeurde clubleden, met je naam erbij; ze staan niet op je
            openbare profiel. Een gesprek zien alleen jij en
            het andere lid, ook het bestuur niet. Vindt het andere lid een
            bericht van jou in jullie gesprek waardevol, dan kan het dat als tip
            voor de club bewaren, onder jouw naam; je eigen berichten bewaar je
            niet zelf. Het bestuur kan een bericht dat je in een clubgroep
            schreef als tip onder je naam zetten (zie de
            gebruikersvoorwaarden), en een tip verbergen. Krijg je een bericht
            of wordt je antwoord als tip bewaard, dan sturen we een pushmelding
            als je die aan hebt staan; die zegt van wie het komt en over welk
            onderwerp, niet wat erin staat. Een tip op jouw naam kun je altijd
            zelf aanpassen of verwijderen. Er gaat
            niets naar {AI}. Stop je, dan verdwijnen je onderwerpen en spullen; tips en
            gesprekken kun je zelf verwijderen, en alles verdwijnt als je je
            account opheft. Het staat in je data-export.
          </li>
          <li id="qa" className="scroll-mt-20">
            <strong>Q&amp;A, vragen over de app:</strong> stel je een vraag,
            dan bewaren we de tekst, wanneer je hem stelde en voor wie hij is.
            Een vraag voor de club zien goedgekeurde clubleden, met je naam
            erbij, samen met het antwoord. Zet je &ldquo;Alleen voor het
            bestuur&rdquo; aan, dan zien alleen jij en wie vragen mag
            beantwoorden hem. Wie antwoordt, kan een clubvraag ook zo
            afschermen. Bij een antwoord bewaren we wie het schreef en wanneer.
            Wie antwoordt, krijgt een pushmelding dat jij een vraag stelde; jij
            krijgt er een als hij beantwoord is, als je die aan hebt staan. Een
            melding noemt nooit wat er in de vraag of het antwoord staat. Er
            gaat niets naar {AI}. Tik je &ldquo;Ik ook&rdquo; bij een
            clubvraag, dan bewaren we dat: anderen zien alleen hoe vaak een
            vraag gesteld is, wie antwoordt ziet ook door wie. Stel je een
            vraag die er al staat, dan kan wie antwoordt hem samenvoegen: jouw
            vraag verdwijnt en telt als &ldquo;Ik ook&rdquo; bij de vraag die er
            al stond. Vaak gestelde vragen kunnen met het antwoord in de FAQ
            komen; daar staat geen naam bij. Je vraag en je &ldquo;Ik
            ook&rdquo; kun je altijd zelf verwijderen;
            alles verdwijnt als je je account opheft. Het staat in je
            data-export.
          </li>
          <li>
            <strong>Gezondheids­gerelateerde data (alleen met opt-in):</strong>{" "}
            herstel-/wellnessgegevens uit intervals.icu zoals rusthartslag, HRV,
            slaap en readiness. Deze worden alléén gesynchroniseerd als je daar
            expliciet toestemming voor geeft, en zijn alleen voor jou (en een door
            jou aangewezen trainer) zichtbaar. Zet je de opt-in uit of ontkoppel
            je intervals.icu, dan verwijderen we deze gegevens. Je rusthartslag
            gebruiken we ook om de belasting (TSS) te berekenen van een rit zonder
            vermogensmeter, samen met je drempel- en maximale hartslag uit je
            intervals.icu-instellingen. Die TSS zien jij en je trainer, hij gaat
            mee naar de AI-coach en staat in de samenvatting op Strava. Je
            rusthartslag zelf blijft afgeschermd. Zonder opt-in rekenen we met een
            vaste rusthartslag.
          </li>
          <li>
            <strong>Locatiegegevens tijdens live tracking:</strong> als je een
            live rit start, worden je GPS-positie, snelheid, hoogte en afstand
            gedeeld met ingelogde clubleden, en ook je vermogen en cadans als je
            fietscomputer die meet. Je hartslag alleen als je zelf
            &ldquo;Hartslag delen met leden&rdquo; aanzet op Samen fietsen; zet
            je dat uit, dan wissen we de opgeslagen live-hartslag. De publieke
            eventpagina toont alleen je positie en, bij een koers in rondjes, de
            afstand van je fietscomputer. Dit is per rit opt-in en stopt
            automatisch. Koppel je je
            Garmin, dan ontvangen we bij elke rit de LiveTrack-mail die je zelf
            naar je persoonlijke clubadres laat sturen; uit die mail bewaren we
            alleen de link. Koppel je je Wahoo, dan bewaren we je vaste Live
            Track-link, alleen zichtbaar voor jou, en kijken we daarmee of je
            rijdt zodra iemand de live-kaart opent. Zolang de rit loopt halen we
            je posities op bij Garmin of Wahoo. Stoppen kan op Samen fietsen met
            &ldquo;Koppeling stoppen&rdquo; of &ldquo;Ontkoppelen&rdquo;. Op
            hoeveel dagen je live reed (geen locatie of tijden) telt, samen met
            de events waar je ja op zei, mee voor de ranglijst Clubmens op <ClubShortName />{" "}
            Rankings en bij Rider of the month op het dashboard, die alle
            goedgekeurde leden zien. Sta je na afloop van de week bovenaan, dan
            krijg je de weekbadge Clubmens, met dat aantal.
          </li>
          <li>
            <strong>Berichten op je fietscomputer:</strong> de maker van een
            event of een clublid kan je tijdens een rit een kort bericht sturen.
            Dat gaat als melding naar je telefoon en, als je Telegram koppelt,
            via onze Telegram-bot. Bij een Telegram-koppeling bewaren we alleen
            het nummer van je chat met de bot; de tekst van het bericht en de
            naam van de afzender gaan via Telegram naar je toe. Een bericht van
            de organisator staat ook in de livechat van het event; een bericht
            vanaf Samen fietsen bewaren we niet. Uitzetten kan op je profiel,
            ontkoppelen op Samen fietsen of met /stop in Telegram.
          </li>
          <li>
            <strong>Grofmazig bereden gebied (<ModuleName module="blokkenjacht" />):</strong> uit je
            Strava-ritten leiden we af in welke vakken van ongeveer anderhalve
            kilometer je gereden hebt. Die kaart is voor clubleden zichtbaar,
            per lid en voor de club samen. Er staan geen routes of tijden in:
            alleen of een vak wel of niet is aangedaan. Het vak waarin een rit
            begint of eindigt telt nooit mee en de eerste en laatste kilometer
            van elke rit laten we buiten beschouwing, zodat je woonadres er niet
            uit af te leiden is. Zwift-ritten kleuren blokken in de
            Zwift-werelden, los van deze kaart. Daar tellen start en einde wel
            mee, want een virtuele wereld is geen echte plek. Andere
            indoorritten blijven volledig buiten <ModuleName module="blokkenjacht" />. Clubleden zien ook wie per land en per provincie
            de meeste vakken heeft; die krijgt een titel. Voor een land is dat
            Koning of Koningin als je in je profiel een geslacht hebt opgegeven,
            en anders Vorst. Wie je titel ziet, kan daar dus je opgegeven
            geslacht uit afleiden.
          </li>
          <li>
            <strong><ModuleName module="segmenten" />:</strong> van de segmenten en cols die <ClubShortName /> heeft
            uitgekozen bewaren we je besttijd, hoe vaak je ze reed en wanneer.
            Andere goedgekeurde leden zien je naam, tijd en positie in de ranglijst
            per segment. Van ritten via intervals.icu en geüploade GPX-bestanden
            meet <ClubShortName /> die tijd zelf uit het GPS-spoor; hij staat met het label GPS
            in dezelfde ranglijst. Verbreek je je Strava-koppeling, dan vervallen
            je Strava-tijden op de uitgekozen segmenten, tenzij je ervoor kiest je
            ritten te bewaren; cols en eigen GPS-tijden blijven.
          </li>
          <li>
            <strong>Activiteiten- en koppelingsgegevens:</strong> Strava-ritten en
            intervals.icu-trainingsdata, gekoppeld via jouw toestemming. Uit je
            intervals.icu-instellingen bewaren we je FTP, CP, W&apos;, zones en je
            drempel- en maximale hartslag. Geef je
            een trainer toegang, dan ziet die je trainingsbelasting (CTL, form),
            je eFTP en je powercurve, ook in W/kg; daarvoor bewaren we bij een
            afgeronde training je gewicht van dat moment. Van een gereden training
            halen we de vermogensmeting uit intervals.icu op en bewaren we
            hoeveel seconden je per zone reed, per herhaling van het schema je
            gemiddelde vermogen, en bij een lange gelijkmatige rit hoe ver
            vermogen en hartslag uit elkaar liepen; niet de meting zelf. Daaruit
            ziet je trainer suggesties voor zijn feedback, en onder Races de tips
            uit je Zwift-races met je eigen rit erbij (die rit bewaren we niet). Hersteldata blijft afgeschermd tot je de
            aparte opt-in aanzet. Je trekt die toegang zelf weer in op de
            trainingspagina.
          </li>
          <li>
            <strong>Ritten via intervals.icu:</strong> heb je geen Strava-koppeling
            maar wel intervals.icu, of kies je daar zelf voor naast Strava, dan
            halen we elk uur je fietsritten daar op:
            naam, tijd, afstand, hoogtemeters, vermogen, hartslag, cadans, het
            toestel en een vereenvoudigd GPS-spoor. Net als Strava-ritten tellen
            ze mee voor badges, weekstanden, clubstatistieken, cols, <ModuleName module="blokkenjacht" /> en
            je trainingsschema, en zien clubleden ze bij de recente ritten en op
            je profiel. Bij een rit van een Garmin noemen we het toestel, omdat
            intervals.icu dat van ons vraagt. Elke 60 dagen herinneren we je eraan
            intervals.icu even te openen; we bewaren wanneer je dat afvinkt.
          </li>
          <li>
            <strong>Krachttraining uit intervals.icu:</strong> heb je
            intervals.icu gekoppeld, dan tonen we je krachttrainingen en workouts
            van de afgelopen vier weken in het krachtspoor, met datum, naam en
            duur. Een krachttraining telt mee voor het krachtadvies, een workout
            pas als je er spieren bij aantikt. Welke spieren je per training
            aantikt, bewaren we bij die training; dat ziet alleen jij. Voor je
            trainingsschema sturen we de dagen waarop je krachttraining deed, met
            de duur, naar {AI}, zonder je naam en zonder de spieren. Dat geldt ook
            voor de krachtseries die je in <ClubShortName /> afvinkt, en voor de dagen die je
            in je beschikbaarheid als Kracht aanvinkt. Het staat
            in je data-export en verdwijnt als de training uit <ClubShortName /> verdwijnt of
            als je je account opheft.
          </li>
          <li>
            <strong>Zelf geüploade ritten:</strong> upload je activities.csv,
            GPX- of FIT-bestanden, dan bewaren we per rit naam, tijd, afstand en
            hoogtemeters, en bij een GPX of FIT een vereenvoudigd GPS-spoor.
            Vermogen en hartslag uit een FIT-bestand bewaren we niet. Net als
            Strava-ritten tellen ze mee voor badges, weekstanden,
            clubstatistieken, cols, <ModuleName module="segmenten" /> en <ModuleName module="blokkenjacht" />, en zien clubleden
            ze bij de recente ritten en op je profiel.
          </li>
          <li>
            <strong>Doeltijd bij een trainingsdoel:</strong> geef je bij een
            trainingsdoel een doeltijd met een eigen GPX op, dan bewaren we alleen
            het hoogteprofiel (afstand en helling), geen kaart of coördinaten,
            plus de prognoses die we daaruit berekenen.
          </li>
          <li>
            <strong>Coachchat:</strong> in de trainingsruimte kun je vragen stellen
            over je schema en over je trainingsdata. Je vraag, het antwoord van de
            AI-coach en de reacties van je trainer worden bewaard als één doorlopend
            gesprek. Alleen jij en de trainers die jij hebt aangewezen kunnen het
            lezen — het bestuur en communitybeheer niet. Je bericht gaat naar {AI}{" "}
            om het antwoord te maken, samen met je schema, je doel, je belasting, je
            gereden ritten van de laatste drie maanden (met de titel die je er zelf
            aan gaf, duur, afstand, hoogtemeters, vermogen en hartslag), je FTP,
            FTP-tests en vermogenscurve, en je CTL/ATL/TSB uit intervals.icu als je
            die hebt gekoppeld. Je hersteldata gaat alleen mee als je de aparte
            opt-in aan hebt staan. Vink je aan dat een bericht je schema raakt, dan
            gaat de tekst ook mee naar de eerstvolgende schemaherziening. Je eigen berichten kun je verwijderen; het gesprek
            staat verder in je data-export en verdwijnt als je je account opheft.
            Zet er geen gegevens in die je niet met je trainer of met {AI} wilt
            delen.
          </li>
          <li>
            <strong>Weekoverzicht:</strong> op zondagavond zie je een terugblik
            op je week. We bewaren per week een samenvatting van je ritten,
            schema, belasting, vermogen, teamuitslagen (in een ZRL-race ook je
            plek en punten tegenover de verwachting, en de punten of W/kg van je
            ploeggenoten zonder naam), voedings- en
            corelogboek en clubritten, je <ModuleName module="rennersniveau" />-steen (klasse, punten en
            het onderdeel waar je het meest wint, uit je bewaarde weeksteen), en of je het
            overzicht hebt gezien. Alleen jij kunt het lezen, ook als je je
            steen niet met leden deelt. Gebruik je <ClubText text="{beter}" /> voor je training, dan
            gaat die samenvatting zonder je naam en zonder je steen naar {AI} om het oordeel van
            de coach te schrijven, samen met je beschikbaarheid, trainingen en
            events van de week erna. Het staat in je data-export en verdwijnt
            als je je account opheft.
          </li>
          <li>
            <strong>AI-verbruik:</strong> bij elke vraag aan {AI} (een schema,
            de coach, het weekoverzicht, een pacingplan of een maaltijd
            herkennen) bewaren we voor wie hij was, wat voor vraag het was, of
            je er zelf om vroeg of dat de app het deed, hoeveel tekst er heen en
            terug ging en wat dat kostte. Wat je vroeg en wat het antwoord was,
            bewaren we hier niet. Het bestuur ziet dit per lid, om te weten waar
            de kosten van de app zitten. We bewaren het dertien maanden. Het staat
            in je data-export; hef je je account op, dan blijven alleen de
            bedragen staan, zonder je naam.
          </li>
          <li id="zwbriljant" className="scroll-mt-20">
            <strong><ModuleName module="rennersniveau" />:</strong> bij Stats zie je je niveau als
            edelsteen, met een score in punten. Daarvoor gebruiken we wat je al
            met ons deelt: je vermogenscurve, vermoeide curve en CTL uit
            intervals.icu, je Zwift Racing Score via je Zwift-ID, je ritten
            en je schema voor de consistentie, en je opgegeven
            geslacht (de normen voor vrouwen zijn anders). Reed je de
            durability-test, dan zoeken we de dag daarvan op in je schema of in het
            protocol en halen we de vermogenscurve van die dag op bij intervals.icu. Vink je een race aan als
            test, dan bewaren we welke race en de dag. Heb je intervals.icu
            gekoppeld, dan maken we elke week je steen, ook als je <ModuleName module="rennersniveau" /> zelf
            nooit opent: we bewaren per week je score, je punten per onderdeel, je
            consistentie (een getal van 0 tot 1), per bron alleen óf die er
            was, en of durability uit de test of uit je ritten kwam. Geen watts, W/kg, gewicht, CTL of ZRS. De eerste keer maken we
            per maand een terugblik over je hele historie in intervals.icu, en
            zoeken we via je Zwift-ID in je eerdere race-uitslagen bij Zwift je
            Racing Score van toen op. Die bewaren we per race (de score vóór en na
            de race), zodat we hem niet opnieuw hoeven op te zoeken;
            daarna verversen we je vermogensprofiel na een nieuwe rit en
            minstens één keer per week, en je Racing Score één keer per week. Alle goedgekeurde leden zien standaard je laatste score,
            je punten per onderdeel en je consistentie (geen metingen) en kunnen
            die naast hun eigen steen zetten. Op <ClubShortName />{" "}Rankings zien zij ook hoeveel
            punten je score sinds vorige week steeg, en bij Rider of the month op
            het dashboard hoeveel sinds vorige maand, met je score van toen en van
            nu (Groeibriljant). Steeg je in een week het meest, dan krijg je de
            weekbadge Groeibriljant, met de punten die erbij kwamen; zet je het
            delen uit, dan verdwijnen die badges. Wil je dat niet, zet dan
            &ldquo;Mijn <ModuleName module="rennersniveau" />-steen delen met leden&rdquo; in je profiel uit:
            dan is je steen meteen voor niemand anders meer te zien, en zie je
            zelf ook de stenen van andere leden niet. Voor het <ClubShortName />-gemiddelde tellen we de laatste score van
            iedereen met <ModuleName module="rennersniveau" /> mee, ook als je niet deelt. Heb je in je profiel een
            geslacht opgegeven, dan tel je ook mee in het gemiddelde voor mannen of voor
            vrouwen. Elk gemiddelde is anoniem en verschijnt pas vanaf vijf leden. Er gaat niets naar{" "}
            {AI} of een andere partij. Het staat in je data-export en
            verdwijnt als je je account opheft.
          </li>
          <li id="zwbekers" className="scroll-mt-20">
            <strong><ModuleName module="bekers" />:</strong> een lid kan een prestatie voordragen voor
            een beker in de prijzenkast, van zichzelf, van een ander lid of van
            een team. We bewaren wie voordroeg, voor wie, het team (en de leden
            die meereden), de titel, de datum, het verhaal, het ontwerp van de
            beker, een eventuele foto en link naar de uitslag, en wat het bestuur
            besloot, met een eventuele notitie. Zolang het bestuur nog niet
            besliste, zien alleen wie voordroeg en het bestuur de voordracht; de
            winnaars krijgen hem niet te zien. Een toegekende beker zien alle
            goedgekeurde leden, met de namen van de winnaars, in de kast en op
            het profiel van elke winnaar. Op je profiel volgen je bekers de
            zichtbaarheid van je badges; in de kast staat je naam altijd bij de
            beker. Niet op je publieke profiel. Leden kunnen onder een beker
            feliciteren; die felicitaties zien alle goedgekeurde leden. Foto&apos;s
            staan in een besloten opslag en zijn alleen te zien voor wie de beker
            mag zien. Wil je niet (meer) bij een beker staan, of moet een foto
            weg, vraag het bestuur (zie &ldquo;Je rechten&rdquo;). Hef je je
            account op, dan verdwijnen je naam bij een beker en je felicitaties;
            een beker die je zelf voordroeg blijft staan, zonder je naam. Er gaat
            niets naar {AI} of een andere partij. Je voordrachten, bekers en
            felicitaties staan in je data-export.
          </li>
          <li id="clubverhaal" className="scroll-mt-20">
            <strong>Clubverhaal:</strong> een lid kan een anekdote of verhaal
            met hooguit zes foto&apos;s insturen voor het verhaal van <ClubShortName /> op{" "}
            <Link href="/verhaal" className="underline">/verhaal</Link>. We bewaren de
            titel, de hoofdstukken met hun tekst en gekozen scène, het jaar, een
            eventuele <ClubText text="{beker}" />, de
            foto&apos;s met onderschrift, wie het schreef en wat het bestuur
            besloot, met een eventuele notitie. Zolang het bestuur het nog niet
            plaatste, zien alleen jij en wie verhalen plaatst het. Een geplaatst
            verhaal staat op een openbare pagina: iedereen kan het lezen, ook
            zonder in te loggen, met je naam erbij. Zet er daarom niets in wat
            niet openbaar mag, en vraag wie op een foto staat of dat goed is.
            Foto&apos;s staan in een besloten opslag; de pagina toont ze met
            links die na een uur verlopen. Je kunt je verhaal altijd zelf
            weghalen, ook als het geplaatst is; sta je op een foto bij het
            verhaal van een ander en wil je dat niet, vraag het bestuur (zie
            &ldquo;Je rechten&rdquo;). Hef je je account op, dan verdwijnen je
            verhalen en hun foto&apos;s. Er gaat niets naar {AI} of een andere
            partij. Je verhalen staan in je data-export.
          </li>
          <li>
            <strong>Persoonlijke voorkeuren:</strong> op het tabblad
            Uitgangspunten, of met het vinkje &ldquo;Onthoud als voorkeur&rdquo; in
            de coachchat, kun je vastleggen wat je schema over jou moet weten. De
            trainers die jij hebt aangewezen kunnen dat ook voor jou doen. We
            bewaren de tekst, wie hem schreef en wanneer. Alleen jij en die
            trainers kunnen de voorkeuren lezen — het bestuur en communitybeheer
            niet. Ze gaan mee naar {AI} bij elke schemageneratie en bij
            antwoorden in de coachchat. Je kunt elke voorkeur weghalen, ook
            een die je trainer schreef; ze staan in je data-export en verdwijnen
            als je je account opheft. Zet er geen gegevens in die je niet met je
            trainer of met {AI} wilt delen.
          </li>
          <li>
            <strong>Terugschrijven naar Strava:</strong> koppel je Strava met het
            recht om je activiteiten te wijzigen, dan zet <ClubShortName /> na een rit een
            samenvatting onderaan de omschrijving van die rit. Daarin staan je
            geplande en gedetecteerde trainingstype, de duur, de belasting (TSS)
            en het verschil met het plan, je gereedscore, je fitness-richting en
            een tip die uit die gegevens volgt. Deel je je <ModuleName module="rennersniveau" />-steen met
            leden, dan staan ook je klasse, je punten en de punten tot de
            volgende klasse erin, en soms het onderdeel waar je het meest wint; deel je hem niet,
            dan staat er je CTL. Wie jouw Strava-activiteit kan zien, kan die
            samenvatting dus ook zien. Je onderliggende hersteldata (slaap, HRV,
            hartslag) komt er nooit in, alleen wat we daaruit berekenen: je
            gereedscore en, bij een rit zonder vermogensmeter, de belasting. Je
            eigen tekst in de omschrijving laten we staan, en verwijder je de
            samenvatting, dan zetten we hem niet terug. Wil je dit helemaal niet,
            koppel Strava dan opnieuw zonder het wijzigrecht, of verbreek de
            koppeling.
          </li>
          <li>
            <strong>Agenda-abonnement:</strong> maak je op je profiel een
            agendalink aan, dan leest je agenda-app (zoals Google Agenda, Outlook
            of Apple Agenda) via die link de events waar je ja op zei, de
            teamraces waarvoor je bent opgesteld en je geplande trainingen. Die
            aanbieder bewaart ze dan volgens zijn eigen voorwaarden. Iedereen met
            de link kan hetzelfde lezen, dus deel hem niet. We bewaren de link en
            wanneer hij voor het laatst is opgehaald. Je kunt hem op je profiel
            vervangen of intrekken; bij het opheffen van je account verdwijnt hij.
          </li>
          <li id="koppelingen" className="scroll-mt-20">
            <strong>Hulp bij koppelingen:</strong> wie in de club de koppelingen
            beheert (standaard het bestuur en communitybeheer), ziet per lid
            welke koppelingen aanstaan en of ze werken: Strava, intervals.icu,
            je Zwift-ID, Telegram, meldingen, je agendalink en live volgen. Dat
            is wanneer er voor het laatst is opgehaald of gesynchroniseerd, een
            eventuele foutmelding, het soort toestel waarop je meldingen krijgt
            (zoals iPhone of Windows), wanneer je voor het laatst in de app was
            en wanneer je laatste rit was. Je sleutels, tokens, je Telegram-chat
            en de links zelf zien zij niet. Zo kunnen we je helpen als iets niet
            werkt. Mist er een koppeling, dan kunnen ze je een melding in de app
            sturen met wat je daardoor mist. We bewaren die melding met wanneer
            hij verstuurd is, door wie, en wanneer je hem zag of alsnog
            koppelde, zolang je lid bent.
          </li>
          <li>
            <strong>Door jou geplaatste inhoud:</strong> RSVP&apos;s, chatberichten,
            ritverslagen, reacties, polls en geüploade foto&apos;s.
          </li>
          <li>
            <strong>Openbare Instagram-posts waarin de club is getagd:</strong> tag
            je @zwb_cycling op een foto in een openbare post, dan tonen we die post
            met je Instagram-naam aan ingelogde clubleden op het dashboard en bij
            Media. We halen dit op via Instagram en koppelen het niet aan je
            {" "}<ClubShortName />-profiel. Haal je de tag of de post weg, of zet je je account op
            privé, dan verdwijnt hij binnen een uur. Het bestuur kan een post ook
            verbergen.
          </li>
          <li>
            <strong>Gezondheidsgegevens (alleen met jouw uitdrukkelijke toestemming):</strong>{" "}
            als je het klachtenlogboek aanzet, leggen we per dag vast hoeveel last
            je hebt, welke klachten je aanvinkt, of het de eerste dag van je
            menstruatie is, en een eventuele notitie. Ook je herstelwaarden uit
            intervals.icu (HRV, rust-hartslag, slaap) vallen hieronder. Het
            geslacht op je profiel is optioneel en kun je leeg laten.
          </li>
        </ul>
      </Section>

      <Section title="3. Waarom en op welke grondslag">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Gezondheidsgegevens: uitdrukkelijke toestemming</strong>{" "}
            (artikel 9 lid 2 sub a AVG). Het klachtenlogboek staat standaard uit
            en verwerkt niets tot jij het zelf aanzet. Alleen jij ziet wat erin
            staat — je trainer en het bestuur niet. Je trainingsschema gebruikt
            er hooguit een samengevat signaal uit (&quot;lagere belastbaarheid deze
            week&quot;), nooit losse klachten. Je kunt je toestemming op elk moment
            intrekken door het logboek uit te zetten.
          </li>
          <li>
            <strong>Uitvoering van het lidmaatschap</strong> (gerechtvaardigd belang
            / overeenkomst): kalender, teams, uitslagen, community en het tonen van
            je profiel aan andere leden.
          </li>
          <li>
            <strong>Toestemming</strong> (art. 6 lid 1a, en art. 9 voor
            gezondheidsdata): wellness-synchronisatie en live tracking gebeuren
            alleen na jouw uitdrukkelijke opt-in. Je kunt die toestemming altijd
            intrekken.
          </li>
          <li>
            <strong>Wettelijke verplichting / beveiliging:</strong> beperkte
            logging en een audit-log voor gevoelige wijzigingen.
          </li>
        </ul>
      </Section>

      <Section title="4. Hoe lang we gegevens bewaren">
        <ul className="list-disc space-y-1 pl-5">
          <li>Live GPS-posities worden na 30 dagen automatisch verwijderd.</li>
          <li>
            Je <ModuleName module="blokkenjacht" /> worden mee verwijderd als je account wordt verwijderd.
          </li>
          <li>
            Profiel-, activiteiten- en communityinhoud bewaren we zolang je lid
            bent. Bij het verwijderen van je account worden deze gegevens gewist.
          </li>
          <li>
            Je kunt je Strava-koppeling op elk moment verbreken. Je kiest dan
            zelf of we de opgehaalde Strava-ritten, hun segmenttijden en fietsen
            verwijderen of bewaren. Bewaar je ze, dan blijven ze staan zolang je
            lid bent en zien clubleden ze zoals voorheen; wil je ze later alsnog
            weg, vraag het bestuur (zie &ldquo;Je rechten&rdquo;). Badges en
            {" "}<ModuleName module="blokkenjacht" /> blijven in beide gevallen staan. Stap je van Strava over naar intervals.icu,
            dan blijven je Strava-ritten staan, net als bij bewaren, en komen
            nieuwe ritten via intervals.icu.
          </li>
          <li>
            Je kunt ook je intervals.icu-koppeling op elk moment verbreken. We
            halen dan niets nieuws meer op, maar wat al binnen is blijft bewaard
            zolang je lid bent: je ritten, je trainingsbelasting, je tijd per
            zone en de gereedscore bij afgeronde trainingen. Zo blijven je
            historie, je schema en je trainer ermee werken, ook als je later
            opnieuw koppelt. Je herstelwaarden (zoals HRV, rusthartslag en slaap)
            verwijderen we wel, zodra je ontkoppelt of de opt-in uitzet. Wil je
            dat ook de rest weg is, verwijder dan je account of vraag het
            bestuur (zie &ldquo;Je rechten&rdquo;).
          </li>
          <li>
            Het aantal Strava-koppelingen is beperkt. Daarom houden we bij wanneer
            je voor het laatst in de app was. Ben je 90 dagen niet geweest, dan
            verbreken we je Strava-koppeling en ruimen we de opgehaalde ritten op;
            twee weken vooraf krijg je een melding. Badges en <ModuleName module="blokkenjacht" /> blijven
            staan.
          </li>
          <li>
            Je klachtenlogboek blijft staan zolang jij het bewaart. Je kunt losse
            dagen verwijderen en het logboek uitzetten; bij het verwijderen van je
            account wordt alles gewist.
          </li>
        </ul>
      </Section>

      <Section title="5. Met wie we gegevens delen (verwerkers)">
        <p>
          We verkopen je gegevens nooit. Voor het functioneren van het platform
          gebruiken we dienstverleners die als verwerker optreden:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Supabase</strong> — database, authenticatie en opslag (hosting
            in de EU).
          </li>
          <li>
            <strong>Netlify</strong> — hosting van de webapplicatie.
          </li>
          <li>
            <strong>Strava</strong> en <strong>intervals.icu</strong> — alleen als
            je deze koppelt, voor je eigen activiteiten- en trainingsdata.
          </li>
          <li>
            <strong>{AI === "Anthropic" ? "Anthropic (Claude)" : "OpenAI"}</strong> — voor het genereren van
            concept-trainings­schema&apos;s en pacingplannen, voor de antwoorden in de coachchat en het
            oordeel in het weekoverzicht, en als je dat aanzet voor het herkennen van een maaltijd uit
            een omschrijving. Meegestuurd worden relevante trainingscontext — waaronder je gereden
            ritten en je vermogensgegevens — en, bij de chat, de tekst die je zelf typt; geen directe
            identificatiegegevens waar vermijdbaar.
            {AI === "Anthropic" && " Anthropic gebruikt deze gegevens niet om zijn modellen te trainen."}
          </li>
          <li>
            <strong>Mapbox/OpenStreetMap</strong> (kaarten), <strong>Resend</strong>{" "}
            (e-mail, ook het ontvangen van je LiveTrack-mail), <strong>Telegram</strong>{" "}
            (alleen als je die koppelt, voor berichten op je fietscomputer), <strong>Mollie</strong> (eventuele betalingen),
            web-push-diensten (notificaties), en embeds van YouTube/Spotify.
          </li>
        </ul>
      </Section>

      <Section title="6. Beveiliging">
        <p>
          We beschermen je gegevens met toegangsbeveiliging op rij-niveau
          (RLS), versleuteling at rest van gekoppelde tokens/sleutels,
          beveiligings-headers, bescherming tegen misbruik (rate limiting) en een
          audit-log voor gevoelige wijzigingen. Toegang tot gevoelige data is
          beperkt tot jezelf en, waar van toepassing, een door jou aangewezen
          trainer of een beheerder.
        </p>
      </Section>

      <Section title="7. Je rechten">
        <p>Je hebt op grond van de AVG het recht om:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            je gegevens <strong>in te zien en te downloaden</strong> — via{" "}
            <Link href="/profiel?weergave=bewerken" className="text-primary underline">
              je profiel
            </Link>{" "}
            (&ldquo;Download mijn gegevens&rdquo;);
          </li>
          <li>
            je gegevens te laten <strong>corrigeren</strong> — pas je profiel aan;
          </li>
          <li>
            je account en gegevens te laten <strong>verwijderen</strong> (recht op
            vergetelheid) — via je profiel;
          </li>
          <li>
            <strong>toestemming in te trekken</strong> voor wellness-sync of live
            tracking, en <strong>bezwaar</strong> te maken tegen verwerking.
          </li>
        </ul>
        <p>
          Ook kun je een klacht indienen bij de Autoriteit Persoonsgegevens.
        </p>
      </Section>

      <Section title="8. Cookies">
        <p>
          Dit platform gebruikt alleen functionele cookies: om ingelogd te
          blijven, en om te onthouden of je vermogen in watt of in W/kg wilt
          zien. Die laatste bevat alleen die keuze en blijft op je eigen
          apparaat. We gebruiken geen tracking- of advertentiecookies, dus er is
          geen cookietoestemmingsbanner nodig.
        </p>
      </Section>

      <footer className="border-t pt-6 text-sm">
        <BackLink href="/" label={<ClubName />} />
      </footer>
    </main>
  );
}
