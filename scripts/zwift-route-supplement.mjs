// Schrijft src/lib/zwift/route-supplement.ts: de fietsroutes uit Zwifts eigen
// GameDictionary die de zwift-data-package nog niet kent.
//
// Waarom: zwift-data loopt achter op Zwift. Na de Watopia-update van 2026-10-20
// ontbraken veertien routes, en een ladderrace op Crit Cross bleef daardoor
// zonder parcours staan. Draai dit na een Zwift-update of een nieuwe
// zwift-data-versie; routes die de package intussen kent vallen er vanzelf uit.
//
//   node scripts/zwift-route-supplement.mjs

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { routes, worlds } from "zwift-data";

const SOURCE = "https://cdn.zwift.com/gameassets/GameDictionary.xml";
const OUT = fileURLToPath(new URL("../src/lib/zwift/route-supplement.ts", import.meta.url));

const xml = await (await fetch(SOURCE)).text();
const known = new Set(routes.map((route) => route.id));
const knownSlugs = new Set(routes.map((route) => route.slug));
const worldSlugs = new Set(worlds.map((world) => world.slug));

const decode = (value) =>
  value.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const slugify = (name) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const km = (meters) => Math.round(Number(meters)) / 1000;
const m = (meters) => Math.round(Number(meters));

const extra = [];
for (const [, attrs] of xml.matchAll(/<ROUTE ([^>]*)\/>/g)) {
  const get = (key) => attrs.match(new RegExp(`(?:^| )${key}="([^"]*)"`))?.[1];
  const id = Number(get("signature"));
  const world = (get("map") ?? "").toLowerCase().replace(/ /g, "-");
  const sports = Number(get("sports") ?? 0);
  // Alleen fietsroutes in een wereld die zwift-data kent.
  if (!id || known.has(id) || !worldSlugs.has(world) || !(sports & 1)) continue;
  const name = decode(get("name") ?? "");
  const slug = slugify(name);
  if (!slug || knownSlugs.has(slug)) continue;
  const eventOnly = get("eventOnly") === "1";
  extra.push({
    id,
    world,
    name,
    slug,
    distance: km(get("distanceInMeters")),
    elevation: m(get("ascentInMeters")),
    leadInDistance: km(get("leadinDistanceInMeters")),
    leadInElevation: m(get("leadinAscentInMeters")),
    leadInDistanceFreeRide: km(get("freeRideLeadinDistanceInMeters")),
    leadInElevationFreeRide: m(get("freeRideLeadinAscentInMeters")),
    leadInDistanceMeetups: km(get("meetupLeadinDistanceInMeters")),
    leadInElevationInMeetups: m(get("meetupLeadinAscentInMeters")),
    experience: Number(get("xp") ?? 0),
    segments: [],
    segmentsOnRoute: [],
    sports: sports & 2 ? ["cycling", "running"] : ["cycling"],
    eventOnly,
    levelLocked: get("levelLocked") === "1",
    lap: get("supportedLaps") === "1",
    supportsTT: get("supportsTimeTrialMode") === "1",
    supportsMeetups: !eventOnly,
  });
}
extra.sort((a, b) => a.name.localeCompare(b.name));

const body = extra.map((route) => `  ${JSON.stringify(route)},`).join("\n");
writeFileSync(
  OUT,
  `// Gegenereerd door scripts/zwift-route-supplement.mjs uit Zwifts GameDictionary.
// Niet met de hand bewerken: draai het script opnieuw.
//
// Fietsroutes die zwift-data nog niet kent. Zonder klim- en sprintsegmenten en
// zonder Strava-segment: die levert de GameDictionary niet.

import type { Route } from "zwift-data";

export const routeSupplement: ReadonlyArray<Route> = [
${body}
];
`,
);
console.log(`${extra.length} routes naar ${OUT}`);
