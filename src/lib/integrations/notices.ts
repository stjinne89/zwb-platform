// Pop-up "nog niet gekoppeld" (migratie 0307). Titel en link liggen vast per
// koppeling; de uitleg is de standaardtekst hieronder, die de beheerder voor het
// versturen kan aanpassen. Puur: geen database, ook in de browser bruikbaar.
//
// Geen Zwift: wie geen Zwift-ID heeft en niet zei dat hij niet zwift, krijgt al
// elke sessie de vraag (zwift-id-dialog.tsx). Een tweede melding is dubbel.
//
// De teksten zeggen alleen wat ook in /privacy en /hulp staat. Elke melding
// wijst ook naar het hulponderdeel en, waar die er is, de korte video die daar
// staat (lib/help-videos.ts).

import type { HelpVideoId } from "@/lib/help-videos";

export const NOTICE_INTEGRATIONS = ["strava", "intervals", "telegram", "push", "agenda", "live"] as const;

export type NoticeIntegration = (typeof NOTICE_INTEGRATIONS)[number];

export const NOTICE_BODY_MAX = 600;

export function isNoticeIntegration(value: unknown): value is NoticeIntegration {
  return (NOTICE_INTEGRATIONS as readonly string[]).includes(String(value));
}

/**
 * Geen ontbrekende koppeling maar een verkeerd gekoppelde bron (0343): het lid
 * heeft intervals.icu, maar zijn ritten komen daar via Strava binnen, en zulke
 * ritten geeft intervals.icu niet door. Telt voor het overzicht als "gekoppeld",
 * dus lost hij niet vanzelf op; hij verdwijnt pas als het lid hem gezien heeft.
 * Niet in NOTICE_INTEGRATIONS, want dat zijn de filters in /beheer/koppelingen.
 */
export const STRAVA_STUB_NOTICE = "intervals-strava" as const;

/**
 * Een conceptschema dat blijft liggen (0380, doorlichting 2026-12): de trainer
 * van de renner moet het publiceren, en het lid kan zo nodig een andere
 * trainer kiezen. Beide lossen vanzelf op zodra er geen liggend concept meer is
 * (lib/training/stale-drafts.ts); de tekst per melding schrijft de beheerder.
 */
export const TRAINER_DRAFT_NOTICE = "trainer-concept" as const;
export const PLAN_DRAFT_NOTICE = "schema-concept" as const;

/**
 * Een meting valt op (0381, Meetcheck): de dagelijkse job zet hem bij een nieuw
 * signaal, met de zin uit lib/meetcheck/text.ts. Lost vanzelf op zodra het lid
 * geen open signaal meer heeft. Beheer kan hem niet versturen.
 */
export const MEETCHECK_NOTICE = "meetcheck" as const;

export type NoticeKind =
  | NoticeIntegration
  | typeof STRAVA_STUB_NOTICE
  | typeof TRAINER_DRAFT_NOTICE
  | typeof PLAN_DRAFT_NOTICE
  | typeof MEETCHECK_NOTICE;

export const NOTICE_KINDS = [
  ...NOTICE_INTEGRATIONS,
  STRAVA_STUB_NOTICE,
  TRAINER_DRAFT_NOTICE,
  PLAN_DRAFT_NOTICE,
  MEETCHECK_NOTICE,
] as const;

export function isNoticeKind(value: unknown): value is NoticeKind {
  return (NOTICE_KINDS as readonly string[]).includes(String(value));
}

/** De uitleg bij STRAVA_STUB_NOTICE: alle ritten of een deel komt via Strava. */
export function stravaStubNoticeBody(share: "all" | "part"): string {
  const start =
    share === "all"
      ? "Je ritten komen via Strava in intervals.icu."
      : "Een deel van je ritten komt via Strava in intervals.icu.";
  return `${start} Zulke ritten geeft intervals.icu niet aan {kort} door. Ze tellen dan niet mee voor badges, weekstanden en cols, en je trainingsschema ziet geen vermogen, belasting of zonetijden. Koppel in intervals.icu bij Settings → Connections je Garmin, Wahoo, Zwift of ander toestel rechtstreeks.`;
}

export type NoticeTemplate = {
  title: string;
  body: string;
  href: string;
  linkLabel: string;
  /** Het hulponderdeel, als /hulp/<categorie>#<anker>. */
  helpHref: string;
  /** De video bij dat onderdeel; Telegram en de agenda hebben er geen. */
  video: HelpVideoId | null;
};

const RIDES_MATTER =
  "Ze tellen dan niet mee voor badges, weekstanden, clubstatistieken, cols en {m:blokkenjacht}, en je trainingsschema ziet niet wat je reed.";

/**
 * De tekst per koppeling. Bij Strava hangt die af van de plekken: zijn die vol,
 * dan wijst de melding naar ritten via intervals.icu, want Strava zou de
 * koppeling weigeren.
 */
export function noticeTemplate(
  integration: NoticeIntegration,
  options: { stravaCapFull?: boolean } = {},
): NoticeTemplate {
  switch (integration) {
    case "strava":
      return options.stravaCapFull
        ? {
            title: "Je ritten komen nog niet binnen",
            body: `Je ritten komen nog niet in {kort}. ${RIDES_MATTER} De Strava-plekken zijn vol; via intervals.icu kan het wel.`,
            href: "/zwbeter-worden/doelen",
            linkLabel: "intervals.icu koppelen",
            helpHref: "/hulp/koppelen#ritten-via-intervals",
            video: "zonder-strava",
          }
        : {
            title: "Strava is nog niet gekoppeld",
            body: `Zonder Strava-koppeling komen je ritten niet in {kort}. ${RIDES_MATTER}`,
            href: "/profiel?weergave=bewerken#strava",
            linkLabel: "Strava koppelen",
            helpHref: "/hulp/koppelen#strava-rechten",
            video: "strava-koppelen",
          };
    case "intervals":
      return {
        title: "intervals.icu is nog niet gekoppeld",
        body: "Zonder intervals.icu kent je trainingsschema je fitheid (CTL, ATL en TSB), je FTP en je zones niet, en zonder vermogensmeter ook de belasting van je ritten niet. Je powercurve en {m:rennersniveau} hebben het ook nodig.",
        href: "/zwbeter-worden/doelen",
        linkLabel: "intervals.icu koppelen",
        helpHref: "/hulp/training#intervals-koppelen",
        video: "intervals-koppelen",
      };
    case "push":
      return {
        title: "Meldingen staan nog uit",
        body: "Zonder meldingen mis je nieuwe events, herinneringen, berichten tijdens een rit en nieuws over je trainingsschema. Op een iPhone werkt dat alleen als {kort} als app op je beginscherm staat.",
        href: "/profiel?weergave=bewerken#meldingen",
        linkLabel: "Meldingen aanzetten",
        helpHref: "/hulp/problemen#meldingen",
        video: "meldingen",
      };
    case "telegram":
      return {
        title: "Telegram is nog niet gekoppeld",
        body: "Rijd je met een Wahoo ELEMNT? Die toont geen {kort}-meldingen, wel die van Telegram. Zonder koppeling komen berichten tijdens een rit niet op je fietscomputer.",
        href: "/samen-fietsen",
        linkLabel: "Telegram koppelen",
        helpHref: "/hulp/live-volgen#ritberichten",
        video: null,
      };
    case "agenda":
      return {
        title: "Je agenda is nog niet gekoppeld",
        body: "Met een agendalink zie je de events waar je ja op zei, je teamraces en je geplande trainingen in je eigen agenda, zoals Google Agenda, Outlook of Apple Agenda.",
        href: "/profiel?weergave=bewerken#agenda",
        linkLabel: "Agendalink maken",
        helpHref: "/hulp/koppelen#agenda",
        video: null,
      };
    case "live":
      return {
        title: "Live volgen is nog niet gekoppeld",
        body: "Koppel je Garmin of Wahoo, dan kunnen clubleden je tijdens een rit live op de kaart volgen. Dat zet je per rit aan.",
        href: "/samen-fietsen",
        linkLabel: "Live volgen koppelen",
        helpHref: "/hulp/live-volgen#livetrack",
        video: "live-gps",
      };
  }
}

/** De vaste titel en links per meldingstype, ook voor de soorten buiten de koppelingen. */
export function noticeKindTemplate(
  kind: NoticeKind,
  options: { stravaCapFull?: boolean } = {},
): NoticeTemplate {
  if (kind === MEETCHECK_NOTICE) {
    return {
      title: "Een meting valt op",
      body: "Een van je metingen wijkt af van wat je eerder reed. Kijk bij Mijn statistieken of het klopt.",
      href: "/stats/ik#meetcheck",
      linkLabel: "Bekijken",
      helpHref: "/hulp/training#meetcheck",
      video: null,
    };
  }
  if (kind === TRAINER_DRAFT_NOTICE) {
    return {
      title: "Schema's wachten op jou",
      body: "Je bent de trainer van een renner wiens schema al dagen als concept staat. Zolang jij het niet publiceert, staat het niet in intervals.icu of op de fietscomputer en wordt het niet bijgestuurd. Publiceer of verwijder het.",
      href: "/zwbeter-worden/trainer",
      linkLabel: "Naar het trainersoverzicht",
      helpHref: "/hulp/schema#trainingsschema",
      video: null,
    };
  }
  if (kind === PLAN_DRAFT_NOTICE) {
    return {
      title: "Je schema staat nog als concept",
      body: "Je schema is nog niet gepubliceerd door je trainer. Daardoor staat het niet in intervals.icu of op je fietscomputer en wordt het niet bijgestuurd. Wil je een andere trainer, dan kies je die bij Doelen.",
      href: "/zwbeter-worden/doelen",
      linkLabel: "Naar Doelen",
      helpHref: "/hulp/schema#trainingsschema",
      video: null,
    };
  }
  if (kind === STRAVA_STUB_NOTICE) {
    return {
      title: "Je ritten via Strava komen niet binnen",
      body: stravaStubNoticeBody("all"),
      href: "https://intervals.icu/settings",
      linkLabel: "Naar intervals.icu",
      helpHref: "/hulp/koppelen#ritten-via-intervals",
      video: "zonder-strava",
    };
  }
  return noticeTemplate(kind, options);
}

/** Opschonen voor opslag: witruimte eraf, hooguit NOTICE_BODY_MAX tekens. */
export function cleanNoticeBody(value: unknown): string | null {
  const text = String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text || text.length > NOTICE_BODY_MAX) return null;
  return text;
}
