// Toetst de "penalty box" op een eigen opname van de Director Sportif.
//
//   node scripts/ds-capture-draft.mjs <ds-capture-....ndjson.gz> [--min-kmh 25]
//
// De Director Sportif (Sauce-mod) bewaart een rit in Downloads als
// `ds-capture-<datum>.ndjson.gz`: per seconde jouw Sauce-gegevens en van de
// renners om je heen weg, plek, zijwaartse positie, snelheid en draft (anoniem).
// Formaat: docs/RECORDING.md in github.com/PaulCurtis5227/director-sportif.
//
// Wat het script doet (docs/director-sportif-penalty-box.md):
// 1. Je eigen CdA uit de seconden zonder draft (Zwift meldt 0 W), vlak en
//    gelijkmatig: vermogen = luchtweerstand + rolweerstand.
// 2. Per seconde in een groep, vlak en gelijkmatig: hoeveel draft je echt kreeg
//    (wat het vermogen niet verklaart), naast wat Zwift toonde.
// 3. Per wielafstand naast elkaar: getoond, gemeten, en wat de box-regel van de
//    Director Sportif verwacht. Klopt die regel, dan is gemeten op 0–1 m veel
//    lager dan getoond, en vanaf 4 m gelijk.
// 4. Een tijdritfiets: kreeg je 0 W draft met een wiel voor je?
//
// Leest alleen getallen; drukt geen namen af. Schrijft niets weg.

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const RHO = 1.225;
const G = 9.80665;
const CRR = 0.0042;
const BIKE_KG = 8;
/** roadPosition-eenheden per meter zijwaarts (Director Sportif, pack-box.mjs). */
export const UNIT_PER_M = 113513;
/** Hart-op-hart min wielafstand. */
export const BIKE_LENGTH_M = 1.5;
/** Binnen zoveel meter zijwaarts rij je achter iemand. */
export const IN_LINE_M = 0.5;
/** Tijden van renners verder uiteen dan dit worden niet op één moment gelegd. */
const ALIGN_MAX_MS = 2000;
const FLAT = 0.01;
/** m/s² */
const STEADY = 0.3;

// De box zoals de Director Sportif hem meet (v0.74.2, 2026-11-29): aandeel van
// de draft boven 8 % van de luchtweerstand dat Zwift niet toepast, naar afstand
// hart-op-hart. Alleen bij hetzelfde tempo of tot 3 km/u sneller; alleen de
// draft van één wiel, tot 34 % van de luchtweerstand.
export const BOX_FLOOR = 0.08;
export const BOX_WHEEL_TOP = 0.34;
const BOX_SHAPE = [
  [0, 0], [0.25, 0.7], [0.5, 0.75], [1, 1], [2.25, 1], [2.5, 0.9], [3, 0.63],
  [3.5, 0.36], [4, 0.3], [4.5, 0.14], [5, 0.05], [5.25, 0],
];
const BOX_SIDE_FULL_M = 0.6;
const BOX_SIDE_NONE_M = 0.8;
export const OPENING_KMH = -0.3;
export const THROUGH_KMH = 3;

export const BUCKETS = [
  { label: "overlap (<0 m)", from: -Infinity, to: 0 },
  { label: "0–1 m", from: 0, to: 1 },
  { label: "1–2 m", from: 1, to: 2 },
  { label: "2–3 m", from: 2, to: 3 },
  { label: "3–4 m", from: 3, to: 4 },
  { label: "4–6 m", from: 4, to: 6 },
  { label: "6–10 m", from: 6, to: 10 },
];

/** Een opname terug naar ticks: per tick `t`, `me` (Sauce-entry of null) en de renners met hun velden. */
export function readCapture(text) {
  const lines = String(text).split("\n").filter((line) => line.trim());
  const head = JSON.parse(lines[0]);
  if (!head.__capture) throw new Error("Geen opname van de Director Sportif");
  const fields = head.fields;
  const last = new Map();
  const ticks = [];
  for (const line of lines.slice(1)) {
    const row = JSON.parse(line);
    if (!("t" in row) || row.mark || row.video || row.event) continue;
    const riders = (row.r ?? []).map(([id, ...values]) => {
      const previous = last.get(id) ?? [];
      const full = fields.map((_, i) => (values[i] === undefined || values[i] === null ? previous[i] : values[i]));
      last.set(id, full);
      return { id, ...Object.fromEntries(fields.map((field, i) => [field, full[i]])) };
    });
    ticks.push({ t: row.t, me: row.me ?? null, riders });
  }
  return { meta: head.meta ?? {}, ticks };
}

/** Deel van de box op deze plek (0..1), uit afstand hart-op-hart en zijwaarts (m). */
export function boxShare(along, aside) {
  if (!(along > 0 && along < BOX_SHAPE[BOX_SHAPE.length - 1][0])) return 0;
  let lengthwise = 0;
  for (let i = 1; i < BOX_SHAPE.length; i++) {
    const [a0, f0] = BOX_SHAPE[i - 1];
    const [a1, f1] = BOX_SHAPE[i];
    if (along <= a1) {
      lengthwise = f0 + ((f1 - f0) * (along - a0)) / (a1 - a0);
      break;
    }
  }
  const side = Math.abs(aside);
  if (side <= BOX_SIDE_FULL_M) return lengthwise;
  if (side >= BOX_SIDE_NONE_M) return 0;
  return (lengthwise * (BOX_SIDE_NONE_M - side)) / (BOX_SIDE_NONE_M - BOX_SIDE_FULL_M);
}

/** Wat de box-regel verwacht dat je krijgt, als deel van de luchtweerstand. */
export function expectedApplied(shown, share) {
  return shown - share * Math.max(0, Math.min(shown, BOX_WHEEL_TOP) - BOX_FLOOR);
}

/** Het wiel recht voor je: afstand hart-op-hart, zijwaarts en sluitsnelheid. Null zonder wiel binnen 25 m. */
/** Zelfde weg en richting als jij. */
export function sameRoad(me, o) {
  const s = me?.state;
  return Boolean(s) && o.roadId === s.roadId && !!o.reverse === !!s.reverse;
}

/**
 * Hoeveel meter een renner voor je rijdt (negatief: achter je), op jouw moment
 * gelegd met zijn `worldTime` en snelheid. Null zonder gat of snelheid.
 */
export function leadOf(me, o) {
  const s = me?.state;
  if (!s || !Number.isFinite(o.gapCm) || !Number.isFinite(o.speed100)) return null;
  const dt = Number.isFinite(o.worldTime) && Number.isFinite(s.worldTime) ? o.worldTime - s.worldTime : 0;
  // Sauce' gapDistance is negatief voor wie voor de gevolgde renner rijdt.
  return -o.gapCm / 100 - (Math.abs(dt) <= ALIGN_MAX_MS ? (dt / 1000) * (o.speed100 / 100 / 3.6) : 0);
}

export function wheelAhead(me, riders) {
  const s = me?.state;
  if (!s) return null;
  let best = null;
  for (const o of riders) {
    if (!sameRoad(me, o)) continue;
    const along = leadOf(me, o);
    if (along === null) continue;
    const kmh = o.speed100 / 100;
    const aside = (((s.roadPosition ?? 0) - (o.roadPosition ?? 0)) / UNIT_PER_M) * (s.reverse ? -1 : 1);
    if (!(along > 0 && along <= 25) || Math.abs(aside) >= IN_LINE_M) continue;
    if (!best || along < best.along) best = { along, aside, closingKmh: (s.speed ?? 0) - kmh };
  }
  return best;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Per tick de natuurkunde: vermogen dat over is voor de lucht, en of de seconde bruikbaar is. */
function steps(ticks, minKmh) {
  const out = [];
  let previous = null;
  for (const tick of ticks) {
    const s = tick.me?.state;
    if (!s || !Number.isFinite(s.speed) || !Number.isFinite(s.power)) {
      previous = null;
      continue;
    }
    const v = s.speed / 3.6;
    const kg = (tick.me.athlete?.weight ?? 75) + BIKE_KG;
    const dt = previous ? (tick.t - previous.t) / 1000 : 0;
    const accel = previous && dt > 0.5 && dt < 2.5 ? (v - previous.v) / dt : null;
    const grade = Number.isFinite(s.grade) ? s.grade : 0;
    const usable = accel !== null && s.speed >= minKmh && Math.abs(grade) <= FLAT && Math.abs(accel) <= STEADY && s.power > 50;
    const forAir = usable ? s.power - CRR * kg * G * v - kg * G * grade * v - kg * accel * v : null;
    out.push({ tick, v, forAir, draftW: Number.isFinite(s.draft) ? s.draft : 0, usable });
    previous = { t: tick.t, v };
  }
  return out;
}

export function analyse(capture, { minKmh = 25 } = {}) {
  const all = steps(capture.ticks, minKmh);
  const solo = all.filter((step) => step.usable && step.draftW <= 1 && step.forAir > 0);
  const cdaFits = solo.map((step) => step.forAir / (0.5 * RHO * step.v ** 3));
  const cda = median(cdaFits);

  const buckets = BUCKETS.map((bucket) => ({ ...bucket, shown: [], got: [], expected: [] }));
  const dropping = { shown: [], got: [] };
  const passing = { shown: [], got: [] };
  let wheelTicks = 0;
  let wheelNoDraft = 0;
  let boxSeconds = 0;
  let boxLostW = 0;
  for (const step of all) {
    const wheel = wheelAhead(step.tick.me, step.tick.riders);
    const wheelGap = wheel ? wheel.along - BIKE_LENGTH_M : null;
    if (wheelGap !== null && step.tick.me.state.speed >= minKmh && wheelGap >= 0.5 && wheelGap <= 6) {
      wheelTicks++;
      if (step.draftW <= 1) wheelNoDraft++;
    }
    if (!wheel || !step.usable || !cda || step.draftW <= 1) continue;
    const air = 0.5 * RHO * cda * step.v ** 3;
    const shown = step.draftW / air;
    const got = 1 - step.forAir / air;
    const gap = wheelGap;
    if (wheel.closingKmh < OPENING_KMH) {
      dropping.shown.push(shown);
      dropping.got.push(got);
      continue;
    }
    if (wheel.closingKmh >= THROUGH_KMH) {
      passing.shown.push(shown);
      passing.got.push(got);
      continue;
    }
    const share = boxShare(wheel.along, wheel.aside);
    if (share >= 0.9) {
      boxSeconds++;
      boxLostW += (shown - got) * air;
    }
    const bucket = buckets.find((item) => gap >= item.from && gap < item.to);
    if (!bucket) continue;
    bucket.shown.push(shown);
    bucket.got.push(got);
    bucket.expected.push(expectedApplied(shown, share));
  }
  const row = (item) => ({
    label: item.label,
    seconds: item.shown.length,
    shown: median(item.shown),
    got: median(item.got),
    expected: item.expected ? median(item.expected) : null,
  });
  return {
    cda,
    soloSeconds: solo.length,
    rows: [...buckets.map(row), row({ ...dropping, label: "terugzakken" }), row({ ...passing, label: "passeren 3+ km/u" })],
    box: { seconds: boxSeconds, meanLostW: boxSeconds ? boxLostW / boxSeconds : null },
    ttCheck: { wheelSeconds: wheelTicks, noDraftSeconds: wheelNoDraft },
  };
}

const pct = (value) => (value === null ? "   –" : `${(value * 100).toFixed(0).padStart(3)}%`);

export function report(result) {
  const lines = [];
  if (!result.cda) {
    lines.push("Te weinig seconden zonder draft (vlak, gelijkmatig) om je CdA te bepalen. Rij ook een stuk alleen.");
    return lines.join("\n");
  }
  lines.push(`CdA uit ${result.soloSeconds} s zonder draft: ${result.cda.toFixed(3)} m²${result.soloSeconds < 60 ? " (weinig data)" : ""}`);
  lines.push("");
  lines.push("Draft als deel van je luchtweerstand, mediaan (alleen vlak en gelijkmatig):");
  lines.push("wielafstand          seconden  getoond  gemeten  DS verwacht");
  for (const row of result.rows) {
    if (!row.seconds) continue;
    lines.push(`${row.label.padEnd(20)}${String(row.seconds).padStart(8)}  ${pct(row.shown)}     ${pct(row.got)}     ${row.expected === null ? "" : pct(row.expected)}`);
  }
  lines.push("");
  lines.push("ZWB-pacingplan rekent met 30% (DRAFT_CDA_FACTOR 0,7).");
  if (result.box.seconds) {
    lines.push(`In de volle box: ${result.box.seconds} s, gemiddeld ${result.box.meanLostW.toFixed(0)} W minder draft dan getoond.`);
  }
  if (result.ttCheck.wheelSeconds) {
    lines.push(
      `Wiel 0,5–6 m voor je: ${result.ttCheck.wheelSeconds} s, waarvan ${result.ttCheck.noDraftSeconds} s met 0 W draft` +
        " (bijna allemaal = geen draft, zoals op een tijdritfiets).",
    );
  }
  lines.push("");
  lines.push("Per seconde is 'gemeten' ruis; kijk naar bakken met minstens een paar honderd seconden.");
  return lines.join("\n");
}

if (import.meta.main) {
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
}
