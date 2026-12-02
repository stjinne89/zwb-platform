import Link from "next/link";
import {
  CheckCircle2,
  FileText,
  Gauge,
  HeartPulse,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  DATA_FRESHNESS_HELP,
  INTERVALS_CONNECT_STEPS,
} from "../_data";
import { BriljantHelp } from "./briljant";
import { GuideCards } from "./guide-cards";
import { HelpVideoLink } from "./help-video";
import { StravaSummaryExample } from "./strava-summary-example";
import { ClubShortName, ClubText, MemberNoun, ModuleName } from "@/components/club-texts-provider";

export function TrainingHelp() {
  return (
    <>
      <GuideCards ids={["training"]} />

      <section
        id="trainingsruimte"
        className="scroll-mt-20 rounded-lg border bg-card/90 p-5"
      >
        <header className="flex items-start gap-2">
          <HeartPulse className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <h2 className="font-semibold">
              Form, herstel en je{" "}<ClubText text="{advies}" />
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Deze waarden beantwoorden verschillende vragen. Daarom kunnen ze
              van elkaar afwijken zonder dat de data fout is. <ClubShortName /> voegt ze samen
              in één praktisch advies:{" "}
              <strong className="text-foreground"><ClubText text="{adviesnaam}" /></strong>, met vijf
              niveaus van &ldquo;doe niks&rdquo; tot topvorm.
            </p>
          </div>
        </header>

        <div id="intervals-koppelen" className="mt-5 scroll-mt-20 rounded-md border bg-background p-4">
          <h3 className="text-sm font-semibold">intervals.icu koppelen</h3>
          <ol className="mt-3 space-y-2 text-sm text-muted-foreground">
            {INTERVALS_CONNECT_STEPS.map((step, index) => (
              <li key={step} className="flex gap-2">
                <span className="font-semibold text-foreground">{index + 1}.</span>
                <span><ClubText text={step} /></span>
              </li>
            ))}
          </ol>
          <a
            href="https://intervals.icu/settings#api"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex text-sm font-medium text-primary hover:underline"
          >
            Open intervals.icu API-instellingen
          </a>
          <HelpVideoLink video="intervals-koppelen" className="mt-2 flex w-fit" />
        </div>

        <div className="mt-5 rounded-md border bg-background p-4">
          <h3 className="text-sm font-semibold">Data blijft achter of komt niet binnen</h3>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            {DATA_FRESHNESS_HELP.map((item) => (
              <li key={item} className="flex gap-2">
                <span aria-hidden>·</span>
                <span><ClubText text={item} /></span>
              </li>
            ))}
          </ul>
          <Link
            href="/zwbeter-worden/belasting"
            className="mt-3 inline-flex text-sm font-medium text-primary hover:underline"
          >
            Bekijk wanneer je data voor het laatst is opgehaald
          </Link>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          <article className="rounded-md border bg-background p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <TrendingUp className="size-4 text-primary" />
              Form
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Form is de trainingsbalans uit intervals.icu:
              <strong className="text-foreground"> CTL min ATL</strong>. CTL is
              je belasting over langere tijd en ATL je recente belasting.
              Negatief betekent dus dat je recent relatief veel hebt getraind.
              Het zegt niet rechtstreeks hoe je hebt geslapen of hoe je lichaam
              vandaag reageert.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Staat er een schema, dan lopen CTL, ATL en Form op Vandaag en Belasting als
              stippellijn zes weken door: waar ze uitkomen als je de geplande
              trainingen rijdt, met de geschatte TSS per training en rustdagen
              als nul. Rij je meer of minder, dan schuift de lijn mee.
            </p>
          </article>

          <article className="rounded-md border bg-background p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <HeartPulse className="size-4 text-primary" />
              Hersteltrend en readiness
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              De hersteltrend vergelijkt het gemiddelde van je HRV en
              rusthartslag over de laatste week met je eigen normale band: wat
              je de dertig dagen daarvoor gewoon was, met een marge die past bij
              hoe sterk jouw metingen schommelen. Slaap, de readiness van vandaag
              en hoe je je ritten van de laatste dagen beoordeelde, wegen mee.
              Readiness is een dagsignaal uit intervals.icu; HRV, rusthartslag
              en slaap worden als zevendaagse trend bekeken. Een gunstige HRV
              kan daardoor naast een middelmatige readiness staan. Meer in de
              kennisbank:{" "}
              <Link href="/zwbeter-worden/kennis/herstel-meten" className="underline">
                Herstel meten
              </Link>
              .
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Is de readiness van vandaag nog niet binnen, dan zie je de laatste
              meting met de datum erbij, maar die telt niet mee in je advies. Pas
              je je training van vandaag aan, dan haalt <ClubShortName /> eerst je nieuwste
              hersteldata op. Heb je vandaag al gereden, dan komt er geen tweede
              training op die dag bij.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Als je hersteldata deelt, gebruikt <ClubShortName /> slaap, HRV en rusthartslag
              uit intervals.icu voor trainingsplanning. Alleen jij en je trainer
              zien deze data.
            </p>
          </article>

          <article className="rounded-md border bg-background p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Gauge className="size-4 text-primary" />
              <ClubText text="{adviesnaam}" />
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              <ClubShortName /> combineert belasting en herstel tot één advies in vijf
              niveaus. Een Form van -30 of lager of een readiness onder de 50
              duwt je naar een laag niveau (rust/herstel). Readiness 50-69 telt
              als matig. Pas wanneer belasting én herstel gunstig zijn, klim je
              naar de hoogste niveaus met ruimte voor kwaliteit. Dezelfde
              grenzen gebruikt je schema.
            </p>
          </article>
        </div>

        <div className="mt-4 space-y-2">
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3">
            <p className="text-sm font-semibold">DOE NIKS</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Je bent aan het overtrainen, geef je partner even wat aandacht
              ofzo.
            </p>
          </div>
          <div className="rounded-md border border-orange-500/40 bg-orange-500/10 p-3">
            <p className="text-sm font-semibold">RICHT OP HERSTEL</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Ga maar lekker vogeltjes kijken.
            </p>
          </div>
          <div className="rounded-md border border-zwb-petrol/50 bg-zwb-petrol/10 p-3">
            <p className="text-sm font-semibold">ALLEEN DUUR</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Je mag wel gaan fietsen, maar geen heftige intervallen.
            </p>
          </div>
          <div className="rounded-md border border-zwb-teal/50 bg-zwb-teal/10 p-3">
            <p className="text-sm font-semibold">FRIS GENOEG</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Ga er maar lekker op uit en blokjes mogen ook, vergeet de chocomelk
              niet na afloop.
            </p>
          </div>
          <div className="rounded-md border border-zwb-gold/50 bg-zwb-gold/10 p-3">
            <p className="text-sm font-semibold">BETER WORDT HET NIET</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Alles mag, probeer die andere <MemberNoun plural /> er vandaag maar vanaf te
              rijden.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-md border bg-background p-4 text-sm text-muted-foreground">
          <strong className="text-foreground">Voorbeeld:</strong> Form -14,
          readiness 66 en een goede HRV-trend betekent niet dat je volledig fris
          bent. De HRV is positief, maar recente trainingsbelasting en
          middelmatige readiness houden je in het middensegment. Je{" "}
          <ClubText text="{advies}" /> wordt dan niveau 3 &ldquo;ALLEEN DUUR&rdquo;.
        </div>

        <div className="mt-4 rounded-md border bg-background p-4">
          <h3 className="text-sm font-semibold">Coachchat</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Snap je niet waarom er vandaag negentig minuten staat terwijl je twee
            uur hebt? Vraag het in de coachchat. De coach kent je schema, je doel
            en de &ldquo;Let op&rdquo;-regels die bij je schema horen, en legt uit
            waarom er staat wat er staat. Hij verandert zelf niets.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Hij kent ook je trainingsdata: je laatste ritten met hun belasting, je
            belasting per week, je FTP, FTP-tests en vermogenscurve, wat je van je
            schema werkelijk reed, en je CTL, ATL en TSB als je intervals.icu hebt
            gekoppeld. Vragen als &ldquo;hoeveel reed ik de afgelopen maand?&rdquo;
            of &ldquo;was zaterdag zwaar genoeg?&rdquo; kunnen dus ook. Wat nog niet
            uit Strava binnen is, ziet hij niet. Intensiteit (IF) rekenen we alleen
            uit bij een echte vermogensmeter; zonder meter komt de belasting (TSS)
            uit je hartslag, als je intervals.icu hebt gekoppeld. Elke rit rekent
            met de FTP die op die dag gold, dus een nieuwe FTP verandert de
            belasting van eerdere ritten niet.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Vragen over trainen, voeding of kracht beantwoordt hij met de
            kennisbanken van <ClubShortName />, met een link naar het artikel waar zijn antwoord
            op steunt. Zegt de kennisbank er niets over, dan zegt hij dat erbij.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Vink je <strong className="text-foreground">Dit raakt mijn schema</strong>{" "}
            aan, dan vraagt je bericht een herziening aan en gaat de tekst mee naar
            de volgende versie van je schema. Die start meteen, of die nacht als je
            schema vandaag al is herzien. Handig voor dingen die de app niet
            kan zien: een week ziek geweest, een doel dat verschuift.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Met <strong className="text-foreground">Onthoud als voorkeur</strong>{" "}
            leg je je bericht blijvend vast: het gaat dan in elk volgend schema
            mee. Zie{" "}
            <Link href="/hulp/schema#uitgangspunten" className="underline hover:text-primary">
              uitgangspunten
            </Link>
            .
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Het gesprek blijft staan en de trainers die jij hebt aangewezen lezen
            het terug en kunnen erin reageren. Het bestuur niet. Over pijn,
            blessures of ziekte geeft de coach geen advies; daarvoor ga je naar je
            trainer of een arts.
          </p>
          <Link
            href="/zwbeter-worden/coach"
            className="mt-3 inline-flex text-sm font-medium text-primary hover:underline"
          >
            Open de coachchat
          </Link>
        </div>

      </section>

      <section
        id="vermogen"
        className="scroll-mt-20 rounded-lg border bg-card/90 p-5"
      >
        <header className="flex items-start gap-2">
          <Zap className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <h2 className="font-semibold">Mijn vermogen en de powercurve</h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              De powercurve toont je beste gemiddelde vermogen voor iedere duur
              binnen de gekozen periode. Je eigen curve komt live uit
              intervals.icu.
            </p>
          </div>
        </header>

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <article
            id="watt-wkg"
            className="scroll-mt-20 rounded-md border bg-background p-4 lg:col-span-2"
          >
            <h3 className="text-sm font-semibold">Watt, W/kg of % FTP</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Met de knop Watt / W/kg / % FTP bovenaan <ModuleName module="training" /> kies je hoe
              vermogen overal in de trainingsruimte staat: je FTP, de
              testuitslagen, de doelen in de blokken en het vermogen van gereden
              trainingen. De keuze geldt op dit apparaat. W/kg rekent met het
              gewicht uit je profiel; staat daar niets, dan blijft het watt. Een
              training die je vanaf september 2026 afrondt, onthoudt je gewicht
              van die dag; oudere trainingen en testuitslagen rekenen met je
              huidige gewicht. De doelen in de blokken rekenen we om met de FTP
              uit je profiel, welke vorm de training zelf ook gebruikt; staat
              daar geen FTP, dan zie je het doel zoals het is opgeschreven.
              % FTP geldt alleen voor die doelen: je FTP, testuitslagen en
              gereden vermogen staan dan in watt. Bekijkt je trainer jouw
              schema, dan rekent die met jouw gewicht en FTP.
            </p>
          </article>

          <article className="rounded-md border bg-background p-4">
            <h3 className="text-sm font-semibold">De grafiek gebruiken</h3>
            <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>
                  Kies 6 weken of 90 dagen voor je recente vorm, of all-time voor
                  je beste vermogens uit je volledige Intervals-historie.
                </span>
              </li>
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>
                  Beweeg over de lijn voor de exacte duur en waarde. Watt toont
                  je beste absolute vermogen. Voor je eigen W/kg-lijn gebruikt
                  {" "}<ClubShortName /> het historische W/kg-record dat Intervals voor die duur
                  heeft opgeslagen, dus met het gewicht rond die prestatie.
                </span>
              </li>
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>
                  Korte duren zeggen meer over sprint en punch; 5-20 minuten
                  over VO2max, klimmen en tijdritvermogen.
                </span>
              </li>
            </ul>
          </article>

          <article className="rounded-md border bg-background p-4">
            <h3 className="text-sm font-semibold">Vergelijken met <ClubShortName /></h3>
            <p className="mt-2 text-sm text-muted-foreground">
              De <ClubShortName />-mediaan en ledenkeuze gebruiken de volledige
              gesynchroniseerde 90-daagse powercurve van leden met een
              voltooide intervals.icu-koppeling. Daardoor vergelijk je niet
              alleen 15s, 30s, 1m, 2m, 5m, 10m en 20m, maar de hele lijn.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Profielen die nog niet opnieuw zijn gesynchroniseerd na deze
              uitbreiding vallen tijdelijk terug op die zeven vaste waarden.
              Na een nieuwe sync wordt hun volledige curve opgeslagen. Alleen
              ingelogde <ClubShortName />-leden kunnen deze vergelijking zien.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Volledig gesynchroniseerde W/kg-curves gebruiken de historische
              W/kg-records van Intervals per duur. Oude fallback-profielen
              gebruiken tot hun volgende sync het laatst gesynchroniseerde
              gewicht.
            </p>
          </article>
        </div>

        <div className="mt-4 rounded-md border bg-background p-4">
          <h3 className="text-sm font-semibold">Vermogen na arbeid (kJ)</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Onder de curve staat een schuifje. Links staat je verse curve,
            rechts je vermogen nadat je in een rit een bepaalde hoeveelheid
            arbeid hebt geleverd. Zo zie je hoeveel vermogen je overhoudt als je
            moe wordt.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            De standen komen uit je eigen intervals.icu-instellingen. Zet ze op
            1000 en 2000 kJ: open intervals.icu, kies Beste prestaties en dan
            Vermogenscurves (op de telefoon onder de knop met de drie puntjes),
            tik onderaan bij &quot;Na … kJ&quot; op het potloodje en vul 1000 en
            2000 in. Intervals rekent de curves daarna door; dat duurt een paar
            minuten.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Iedereen die 1000 en 2000 kJ gebruikt, vergelijkt in dezelfde stand
            met de <ClubShortName />-mediaan en met andere leden. Wie andere waarden of niets
            heeft ingesteld, doet in die stand niet mee aan de vergelijking.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Klik na het instellen op Mijn vermogen op &quot;Mijn waarden
            ophalen&quot;, zodat je vermoeide curves ook in de clubvergelijking
            terechtkomen.
          </p>
        </div>

        <div className="mt-4 rounded-md border bg-background p-4">
          <h3 className="text-sm font-semibold">
            Waarom Watt en W/kg niet altijd dezelfde rit tonen
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Intervals houdt per duur twee records bij: het hoogste absolute
            vermogen en het hoogste vermogen per kilogram. Een iets lager
            Watt-record bij een lager lichaamsgewicht kan dus je beste W/kg
            zijn. Daarom kunnen de Watt- en W/kg-lijn voor dezelfde duur naar
            verschillende activiteiten verwijzen.
          </p>
        </div>

        <div className="mt-4 rounded-md border bg-background p-4">
          <h3 className="text-sm font-semibold">Waarom de lijn altijd daalt</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Een maximaal gemiddeld vermogen kan bij een langere duur nooit hoger
            zijn dan bij een kortere duur. <ClubShortName /> verwijdert daarom ongeldige losse
            punten uit de API-respons en maakt minieme afrondingssprongen vlak.
            Een echte prestatie blijft zichtbaar, maar een technische piek of
            dip hoort niet in de curve.
          </p>
          <Link
            href="/zwbeter-worden/vermogen"
            className="mt-3 inline-flex text-sm font-medium text-primary hover:underline"
          >
            Open Mijn vermogen
          </Link>
        </div>
      </section>

      <section
        id="meetcheck"
        className="scroll-mt-20 rounded-lg border bg-card/90 p-5"
      >
        <header className="flex items-start gap-2">
          <Gauge className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <h2 className="font-semibold">Meetcheck</h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Elke dag kijkt <ClubShortName /> of een van je metingen opvalt
              tegenover wat je eerder reed. Valt er iets op, dan krijg je één
              keer een melding en staat het bovenaan Mijn statistieken. Het is
              een signaal, geen oordeel: er verandert niets aan je opstelling,
              categorie, ranglijsten of badges, en het gaat nergens heen.
            </p>
          </div>
        </header>

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <article className="rounded-md border bg-background p-4">
            <h3 className="text-sm font-semibold">Wat opvalt</h3>
            <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
              {[
                "Twee meters zijn het oneens: je rijdt in Zwift en neemt dezelfde rit ook op met een eigen meter, bijvoorbeeld pedalen op een Garmin, en Zwift meet in minstens drie ritten 4 % of meer hoger.",
                "Een nieuw apparaat: na een wissel van trainer of meter trap je twee weken op rij minstens 8 % meer watt bij dezelfde hartslag. Binnen vergelijken we met binnen en buiten met buiten, en alleen duurritten met een bekende FTP tellen.",
                "Racevermogen: je beste 20 minuten ligt in twee ZRL-races op rij minstens 8 % boven je beste van de 90 dagen ervoor, bij dezelfde soort race.",
                "Gewicht: je gewicht in Zwift ligt in twee races op rij minstens 3 % lager dan in je races daarvoor, of minstens 3 kg onder het gewicht op je profiel.",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </article>

          <article className="rounded-md border bg-background p-4">
            <h3 className="text-sm font-semibold">Wat je kunt doen</h3>
            <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
              {[
                "Kalibreer je trainer of meter: een spindown op de trainer, een nulpuntkalibratie op pedalen of crank, zonder druk op de pedalen. Controleer ook de cranklengte in de app van je meter.",
                "Meet je meter maar één been, dan kan hij een paar procent hoger of lager uitvallen. Dat is normaal en hoeft niet opgelost.",
                "Werk je gewicht bij in Zwift en op je profiel, als het niet meer klopt.",
                "Wie een tweede meter heeft, kan een rit dubbel opnemen: de Meetcheck vergelijkt ze dan vanzelf.",
                "Klopt het, of weet je waar het door komt? Sluit het signaal af met Opgelost of een korte toelichting. Komt het daarna opnieuw op, dan krijg je een nieuwe melding.",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </article>

          <article className="rounded-md border bg-background p-4 lg:col-span-2">
            <h3 className="text-sm font-semibold">Wie het ziet</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Jij ziet al je signalen. Een trainer aan wie je toegang gaf, ziet
              alleen de twee signalen uit je ritten (twee meters en een nieuw
              apparaat), ook als je ze afsloot, met je toelichting. De captain
              van je ZRL-team ziet je signaal over racevermogen, een week nadat
              het opkwam, met je toelichting; zo heb je eerst tijd om het zelf
              uit te zoeken. Je gewicht ziet alleen jij. Een signaal verdwijnt 60
              dagen nadat het niet meer opvalt. Hoe de gegevens bewaard worden,
              staat in de{" "}
              <Link href="/privacy#meetcheck" className="text-primary hover:underline">
                privacyverklaring
              </Link>
              .
            </p>
          </article>

          <article
            id="meetcheck-tegenstander"
            className="scroll-mt-20 rounded-md border bg-background p-4 lg:col-span-2"
          >
            <h3 className="text-sm font-semibold">Tegenstander nakijken</h3>
            <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
              {[
                "Reed je een ZRL-race mee, of ben je captain van het team, dan kun je in de race-analyse een renner uit je startgroep nakijken. Alleen renners zonder account bij de club staan in de lijst.",
                "Er valt iets op als in twee races op rij zijn beste 20 minuten minstens 8 % boven zijn beste van de 90 dagen ervoor ligt en zijn gewicht minstens 3 % lager is. Of als een van de twee in drie races op rij opvalt.",
                "Je ziet alleen de uitslag van Zwift: W/kg over 20 minuten, de verandering van het gewicht in procenten en of het vermogen geschat is. Kilo's zie je niet.",
                "Er wordt niets bewaard en de renner krijgt geen bericht. Het is geen bewijs: een nieuwe trainer of een gewicht dat eindelijk klopt, geeft hetzelfde beeld.",
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <h4 className="mt-4 text-sm font-semibold">Waar je het indient</h4>
            <p className="mt-2 text-sm text-muted-foreground">
              Kopieer de klachttekst en plak hem in het{" "}
              <a
                href="https://support.zwift.com/contact/zwiftpower-reporting-BkosGwEDO"
                target="_blank"
                rel="noreferrer"
                className="text-primary hover:underline"
              >
                meldformulier van ZwiftPower
              </a>
              . Gaat het om de ZRL, meld het dan ook bij{" "}
              <a
                href="https://support.wtrl.racing/hc/en-us/requests/new"
                target="_blank"
                rel="noreferrer"
                className="text-primary hover:underline"
              >
                WTRL
              </a>
              . Zwift kijkt vooral naar renners die in meerdere races opvielen,
              en WTRL laat de uitkomst niet weten.
            </p>
          </article>
        </div>
      </section>

      <div id="zwbriljant" className="scroll-mt-20">
        <BriljantHelp />
      </div>

      <section
        id="strava-samenvatting"
        className="scroll-mt-20 rounded-lg border bg-card/90 p-5"
      >
        <header className="flex items-start gap-2">
          <FileText className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <h2 className="font-semibold">
              <ClubText text="{beter}-samenvatting in je Strava-omschrijving" />
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Na een rit zet <ClubShortName /> automatisch een blokje onderaan de omschrijving
              van die rit op Strava. Je ziet in één oogopslag je <ModuleName module="rennersniveau" />-steen,
              wat er gepland stond, wat je er werkelijk van maakte en hoe je
              ervoor staat, met als laatste regel een tip of grap bij de rit.
            </p>
          </div>
        </header>

        <div className="mt-5 rounded-md border bg-background p-4">
          <pre className="overflow-x-auto whitespace-pre text-xs text-muted-foreground">
<StravaSummaryExample text={`💎 {m:rennersniveau} Platina · 427 punten, nog 73 tot Amethist
🎯 3x10 min drempel (75 min) → gereden als drempel
⚡ 82 TSS, 8% boven plan
🔋 Gereedscore 72, fris genoeg · fitheid stijgt
💬 Je fitheid stijgt al een paar weken. Gewoon zo doorgaan.`} />
          </pre>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <article className="rounded-md border bg-background p-4">
            <h3 className="text-sm font-semibold">Wat je ervoor moet doen</h3>
            <ol className="mt-2 space-y-2 text-sm text-muted-foreground">
              <li>
                1. Koppel Strava opnieuw via{" "}
                <Link href="/profiel?weergave=bewerken" className="underline">
                  je profiel
                </Link>{" "}
                en laat het vinkje staan waarmee <ClubShortName /> je activiteiten mag
                bijwerken. Zonder dat recht blijft de omschrijving leeg.
              </li>
              <li>
                2. Koppel intervals.icu op de{" "}
                <Link href="/zwbeter-worden/doelen" className="underline">
                  Doelen-pagina
                </Link>
                . Daar komen je fitheid en gereedscore vandaan. De belasting
                rekenen we uit je Strava-rit: uit je vermogen, of zonder
                vermogensmeter uit je hartslag.
              </li>
              <li>
                3. Zet een schema klaar. Zonder geplande workout staat er
                &ldquo;Vrije rit&rdquo; en vergelijken we niet met een plan.
              </li>
            </ol>
          </article>

          <article className="rounded-md border bg-background p-4">
            <h3 className="text-sm font-semibold">Goed om te weten</h3>
            <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
              <li>
                Je eigen tekst blijft staan; de samenvatting komt eronder.
              </li>
              <li>
                Haal je de samenvatting weg, dan zetten we hem niet terug.
              </li>
              <li>
                Het blokje verschijnt pas als intervals.icu je rit heeft
                verwerkt, meestal binnen een uur.
              </li>
              <li>
                De steen komt uit je laatste <ModuleName module="rennersniveau" />-week. Deel je je steen
                niet met leden, dan staat hij ook niet op Strava en zie je je CTL.
              </li>
              <li>
                De tip komt uit vaste regels: hoe de rit zich verhoudt tot je
                plan, je gereedscore, je fitheid en je steen.
              </li>
              <li>
                Wie jouw Strava-rit kan zien, ziet ook deze samenvatting. Je
                slaap- en HRV-data komen er nooit in, alleen de score die daaruit
                volgt.
              </li>
            </ul>
          </article>
        </div>
      </section>
    </>
  );
}
