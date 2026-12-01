// Schrijft src/lib/zwift/segment-lengths.ts: lengte en soort (sprint of KOM) van
// elk Zwift-segment, uit Zwifts eigen GameDictionary.
//
// Waarom: zwift-data loopt achter op Zwift. Bon Voyage en Gentil 8 (ZRL, 2026-12-01)
// staan erin zonder hun sprints, en de nieuwe Franse sprints (Sprinteur, Cratère,
// Dos d'Âne) kent de package helemaal niet. Waar ze op een route liggen, staat in
// route-segments.json (de Sauce-export); de lengte staat alleen hier. Het
// segment-ID (`signature`) is in beide hetzelfde. Draai dit na een Zwift-update.
//
//   node scripts/zwift-segment-lengths.mjs

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SOURCE = "https://cdn.zwift.com/gameassets/GameDictionary.xml";
const OUT = fileURLToPath(new URL("../src/lib/zwift/segment-lengths.ts", import.meta.url));

const xml = await (await fetch(SOURCE)).text();
const decode = (value) =>
  value.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** De trui zegt het soort: groen is een sprint, bolletjes een KOM. Anders de naam. */
function kindOf(icon, name) {
  if (/GreenJersey/i.test(icon)) return "sprint";
  if (/PolkaJersey/i.test(icon)) return "climb";
  if (/\bsprint\b/i.test(name)) return "sprint";
  if (/\b(kom|qom)\b/i.test(name)) return "climb";
  return null;
}

const out = {};
for (const [, attrs] of xml.matchAll(/<SEGMENT ([^>]*)\/>/g)) {
  const get = (key) => attrs.match(new RegExp(`(?:^| )${key}="([^"]*)"`))?.[1];
  const id = get("signature");
  const km = Number(get("archSegmentDistanceInKilometers"));
  const name = decode(get("archFriendlyName") ?? get("archFriendlyNameR") ?? get("name") ?? "");
  const kind = kindOf(get("jerseyIconPath") ?? "", name);
  if (!id || !(km > 0) || !kind) continue;
  out[id] = { km: Math.round(km * 1000) / 1000, kind };
}

const ids = Object.keys(out).sort();
const body = ids.map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(out[id])},`).join("\n");
writeFileSync(
  OUT,
  `// Gegenereerd door scripts/zwift-segment-lengths.mjs uit Zwifts GameDictionary.
// Niet met de hand bewerken: draai het script opnieuw.
//
// Per Zwift-segment-ID (zoals in route-segments.json) de lengte in km en of het
// een sprint of een KOM is. Alleen sprints en KOM's.

export type SegmentLength = { km: number; kind: "sprint" | "climb" };

export const segmentLengths: Readonly<Record<string, SegmentLength>> = {
${body}
};
`,
);
console.log(`${ids.length} segmenten naar ${OUT}`);
