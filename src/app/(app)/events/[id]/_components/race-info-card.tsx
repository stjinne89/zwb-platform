import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Bike,
  BookOpen,
  ClipboardList,
  Download,
  Flag,
  Gauge,
  Trophy,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { linkLogo, type RaceLink, type RaceLinkIcon } from "@/lib/events/race-links";
import { ZWIFT_POWERUP_ICONS, ZWIFT_POWERUP_LABELS, type EventPowerups } from "@/lib/zwift/powerups";
import { ModuleName } from "@/components/club-texts-provider";

const GLYPHS: Record<Extract<RaceLinkIcon, { glyph: string }>["glyph"], LucideIcon> = {
  stage: Flag,
  team: Users,
  signups: ClipboardList,
  rules: BookOpen,
  bike: Bike,
};

function LinkLogo({
  url,
  icon,
  className,
}: {
  url: string;
  icon?: RaceLinkIcon;
  className?: string;
}) {
  if (icon && "glyph" in icon) {
    const Glyph = GLYPHS[icon.glyph];
    return (
      <span className={cn("grid size-6 shrink-0 place-items-center rounded-md bg-muted", className)}>
        <Glyph className="size-3.5 text-foreground/80" />
      </span>
    );
  }
  const logo = icon && "image" in icon ? icon.image : linkLogo(url);
  if (!logo) {
    return (
      <span className={cn("grid size-6 shrink-0 place-items-center rounded-md bg-muted", className)}>
        <ArrowUpRight className="size-3.5 text-muted-foreground" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logo}
      alt=""
      width={24}
      height={24}
      className={cn("size-6 shrink-0 rounded-md object-contain", className)}
    />
  );
}

export function RaceLinkChips({
  links,
  className,
}: {
  links: RaceLink[];
  className?: string;
}) {
  if (links.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)}>
      {links.map((link) => (
        <li key={link.key}>
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            title={`${link.label} openen`}
            className="inline-flex items-center gap-2 rounded-full border bg-background py-1 pl-1 pr-3 text-sm font-medium hover:bg-accent"
          >
            <LinkLogo url={link.url} icon={link.icon} />
            {link.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

function PowerupLine({ powerups }: { powerups: EventPowerups }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span className="inline-flex items-center gap-1.5 font-medium">
        <Zap className="size-3.5 text-muted-foreground" />
        Powerups
      </span>
      {powerups.kind === "none" ? (
        <span className="text-muted-foreground">Geen</span>
      ) : powerups.kind === "standard" ? (
        <span className="text-muted-foreground">Standaard</span>
      ) : (
        powerups.chances.map((item) => (
          <span
            key={item.powerup}
            className="inline-flex items-center gap-1.5 rounded-full bg-muted py-0.5 pl-0.5 pr-2 text-xs"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={ZWIFT_POWERUP_ICONS[item.powerup]}
              alt=""
              width={20}
              height={20}
              className="size-5 shrink-0 rounded-full object-cover"
            />
            {ZWIFT_POWERUP_LABELS[item.powerup]}
            <span className="ml-1 tabular-nums text-muted-foreground">{item.percent} %</span>
          </span>
        ))
      )}
    </p>
  );
}

/**
 * Alles wat je vlak voor en tijdens de race nodig hebt: het pacingplan, de
 * Zwift-links en de links die de beheerder bij de race zette.
 */
export function RaceInfoCard({
  pacingHref,
  briefingHref,
  liveHref,
  dsHref,
  raceCardHref = null,
  racepasses,
  signupUrl,
  zwiftLinks,
  powerups = null,
  links,
}: {
  pacingHref: string | null;
  /** ZRL: de racebriefing van het team. */
  briefingHref?: string | null;
  /** ZRL: de live puntenstand. */
  liveHref: string | null;
  /** ZWB DS: het raceoverzicht, rond de start van een race met Zwift-event. */
  dsHref: string | null;
  /** Zwift-route: racekaart voor de Sauce-mod Director Sportif (JSON-download). */
  raceCardHref?: string | null;
  /** ZRL: de WTRL-racepass(es) waarmee je je aanmeldt. */
  racepasses: RaceLink[];
  signupUrl: string | null;
  zwiftLinks: RaceLink[];
  /** Zwift: welke powerups het event uitdeelt; null = onbekend. */
  powerups?: EventPowerups | null;
  links: RaceLink[];
}) {
  const hasActions = Boolean(
    pacingHref || briefingHref || liveHref || dsHref || raceCardHref || signupUrl || racepasses.length > 0,
  );
  if (!hasActions && !powerups && zwiftLinks.length === 0 && links.length === 0) {
    return null;
  }
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Raceinfo
      </h2>
      {hasActions && (
        <div className="flex flex-wrap gap-2">
          {racepasses.map((pass) => (
            <a
              key={pass.key}
              href={pass.url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ size: "sm" }))}
            >
              <LinkLogo url={pass.url} className="size-5" />
              {pass.label}
              <ArrowUpRight className="size-3.5" />
            </a>
          ))}
          {pacingHref && (
            <Link
              href={pacingHref}
              className={cn(
                buttonVariants({ size: "sm", variant: racepasses.length > 0 ? "outline" : "default" }),
              )}
            >
              <Gauge className="size-3.5" />
              Pacingplan
            </Link>
          )}
          {briefingHref && (
            <Link href={briefingHref} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
              <ClipboardList className="size-3.5" />
              Racebriefing
            </Link>
          )}
          {liveHref && (
            <Link href={liveHref} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
              <Trophy className="size-3.5" />
              Live stand
            </Link>
          )}
          {dsHref && (
            <Link href={dsHref} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
              <Activity className="size-3.5" />
              <ModuleName module="live_race" />
            </Link>
          )}
          {raceCardHref && (
            <a href={raceCardHref} download className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
              <Download className="size-3.5" />
              Racekaart
            </a>
          )}
          {signupUrl && (
            <a
              href={signupUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants({ size: "sm", variant: pacingHref ? "outline" : "default" }),
              )}
            >
              Aanmelden op Zwift
              <ArrowUpRight className="size-3.5" />
            </a>
          )}
        </div>
      )}
      {powerups && <PowerupLine powerups={powerups} />}
      <RaceLinkChips links={zwiftLinks} />
      <RaceLinkChips links={links} />
    </section>
  );
}
