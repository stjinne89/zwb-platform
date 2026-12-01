// Een racekaart voor de Sauce-mod Director Sportif, uit wat het platform al van
// een race weet (docs/director-sportif-penalty-box.md, voorstel 2).
//
// Het formaat is dat van `pages/src/engine/race-card.mjs` in
// github.com/PaulCurtis5227/director-sportif (v0.74.2): per item de km vanaf de
// start, de soort (sprint, kom, climb, arch, finish), een naam, en optioneel
// lengte, of het punten oplevert (`scored`), wat een boog geeft (`gives`) en
// Zwifts segment-ID (sinds kaartversie 1.1). Onbekende velden negeert de mod.
// De mod gebruikt een kaart alleen op de route met dezelfde naam, zonder
// hoofdletters en leestekens: `route` moet Zwifts routenaam zijn.
//
// Puur: geen I/O. De km's komen uit `routeKeyPoints`, dezelfde als in de
// racebriefing en het pacingplan; de bogen uit `archPowerupList`.

import type { ArchPowerup } from "@/lib/race-briefing/arches";
import type { BriefingSegment } from "@/lib/race-briefing/route";
import type { ArchReward } from "@/lib/zwift/powerups";

/** Hoogste versie die deze kaart nodig heeft: 1.1 voor `segmentId`. */
export const DS_CARD_VERSION = "1.1";

export type DsCardFormat = "points" | "rot" | "scratch" | "ttt" | "tt" | "race";

export type DsCardItem = {
  km: number;
  kind: "sprint" | "kom" | "arch" | "finish";
  name: string;
  lengthKm?: number;
  scored?: boolean;
  gives?: string;
  segmentId?: string;
};

export type DsRaceCard = {
  cardVersion: string;
  id: string;
  name: string;
  date: string | null;
  format: DsCardFormat;
  route: string;
  distanceKm: number;
  notes: string;
  items: DsCardItem[];
};

const GIVES: Record<ArchReward, string> = {
  feather: "FEATHER",
  draft: "VAN",
  burrito: "BURRITO",
  aero: "AERO",
  ghost: "GHOST",
  steamroller: "STEAMROLLER",
  anvil: "ANVIL",
  xp: "XP",
};

const km = (value: number) => Math.round(value * 100) / 100;

/** Punten op sprints en KOM's alleen in een puntenrace en een Race of Truth; de finish ook bij scratch. */
function scoring(format: DsCardFormat): { segments: boolean; finish: boolean } {
  if (format === "points" || format === "rot") return { segments: true, finish: true };
  if (format === "scratch") return { segments: false, finish: true };
  return { segments: false, finish: false };
}

export function dsRaceCard(input: {
  eventId: string;
  title: string;
  startAt: string | null;
  /** Zwifts routenaam, zoals Sauce hem geeft. */
  routeName: string;
  totalKm: number;
  format: DsCardFormat;
  segments: BriefingSegment[];
  /** Zwift-segment-ID per slug van zwift-data. */
  segmentIds: Map<string, string>;
  arches: ArchPowerup[];
}): DsRaceCard {
  const scores = scoring(input.format);
  const items: DsCardItem[] = [];

  for (const segment of input.segments) {
    if (segment.kind === "lap") continue;
    // Een sprint op de streep is de finish.
    if (segment.endKm >= input.totalKm - 0.05) continue;
    const segmentId = input.segmentIds.get(segment.slug);
    items.push({
      km: km(segment.startKm),
      kind: segment.kind,
      name: segment.passes > 1 ? `${segment.name} (${segment.pass})` : segment.name,
      lengthKm: km(segment.endKm - segment.startKm),
      scored: scores.segments,
      ...(segmentId ? { segmentId } : {}),
    });
  }

  for (const arch of input.arches) {
    items.push({
      km: km(arch.km),
      kind: "arch",
      name: arch.km === 0 ? "Start pens" : `Arch: ${arch.label}`,
      gives: arch.reward ? GIVES[arch.reward] : "RANDOM",
    });
  }

  items.push({ km: km(input.totalKm), kind: "finish", name: "Finish", scored: scores.finish });
  items.sort((a, b) => a.km - b.km);

  return {
    cardVersion: DS_CARD_VERSION,
    id: `club-${input.eventId}`,
    name: input.title,
    date: input.startAt ? input.startAt.slice(0, 10) : null,
    format: input.format,
    route: input.routeName,
    distanceKm: km(input.totalKm),
    notes:
      "km = race distance from the start, lead-in included. Arches only where the arch and what it gives are known; RANDOM = from the event's power-up mix.",
    items,
  };
}

/**
 * De routenaam zoals Sauce hem geeft, want de Director Sportif gebruikt een
 * kaart alleen op een route met precies die naam. zwift-data zet bij zeven
 * Watopia-routes de wereld ervoor ("Watopia Figure 8 Reverse"); Sauce niet.
 * Nagekeken tegen Sauce' `getRoutes` (2026-12-01); de vier die dan nog
 * verschillen, staan in SAUCE_NAMES.
 */
export function sauceRouteName(name: string, world: string | null, routeId?: number | null): string {
  const own = routeId == null ? undefined : SAUCE_NAMES[routeId >>> 0];
  if (own) return own;
  if (world?.toLowerCase() !== "watopia") return name;
  return name.replace(/^Watopia\s+/i, "");
}

/**
 * Routes waar Sauce (de spelbestanden) een andere naam geeft dan zwift-data,
 * ook na het weglaten van "Watopia". Uit `getRoutes` van Sauce 2.3.4 op de
 * Sauce-pc, 2026-12-01: van de 347 routes die beide kennen, klopten er 343.
 */
const SAUCE_NAMES: Record<number, string> = {
  764532081: "The PRL Half",
  2196019512: "2015 Worlds Course",
  2204461619: "The PRL Full",
  2494975884: "The Pretzel",
};

/** Bestandsnaam: alleen letters, cijfers en streepjes. */
export function dsRaceCardFilename(routeName: string, startAt: string | null): string {
  const slug = routeName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `racekaart-${startAt ? `${startAt.slice(0, 10)}-` : ""}${slug || "route"}.json`;
}
