// Race-analyse uit een eigen opname van de Director Sportif: waar je reed, niet
// alleen wat je trapte (docs/director-sportif-penalty-box.md).
//
//   node scripts/ds-capture-race.mjs <ds-capture-....ndjson.gz> [--kaart racekaart.json]
//
// --kaart  de racekaart van de eventpagina (knop Racekaart): dan ook je plek
//          voor elke sprint en KOM. Zonder kaart vallen die weg.
//
// Wat het geeft:
// 1. Hoe je reed: tijd alleen, op kop, in de box, op de rand ervan, achter een
//    wiel vrij van de box, en in de groep naast de lijn; plus wat de box je
//    kostte (geschat met de regel van de Director Sportif).
// 2. Je plek in de groep 30 s voor elke sprint en KOM en op de banner, en je
//    vermogen in het segment.
// 3. Waar je gelost werd: het moment dat de renners voor je in je groep binnen
//    30 s meer dan 2 s wegreden, met je vermogen en draft vlak ervoor, en of je
//    daarna weer aansloot.
// 4. Powerups: waar je ze gebruikte, met je plek ervoor en erna.
//
// Leest alleen getallen; de andere renners staan anoniem in de opname en dat
// blijven ze. Drukt geen namen af, schrijft niets weg.

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  BIKE_LENGTH_M,
  BOX_FLOOR,
  BOX_WHEEL_TOP,
  OPENING_KMH,
  THROUGH_KMH,
  analyse as analyseDraft,
  boxShare,
  leadOf,
  readCapture,
  sameRoad,
  wheelAhead,
} from "./ds-capture-draft.mjs";

const RHO = 1.225;
/** Meer dan zoveel seconden tussen twee renners is een nieuwe groep (zoals de Director Sportif). */
export const GROUP_GAP_S = 1;
/** Zonder eigen CdA uit de opname. */
const DEFAULT_CDA = 0.3;
const MIN_KMH = 10;
/** Vanaf zoveel weg gereden telt als gelost. */
export const DROP_GAP_S = 2;
export const DROP_WINDOW_S = 30;
const DROP_MIN_GROUP = 3;

export const SITUATIONS = ["alleen", "op kop", "in de box", "rand van de box", "achter het wiel", "naast de lijn"];

/** Je groep op dit moment: grootte, je plek van voren, en wie er voor je in zit (anonieme ID's). */
export function groupOf(me, riders) {
  const s = me?.state;
  if (!s) return null;
  const v = Math.max((s.speed ?? 0) / 3.6, 1);
  const order = [{ id: null, lead: 0 }];
  for (const o of riders) {
    if (!sameRoad(me, o)) continue;
    const lead = leadOf(me, o);
    if (lead !== null) order.push({ id: o.id, lead });
  }
  order.sort((a, b) => b.lead - a.lead);
  const mine = order.findIndex((item) => item.id === null);
  let start = mine;
  let end = mine;
  while (start > 0 && (order[start - 1].lead - order[start].lead) / v <= GROUP_GAP_S) start--;
  while (end < order.length - 1 && (order[end].lead - order[end + 1].lead) / v <= GROUP_GAP_S) end++;
  return {
    size: end - start + 1,
    place: mine - start + 1,
    ahead: order.slice(start, mine).map((item) => item.id),
  };
}

/** Waar je zat, in de woorden van SITUATIONS. */
export function situationOf(group, wheel) {
  if (!group || group.size < 2) return "alleen";
  if (group.place === 1) return "op kop";
  if (wheel && wheel.along - BIKE_LENGTH_M <= 6) {
    const holding = wheel.closingKmh >= OPENING_KMH && wheel.closingKmh < THROUGH_KMH;
    const share = holding ? boxShare(wheel.along, wheel.aside) : 0;
    if (share >= 0.9) return "in de box";
    if (share >= 0.15) return "rand van de box";
    return "achter het wiel";
  }
  return "naast de lijn";
}

const kmOf = (tick) => {
  const m = tick.me?.state?.eventDistance;
  return Number.isFinite(m) && m > 0 ? m / 1000 : null;
};

/**
 * De ticks van de race. Een opname loopt vaak ook door de warming-up (een vrije
 * rit, eventSubgroupId 0) en het einde van een vorig event; de race is het
 * event met de meeste seconden. Zonder event: alles met een eigen status.
 */
export function raceTicks(capture) {
  const own = capture.ticks.filter((tick) => tick.me?.state && (tick.me.state.speed ?? 0) >= MIN_KMH);
  const count = new Map();
  for (const tick of own) {
    const id = tick.me.state.eventSubgroupId;
    if (id && kmOf(tick) !== null) count.set(id, (count.get(id) ?? 0) + 1);
  }
  const [event] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [];
  const inEvent = own.filter((tick) => kmOf(tick) !== null && (event == null || tick.me.state.eventSubgroupId === event));
  return inEvent.length > 60 ? inEvent : own;
}

function average(values) {
  const list = values.filter((value) => Number.isFinite(value));
  return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
}

/** Tick die het dichtst bij tijdstip t ligt (ms), binnen 2 s. */
function tickAt(ticks, t) {
  let best = null;
  for (const tick of ticks) {
    if (Math.abs(tick.t - t) <= 2000 && (!best || Math.abs(tick.t - t) < Math.abs(best.t - t))) best = tick;
  }
  return best;
}

/** `card`: de racekaart van de eventpagina (JSON), of weglaten. */
export function analyseRace(capture, card) {
  const ticks = raceTicks(capture);
  const cda = analyseDraft(capture).cda ?? DEFAULT_CDA;
  const startT = ticks[0]?.t ?? 0;

  // 1. Plek per seconde, en wat de box kostte.
  const seconds = Object.fromEntries(SITUATIONS.map((name) => [name, 0]));
  let boxJ = 0;
  const perTick = [];
  for (let i = 0; i < ticks.length; i++) {
    const tick = ticks[i];
    const dt = i > 0 ? Math.min(2, (tick.t - ticks[i - 1].t) / 1000) : 1;
    const group = groupOf(tick.me, tick.riders);
    const wheel = wheelAhead(tick.me, tick.riders);
    const situation = situationOf(group, wheel);
    seconds[situation] += dt;
    if (wheel && (situation === "in de box" || situation === "rand van de box")) {
      const v = tick.me.state.speed / 3.6;
      const air = 0.5 * RHO * cda * v ** 3;
      const draftW = tick.me.state.draft ?? 0;
      const share = boxShare(wheel.along, wheel.aside);
      boxJ += share * Math.max(0, Math.min(draftW, BOX_WHEEL_TOP * air) - BOX_FLOOR * air) * dt;
    }
    perTick.push({ tick, group, situation });
  }

  // 2. Sprints en KOM's van de racekaart.
  const segments = [];
  for (const item of card?.items ?? []) {
    if (item.kind !== "sprint" && item.kind !== "kom") continue;
    const bannerM = item.km * 1000;
    const lineM = bannerM + (item.lengthKm ?? 0) * 1000;
    const atBanner = perTick.find((row) => (kmOf(row.tick) ?? -1) * 1000 >= bannerM);
    if (!atBanner) continue;
    const before = perTick.find((row) => row.tick.t >= atBanner.tick.t - 30000);
    const inside = perTick.filter((row) => {
      const m = (kmOf(row.tick) ?? -1) * 1000;
      return m >= bannerM && m <= lineM;
    });
    segments.push({
      name: item.name,
      kind: item.kind,
      km: item.km,
      scored: Boolean(item.scored),
      before: before ? { place: before.group.place, size: before.group.size, situation: before.situation } : null,
      banner: { place: atBanner.group.place, size: atBanner.group.size },
      watts: average(inside.map((row) => row.tick.me.state.power)),
      seconds: inside.length,
    });
  }

  // 3. Gelost: de renners voor je in je groep rijden binnen 30 s meer dan 2 s weg.
  const drops = [];
  let skipUntil = -Infinity;
  for (const row of perTick) {
    if (row.tick.t < skipUntil || row.group.size < DROP_MIN_GROUP || row.group.ahead.length < 2) continue;
    const later = tickAt(ticks, row.tick.t + DROP_WINDOW_S * 1000);
    if (!later) continue;
    const v = Math.max(later.me.state.speed / 3.6, 1);
    const ids = new Set(row.group.ahead);
    const present = later.riders.filter((o) => ids.has(o.id) && sameRoad(later.me, o));
    const gone = present.filter((o) => (leadOf(later.me, o) ?? 0) / v > DROP_GAP_S);
    if (present.length < 2 || gone.length < present.length / 2) continue;
    // Het moment: de eerste seconde dat een van hen niet meer in je groep zit.
    const goneIds = new Set(gone.map((o) => o.id));
    const split =
      perTick.find((r) => r.tick.t >= row.tick.t && r.tick.t <= later.t && [...goneIds].some((id) => !r.group.ahead.includes(id))) ?? row;
    const lead = perTick.filter((r) => r.tick.t >= split.tick.t - 30000 && r.tick.t <= split.tick.t);
    const back = perTick.find((r) => r.tick.t > later.t && r.tick.t <= later.t + 180000 && r.group.ahead.some((id) => ids.has(id)) && r.group.size >= 2);
    drops.push({
      minute: (split.tick.t - startT) / 60000,
      km: kmOf(split.tick),
      groupSize: row.group.size,
      watts30: average(lead.map((r) => r.tick.me.state.power)),
      draft30: average(lead.map((r) => r.tick.me.state.draft)),
      grade: split.tick.me.state.grade ?? null,
      backAfterS: back ? Math.round((back.tick.t - row.tick.t) / 1000) : null,
    });
    skipUntil = split.tick.t + 120000;
  }

  // 4. Powerups: het moment dat er een actief wordt.
  const powerups = [];
  let previous = null;
  for (let i = 0; i < perTick.length; i++) {
    const active = perTick[i].tick.me.state.activePowerUp || null;
    if (active && active !== previous) {
      const before = perTick[Math.max(0, i - 1)];
      const after = perTick.find((r) => r.tick.t >= perTick[i].tick.t + 15000);
      powerups.push({
        powerup: String(active),
        minute: (perTick[i].tick.t - startT) / 60000,
        km: kmOf(perTick[i].tick),
        before: { place: before.group.place, size: before.group.size, situation: before.situation },
        after: after ? { place: after.group.place, size: after.group.size } : null,
      });
    }
    previous = active;
  }

  const total = Object.values(seconds).reduce((sum, value) => sum + value, 0);
  return { cda, total, seconds, boxKj: boxJ / 1000, segments, drops, powerups, withCard: Boolean(card) };
}

const POWERUP_NAMES = {
  AERO: "aerohelm",
  DRAFTBOOST: "draft boost (van)",
  LIGHTNESS: "veer",
  NINJA: "spook",
  UNDRAFTABLE: "burrito",
  STEAMROLLER: "stoomwals",
  ANVIL: "aambeeld",
};

const minutes = (s) => {
  const r = Math.round(s);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`;
};
const kmText = (km) => (km === null ? "" : ` km ${km.toFixed(1).replace(".", ",")}`);
const place = (p) => `plek ${p.place} van ${p.size}`;

export function reportRace(result) {
  const lines = [];
  lines.push(`Race: ${minutes(result.total)} min, CdA ${result.cda.toFixed(3)} m²`);
  lines.push("");
  lines.push("1. Waar je reed");
  for (const name of SITUATIONS) {
    const s = result.seconds[name];
    if (!s) continue;
    lines.push(`   ${name.padEnd(17)} ${minutes(s).padStart(6)}  ${String(Math.round((s / result.total) * 100)).padStart(3)}%`);
  }
  lines.push(`   De box kostte naar schatting ${result.boxKj.toFixed(0)} kJ (regel van de Director Sportif, niet gemeten).`);
  lines.push("");
  lines.push("2. Sprints en KOM's");
  if (!result.withCard) lines.push("   Geen racekaart opgegeven (--kaart).");
  else if (!result.segments.length) lines.push("   Geen segment van de kaart in de opname gevonden.");
  for (const seg of result.segments) {
    const before = seg.before ? `30 s ervoor ${place(seg.before)} (${seg.before.situation})` : "30 s ervoor onbekend";
    const watts = seg.watts === null ? "" : `, ${Math.round(seg.watts)} W in ${seg.seconds} s`;
    lines.push(`   ${seg.name}${kmText(seg.km)}${seg.scored ? " (punten)" : ""}: ${before}, op de banner ${place(seg.banner)}${watts}`);
  }
  lines.push("");
  lines.push("3. Gelost");
  if (!result.drops.length) lines.push("   Niet gezien.");
  for (const drop of result.drops) {
    const back = drop.backAfterS === null ? "niet meer aangesloten" : `na ${drop.backAfterS} s weer aangesloten`;
    const grade = drop.grade === null ? "" : `, helling ${(drop.grade * 100).toFixed(1).replace(".", ",")}%`;
    lines.push(
      `   min ${minutes(drop.minute * 60)}${kmText(drop.km)}: uit een groep van ${drop.groupSize}; 30 s ervoor ` +
        `${Math.round(drop.watts30 ?? 0)} W, draft ${Math.round(drop.draft30 ?? 0)} W${grade}; ${back}`,
    );
  }
  lines.push("");
  lines.push("4. Powerups");
  if (!result.powerups.length) lines.push("   Geen gebruikt.");
  for (const pu of result.powerups) {
    const after = pu.after ? `, 15 s later ${place(pu.after)}` : "";
    lines.push(`   ${POWERUP_NAMES[pu.powerup] ?? pu.powerup}, min ${minutes(pu.minute * 60)}${kmText(pu.km)}: ${place(pu.before)} (${pu.before.situation})${after}`);
  }
  return lines.join("\n");
}

if (import.meta.main) {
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
}
