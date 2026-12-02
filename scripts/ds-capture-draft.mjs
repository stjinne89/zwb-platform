// Toetst de "penalty box" op een eigen opname van de Director Sportif.
//
//   node scripts/ds-capture-draft.mjs <ds-capture-....ndjson.gz> [--min-kmh 25]
//
// Het rekenwerk staat in src/lib/ds/capture-draft.mjs (ook voor de app); dit
// script leest alleen het bestand en drukt de uitkomst af. Schrijft niets weg.

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { analyse, readCapture, report } from "../src/lib/ds/capture-draft.mjs";

const file = process.argv[2];
if (!file) {
  console.error("Gebruik: node scripts/ds-capture-draft.mjs <ds-capture-....ndjson.gz> [--min-kmh 25]");
  process.exit(1);
}
const at = process.argv.indexOf("--min-kmh");
const minKmh = at === -1 ? 25 : Number(process.argv[at + 1]);
const raw = readFileSync(file);
const text = file.endsWith(".gz") ? gunzipSync(raw).toString("utf8") : raw.toString("utf8");
console.log(report(analyse(readCapture(text), { minKmh })));
