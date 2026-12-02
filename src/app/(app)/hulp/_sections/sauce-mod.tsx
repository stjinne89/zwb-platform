import { CheckCircle2, Download, ExternalLink, Gauge, MonitorSmartphone } from "lucide-react";
import { ModuleGate } from "@/components/club-texts-provider";
import { buttonVariants } from "@/components/ui/button";
import { SAUCE_MOD_DOWNLOAD, SAUCE_MOD_VERSION } from "@/lib/sauce-mod";
import { cn } from "@/lib/utils";

const BULLETS = [
  "Met Sauce for Zwift op je pc toont het venster van deze mod tijdens een ZRL-race de live stand van de renner die je in Zwift bekijkt: de teams, de punten van die renner en de laatste boog. Bij een scratch is de stand tot de finish voorlopig, op de bogen.",
  "Installeren of bijwerken: download het bestand, dubbelklik erop en start Sauce opnieuw. Zet de mod aan bij Instellingen, Mods. Is er een nieuwe versie, dan staat dat onderaan in het venster.",
  "Alleen voor Windows. Installeer je de TTT-bot, dan komt de mod vanzelf mee.",
];

export function SauceModHelp({ id }: { id: string }) {
  return (
    <ModuleGate module="teams">
      <section id={id} className="scroll-mt-20 rounded-lg border bg-card/90 p-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <MonitorSmartphone className="size-5 text-primary" />
          Sauce-mod: live ZRL-stand
        </h2>
        <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
          {BULLETS.map((bullet) => (
            <li key={bullet} className="flex gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>{bullet}</span>
            </li>
          ))}
        </ul>
        <a
          href={SAUCE_MOD_DOWNLOAD}
          download
          className={cn(buttonVariants({ size: "sm", variant: "outline" }), "mt-4 w-fit")}
        >
          <Download className="size-4" />
          Download versie {SAUCE_MOD_VERSION}
        </a>
      </section>
    </ModuleGate>
  );
}

export const DIRECTOR_SPORTIF_RELEASES = "https://github.com/PaulCurtis5227/director-sportif/releases/latest";

const DS_BULLETS = [
  "Director Sportif is een gratis Sauce-mod van een andere maker, niet van de club. Hij toont hoe ver je achter het wiel zit, hoeveel draft je echt krijgt en wat je plek kost, en zegt hardop wat je kunt doen.",
  "Zit je 1 à 2 meter recht achter iemand en rij je even hard, dan toont Zwift de volle draft, maar krijg je er maar een klein deel van. De beste plek is 3 à 4 meter achter het wiel. Je komt eruit door terug te zakken, een halve meter opzij te gaan of met meer dan 3 km/u te passeren. Dat heeft de maker van de mod gemeten; Zwift heeft het niet bevestigd.",
  "Installeren: download de zip bij de nieuwste versie, pak hem uit in Documenten\\SauceMods en start Sauce opnieuw. Zet de mod aan bij Instellingen, Mods, en voeg bij Vensters de vensters Director Sportif en Director Sportif — Grid toe.",
  "Racekaart: op de eventpagina van een race met een Zwift-route staat de knop Racekaart. Laad dat bestand in de Director Sportif bij Race card, Import a card. Dan weet de mod waar de sprints, KOM's, bogen en finish liggen, en of een sprint punten oplevert. Bogen staan er alleen in als bekend is wat ze geven.",
  "Opname: zet in de instellingen van het venster Director Sportif het opnemen aan (every event) en laat het venster open tot na de finish, met de camera op jezelf. Na de race staat het bestand ds-capture-….ndjson.gz in Downloads. Upload het bij je race onder Racen, Waar je reed: dan zie je hoe lang je alleen, op kop of achter een wiel reed, je plek bij elke sprint naast je punten, waar je loste en wat je met je powerups deed. Alleen je eigen uitkomsten worden bewaard.",
];

export function DirectorSportifHelp({ id }: { id: string }) {
  return (
    <ModuleGate module="teams">
      <section id={id} className="scroll-mt-20 rounded-lg border bg-card/90 p-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <Gauge className="size-5 text-primary" />
          Director Sportif: wiel en draft
        </h2>
        <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
          {DS_BULLETS.map((bullet) => (
            <li key={bullet} className="flex gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>{bullet}</span>
            </li>
          ))}
        </ul>
        <a
          href={DIRECTOR_SPORTIF_RELEASES}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ size: "sm", variant: "outline" }), "mt-4 w-fit")}
        >
          <ExternalLink className="size-4" />
          Director Sportif downloaden
        </a>
      </section>
    </ModuleGate>
  );
}
