// De workout van een Zwift-groepstraining: duur, zwaarte en blokken.
//
// Elke subgroep van een `GROUP_WORKOUT` verwijst met `customUrl` naar een
// workoutbestand op cdn.zwift.com (gemeten 2026-11-27: bij alle 17 group
// workouts in de upcoming-lijst, ook bij een ZWB-clubevent; zonder login te
// lezen). Dat is ZWO-XML, ook als de naam op `.xml` eindigt.
//
// Een ZWB-blok duurt hele minuten en kent binnen een blok alleen een burst
// vooraan of een vaste aan/uit-herhaling. zwoBlocks rondt de stappen daarom af
// op minuten: een korte sprint wordt een burst vooraan het volgende blok, een
// andere korte stap gaat op in het blok ervoor. Bij een warming-up als INEOS
// Pre-Race Warm-up wijkt dat hooguit 12 seconden af; een ladder van 60/45/30/15
// seconden (Twenty Torch) wordt een grove benadering. In Zwift rijdt het lid
// toch de workout van het event. Eerst was dit één blok (keuze eigenaar
// 2026-11-27); minuutblokken sinds 2026-12-01, toen de echte warming-up er was.

import { INTENSITY_FTP_RANGE, MAX_BURST_SECONDS } from "@/lib/training/workouts";

export type ZwoBlockKind = "warmup" | "cooldown" | "steady" | "free";

/** Eén blok van hele minuten; vermogen in %FTP. */
export type ZwoBlock = {
  minutes: number;
  low: number;
  high: number;
  kind: ZwoBlockKind;
  /** Een sprint vooraan het blok, in seconden (zie WorkoutBlock.burstSeconds). */
  burstSeconds?: number;
};

export type ZwoSummary = {
  name: string | null;
  seconds: number;
  /**
   * Het vermogen in %FTP dat over de hele duur dezelfde belasting geeft als de
   * stappen samen: de kwadratisch gemiddelde fractie. TSS rekent met IF², dus
   * één blok op dit vermogen telt even zwaar als de workout zelf.
   */
  pct: number;
  /** De stappen, afgerond op hele minuten; samen precies de afgeronde duur. */
  blocks: ZwoBlock[];
};

/** Vrij rijden heeft geen doel; telt als het midden van de duurband. */
const FREE_RIDE_FRACTION =
  (INTENSITY_FTP_RANGE.endurance[0] + INTENSITY_FTP_RANGE.endurance[1]) / 200;
/** Een all-out stap zonder doel, als een burst. */
const MAX_EFFORT_FRACTION = 1.5;
/** Hoger dan dit is geen fractie van FTP meer; dan geldt de stap als vrij rijden. */
const MAX_FRACTION = 3;
/** Een workout langer dan dit is geen bruikbaar bestand. */
const MAX_SECONDS = 12 * 3600;
/** Een korte stap vanaf dit vermogen is een sprint en wordt een burst. */
const BURST_FROM_FRACTION = 1.2;
/** Korter dan dit is geen eigen blok; zo'n stap gaat op in een buurblok. */
const MIN_BLOCK_SECONDS = 60;
/** Meer blokken maken we er niet van. */
const MAX_BLOCKS = 120;

type Segment = { seconds: number; low: number; high: number; kind: ZwoBlockKind };

function attributes(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of text.matchAll(/([A-Za-z]+)\s*=\s*"([^"]*)"/g)) out[match[1].toLowerCase()] = match[2];
  return out;
}

function seconds(value: string | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function fraction(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= MAX_FRACTION ? n : null;
}

/** Een stap van `low` naar `high`; gelijk bij een vaste stap. */
function segment(
  duration: number,
  low: number | null,
  high: number | null,
  kind: ZwoBlockKind = "steady",
): Segment | null {
  if (duration <= 0) return null;
  const from = low ?? high ?? FREE_RIDE_FRACTION;
  const to = high ?? low ?? FREE_RIDE_FRACTION;
  return { seconds: duration, low: from, high: to, kind };
}

function stepSegments(tag: string, attrs: Record<string, string>): Segment[] {
  const duration = seconds(attrs.duration);
  const one = (step: Segment | null) => (step ? [step] : []);
  switch (tag) {
    case "steadystate":
    case "solidstate": {
      const power = fraction(attrs.power);
      return one(
        power != null
          ? segment(duration, power, power)
          : segment(duration, fraction(attrs.powerlow), fraction(attrs.powerhigh)),
      );
    }
    case "warmup":
      return one(segment(duration, fraction(attrs.powerlow), fraction(attrs.powerhigh), "warmup"));
    case "cooldown":
      return one(segment(duration, fraction(attrs.powerlow), fraction(attrs.powerhigh), "cooldown"));
    case "ramp":
      return one(segment(duration, fraction(attrs.powerlow), fraction(attrs.powerhigh)));
    case "intervalst": {
      const repeat = Math.max(1, Math.round(Number(attrs.repeat) || 1));
      const on = segment(
        seconds(attrs.onduration),
        fraction(attrs.onpower) ?? fraction(attrs.poweronlow),
        fraction(attrs.onpower) ?? fraction(attrs.poweronhigh),
      );
      const off = segment(
        seconds(attrs.offduration),
        fraction(attrs.offpower) ?? fraction(attrs.powerofflow),
        fraction(attrs.offpower) ?? fraction(attrs.poweroffhigh),
      );
      const pair = [on, off].filter((part): part is Segment => part !== null);
      return Array.from({ length: repeat }, () => pair).flat();
    }
    case "freeride":
      return one(segment(duration, FREE_RIDE_FRACTION, FREE_RIDE_FRACTION, "free"));
    case "maxeffort":
      return one(segment(duration, MAX_EFFORT_FRACTION, MAX_EFFORT_FRACTION));
    default:
      return [];
  }
}

/** Het gemiddelde van f² over een lineaire stap van a naar b. */
function meanSquare({ low: a, high: b }: Segment): number {
  return (a * a + a * b + b * b) / 3;
}

type Item = { seconds: number; low: number; high: number; kind: ZwoBlockKind; burst: number };

/** Twee stappen samen: de tijd opgeteld, het bereik van beide. */
function merge(into: Item, part: { seconds: number; low: number; high: number }): void {
  into.seconds += part.seconds;
  into.low = Math.min(into.low, part.low, part.high);
  into.high = Math.max(into.high, part.low, part.high);
}

function item(part: Segment, burst = 0): Item {
  return {
    seconds: part.seconds + burst,
    // Een aflopende stap (cooling-down) als bereik van laag naar hoog.
    low: Math.min(part.low, part.high),
    high: Math.max(part.low, part.high),
    kind: part.kind,
    burst,
  };
}

/**
 * De stappen als blokken van hele minuten. Puur.
 *
 * 1. Een stap van hooguit MAX_BURST_SECONDS vanaf 120% is een sprint: die wordt
 *    de burst vooraan de stap erna (het blok duurt dan beide samen).
 * 2. Een andere stap korter dan een minuut gaat op in het blok ervoor, met het
 *    bereik van beide; de eerste stap in het blok erna.
 * 3. De grenzen worden afgerond op hele minuten vanaf het begin, zodat de som
 *    precies de afgeronde duur is. Een blok dat zo op 0 minuten uitkomt, gaat op
 *    in het blok ervoor.
 */
function zwoBlocks(segments: Segment[]): ZwoBlock[] {
  const items: Item[] = [];
  let pendingBurst = 0;
  for (const part of segments) {
    const peak = Math.max(part.low, part.high);
    if (part.seconds <= MAX_BURST_SECONDS && peak >= BURST_FROM_FRACTION) {
      pendingBurst += part.seconds;
      continue;
    }
    const last = items[items.length - 1];
    if (pendingBurst > 0) {
      items.push(item(part, pendingBurst));
      pendingBurst = 0;
    } else if (last && (part.seconds < MIN_BLOCK_SECONDS || (last.seconds < MIN_BLOCK_SECONDS && !last.burst))) {
      merge(last, part);
    } else {
      items.push(item(part));
    }
  }
  // Een sprint helemaal aan het eind heeft geen blok erna: hij telt mee in het laatste.
  if (pendingBurst > 0) {
    const last = items[items.length - 1];
    if (last) merge(last, { seconds: pendingBurst, low: MAX_EFFORT_FRACTION, high: MAX_EFFORT_FRACTION });
    else items.push({ seconds: pendingBurst, low: MAX_EFFORT_FRACTION, high: MAX_EFFORT_FRACTION, kind: "steady", burst: 0 });
  }

  const blocks: ZwoBlock[] = [];
  let start = 0;
  let carry: Item | null = null;
  for (const current of items) {
    const end = start + current.seconds;
    const minutes = Math.round(end / 60) - Math.round(start / 60);
    start = end;
    const part: Item = carry ? { ...current, low: Math.min(current.low, carry.low), high: Math.max(current.high, carry.high) } : current;
    if (minutes <= 0) {
      const previous = blocks[blocks.length - 1];
      if (previous) {
        previous.low = Math.min(previous.low, Math.round(part.low * 100));
        previous.high = Math.max(previous.high, Math.round(part.high * 100));
      } else {
        carry = part;
      }
      continue;
    }
    carry = null;
    const burst = Math.min(part.burst, MAX_BURST_SECONDS, minutes * 60 - 1);
    blocks.push({
      minutes,
      low: Math.round(part.low * 100),
      high: Math.round(part.high * 100),
      kind: part.kind,
      ...(burst > 0 ? { burstSeconds: burst } : {}),
    });
  }
  return blocks.slice(0, MAX_BLOCKS);
}

/**
 * Duur, belastingsgelijk vermogen en blokken van een ZWO-bestand, of null als
 * het geen fietsworkout is of er geen stappen in staan. Puur.
 */
export function summarizeZwo(xml: string): ZwoSummary | null {
  if (!/<workout_file\b/i.test(xml)) return null;
  const sport = /<sportType>\s*([^<]*?)\s*<\/sportType>/i.exec(xml)?.[1]?.toLowerCase();
  if (sport && sport !== "bike") return null;

  const body = /<workout>([\s\S]*?)<\/workout>/i.exec(xml)?.[1] ?? "";
  const segments = [...body.matchAll(/<([A-Za-z]+)\b([^>]*)>/g)].flatMap((match) =>
    stepSegments(match[1].toLowerCase(), attributes(match[2])),
  );
  const total = segments.reduce((sum, part) => sum + part.seconds, 0);
  if (total <= 0 || total > MAX_SECONDS) return null;

  const weighted = segments.reduce((sum, part) => sum + part.seconds * meanSquare(part), 0);
  const name = /<name>\s*([^<]*?)\s*<\/name>/i.exec(xml)?.[1] ?? "";
  return {
    name: decodeEntities(name).trim() || null,
    seconds: Math.round(total),
    pct: Math.round(Math.sqrt(weighted / total) * 100),
    blocks: zwoBlocks(segments),
  };
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Alleen workoutbestanden van Zwift zelf; een andere host halen we niet op. */
export function isZwiftWorkoutUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "cdn.zwift.com";
  } catch {
    return false;
  }
}
