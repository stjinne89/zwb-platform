// Race-analyse uit een eigen opname van de Director Sportif.
//
//   node scripts/ds-capture-race.mjs <ds-capture-....ndjson.gz> [--kaart racekaart.json]
//
// --kaart  de racekaart van de eventpagina (knop Racekaart): dan ook je plek
//          voor elke sprint en KOM. Zonder kaart vallen die weg.
//
// Het rekenwerk staat in src/lib/ds/capture-race.mjs, hetzelfde als in de
// race-analyse van de app. Drukt geen namen af, schrijft niets weg.

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { readCapture } from "../src/lib/ds/capture-draft.mjs";
import { analyseRace, reportRace } from "../src/lib/ds/capture-race.mjs";

const file = process.argv[2];
if (!file) {
  console.error("Gebruik: node scripts/ds-capture-race.mjs <ds-capture-....ndjson.gz> [--kaart racekaart.json]");
  process.exit(1);
}
const at = process.argv.indexOf("--kaart");
const card = at === -1 ? null : JSON.parse(readFileSync(process.argv[at + 1], "utf8"));
const raw = readFileSync(file);
const text = file.endsWith(".gz") ? gunzipSync(raw).toString("utf8") : raw.toString("utf8");
console.log(reportRace(analyseRace(readCapture(text), card)));
