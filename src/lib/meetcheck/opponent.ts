// Meetcheck fase 3: één tegenstander nakijken, op verzoek. Puur.
//
// Dezelfde regels als bij leden (rules.ts), maar strenger: een tegenstander kan
// niets toelichten. Er is pas iets te zien bij racevermogen én gewicht tegelijk,
// of bij één van die twee in drie races op rij. Anders "niets opvallends", ook
// bij te weinig races. Feiten zonder oordeel; gewicht alleen als verandering in
// procenten, nooit in kilo's (besluit eigenaar, 2026-12-02). Niets wordt
// bewaard: de server rekent dit uit bij het opvragen.

import {
  median,
  raceFinding,
  RULES,
  weightFinding,
  type MeetcheckFinding,
  type MeetcheckRace,
} from "@/lib/meetcheck/rules";
import { meetcheckDate } from "@/lib/meetcheck/text";

/** Eén race van de tegenstander, uit meetcheck_race_facts (0382). */
export type OpponentRace = MeetcheckRace & {
  zwiftEventId: string;
  eventName: string | null;
  /** "POWER_METER", "VIRTUAL_POWER" of null. */
  powerType: string | null;
};

export type OpponentRaceFact = {
  zwiftEventId: string;
  day: string;
  eventName: string | null;
  eventType: string;
  /** Beste 20 minuten in W/kg, op twee decimalen. */
  cp20Wkg: number | null;
  /** Gewicht tegenover de races vóór het signaal, in procenten (negatief: lichter). */
  weightPct: number | null;
  estimated: boolean;
  /** Deze race hoort bij de reeks die opvalt. */
  marked: boolean;
};

export type OpponentCheck =
  | { status: "none" }
  | {
      status: "signal";
      race: MeetcheckFinding | null;
      /** Het beste van de 90 dagen vóór de reeks, in W/kg. */
      raceBest: number | null;
      weight: MeetcheckFinding | null;
      races: OpponentRaceFact[];
    };

const DAY_MS = 86_400_000;
const round2 = (value: number) => Math.round(value * 100) / 100;
const round1 = (value: number) => Math.round(value * 10) / 10;
const byTime = (a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at);
const streakOf = (finding: MeetcheckFinding | null) => Number(finding?.detail.races ?? 0);

/** De strenge regel: twee signalen tegelijk, of één in drie races op rij. */
export function opponentTriggered(race: MeetcheckFinding | null, weight: MeetcheckFinding | null): boolean {
  if (race && weight) return true;
  return streakOf(race) >= 3 || streakOf(weight) >= 3;
}

export function opponentCheck(races: OpponentRace[], today: string): OpponentCheck {
  const sorted = [...races].sort(byTime);
  const race = raceFinding(sorted, today);
  const weight = weightFinding(sorted, today);
  if (!opponentTriggered(race, weight)) return { status: "none" };

  // Het beste van dezelfde soort race in de 90 dagen vóór de reeks.
  let raceBest: number | null = null;
  const raceType = race ? String(race.detail.soort ?? "") : "";
  if (race) {
    const start = sorted.find((r) => r.day === race.since && r.eventType === raceType);
    const from = start ? Date.parse(start.at) - RULES.raceDays * DAY_MS : 0;
    const earlier = sorted.filter(
      (r) =>
        r.eventType === raceType &&
        start &&
        r.at < start.at &&
        Date.parse(r.at) >= from &&
        r.cp20Watts != null &&
        r.weightKg != null &&
        r.weightKg > 0,
    );
    if (earlier.length > 0) raceBest = round2(Math.max(...earlier.map((r) => (r.cp20Watts as number) / (r.weightKg as number))));
  }

  // Het gewicht van vóór de reeks: de mediaan van hooguit 3 races in 6 weken.
  let weightBase: number | null = null;
  if (weight) {
    const weighed = sorted.filter((r) => r.weightKg != null && r.weightKg > 0);
    const startIndex = weighed.findIndex((r) => r.day === weight.since);
    const start = weighed[startIndex];
    if (start) {
      const from = Date.parse(start.at) - RULES.baseDays * DAY_MS;
      const earlier = weighed.slice(0, startIndex).filter((r) => Date.parse(r.at) >= from).slice(-RULES.weightRaces);
      if (earlier.length > 0) weightBase = median(earlier.map((r) => r.weightKg as number));
    }
  }

  // De races vanaf 90 dagen vóór het vroegste begin, tot nu.
  const firstSince = [race?.since, weight?.since].filter((d): d is string => Boolean(d)).sort()[0];
  const shownFrom = Date.parse(`${firstSince}T12:00:00Z`) - RULES.raceDays * DAY_MS;
  const raceEnd = race ? race.since : null;
  const raceStreak = streakOf(race);
  const weightStreak = streakOf(weight);
  const raceMarked = new Set(
    race
      ? sorted
          .filter((r) => r.eventType === raceType && r.day >= (raceEnd as string) && r.cp20Watts != null && r.weightKg)
          .slice(0, raceStreak)
          .map((r) => r.zwiftEventId)
      : [],
  );
  const weightMarked = new Set(
    weight
      ? sorted
          .filter((r) => r.day >= weight.since && r.weightKg)
          .slice(0, weightStreak)
          .map((r) => r.zwiftEventId)
      : [],
  );

  const facts = sorted
    .filter((r) => Date.parse(r.at) >= shownFrom)
    .map((r) => ({
      zwiftEventId: r.zwiftEventId,
      day: r.day,
      eventName: r.eventName,
      eventType: r.eventType,
      cp20Wkg: r.cp20Watts != null && r.weightKg ? round2(r.cp20Watts / r.weightKg) : null,
      weightPct: weightBase && r.weightKg ? round1((100 * (r.weightKg - weightBase)) / weightBase) : null,
      estimated: r.powerType != null && r.powerType !== "POWER_METER",
      marked: raceMarked.has(r.zwiftEventId) || weightMarked.has(r.zwiftEventId),
    }));

  return { status: "signal", race, raceBest, weight, races: facts };
}

const pct = (value: number) => `${String(Math.abs(value)).replace(".", ",")} %`;
const wkgNl = (value: number) => `${value.toFixed(2).replace(".", ",")} W/kg`;
const TYPE_NL: Record<string, string> = { RACE: "races", TIME_TRIAL: "tijdritten", TEAM_TIME_TRIAL: "ploegentijdritten" };
const TYPE_EN: Record<string, string> = { RACE: "races", TIME_TRIAL: "time trials", TEAM_TIME_TRIAL: "team time trials" };

/** De feiten in zinnen, voor het scherm. */
export function opponentLines(check: Extract<OpponentCheck, { status: "signal" }>): string[] {
  const lines: string[] = [];
  if (check.race) {
    const type = TYPE_NL[String(check.race.detail.soort)] ?? "races";
    lines.push(
      `Beste 20 minuten in ${streakOf(check.race)} ${type} op rij vanaf ${meetcheckDate(check.race.since)} minstens ${pct(check.race.value)} boven het eigen beste van de 90 dagen ervoor${check.raceBest ? ` (${wkgNl(check.raceBest)})` : ""}.`,
    );
  }
  if (check.weight) {
    lines.push(
      `Zwift-gewicht in ${streakOf(check.weight)} races op rij vanaf ${meetcheckDate(check.weight.since)} minstens ${pct(check.weight.value)} lager dan de races ervoor.`,
    );
  }
  return lines;
}

export const zwiftPowerProfileUrl = (zwiftId: string | number) => `https://zwiftpower.com/profile.php?z=${zwiftId}`;
export const zwiftPowerEventUrl = (zwiftEventId: string | number) => `https://zwiftpower.com/events.php?zid=${zwiftEventId}`;

const EN_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const enDate = (day: string) => EN_DATE.format(new Date(`${day}T12:00:00Z`));
const pctEn = (value: number) => `${Math.abs(value).toFixed(1)}%`;

/** De tekst voor een klacht, in het Engels: feiten en links, geen oordeel. */
export function opponentComplaintText(
  check: Extract<OpponentCheck, { status: "signal" }>,
  rider: { name: string; zwiftId: string | number },
  race: { title: string; day: string; zwiftEventId: string | number },
): string {
  const lines = [
    "Request to review rider data (Zwift Racing League)",
    "",
    `Rider: ${rider.name}, Zwift ID ${rider.zwiftId} – ${zwiftPowerProfileUrl(rider.zwiftId)}`,
    `Race: ${race.title}, ${enDate(race.day)} – ${zwiftPowerEventUrl(race.zwiftEventId)}`,
    "",
    "Observed in the Zwift race results:",
  ];
  if (check.race) {
    const type = TYPE_EN[String(check.race.detail.soort)] ?? "races";
    lines.push(
      `- Best 20-minute power in ${streakOf(check.race)} ${type} in a row from ${enDate(check.race.since)}: at least ${pctEn(check.race.value)} above the rider's best of the previous 90 days${check.raceBest ? ` (${check.raceBest.toFixed(2)} W/kg)` : ""}.`,
    );
  }
  if (check.weight) {
    lines.push(
      `- Zwift weight in ${streakOf(check.weight)} races in a row from ${enDate(check.weight.since)}: at least ${pctEn(check.weight.value)} lower than in the races before.`,
    );
  }
  lines.push("", "Races:");
  for (const fact of check.races) {
    const parts = [
      fact.cp20Wkg != null ? `20 min ${fact.cp20Wkg.toFixed(2)} W/kg` : "20 min unknown",
      fact.weightPct != null ? `weight ${fact.weightPct > 0 ? "+" : fact.weightPct < 0 ? "-" : ""}${pctEn(fact.weightPct)}` : null,
      fact.estimated ? "estimated power" : null,
    ].filter(Boolean);
    lines.push(`- ${enDate(fact.day)}${fact.eventName ? ` ${fact.eventName}` : ""}: ${parts.join(", ")} – ${zwiftPowerEventUrl(fact.zwiftEventId)}`);
  }
  lines.push("", "This lists public race data only. It is not an accusation; please review.");
  return lines.join("\n");
}
