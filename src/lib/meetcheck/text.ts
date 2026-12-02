// De zin bij een signaal, voor de kaart op Mijn statistieken, het trainersscherm
// en de pop-up. Puur. De uitleg (waarom, wat je kunt doen) staat op
// /hulp/training#meetcheck, niet in het scherm.

import type { MeetcheckKind } from "@/lib/meetcheck/rules";

export type MeetcheckLineInput = {
  kind: MeetcheckKind;
  since: string;
  value: number;
  detail: Record<string, unknown>;
};

const DATE = new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "long", timeZone: "UTC" });

export function meetcheckDate(day: string): string {
  return DATE.format(new Date(`${day}T12:00:00Z`));
}

const pct = (value: number) => `${String(Math.abs(value)).replace(".", ",")} %`;
const kg = (value: number) => `${String(Math.abs(value)).replace(".", ",")} kg`;
const text = (value: unknown, fallback: string) => {
  const s = typeof value === "string" ? value.trim() : "";
  return s && s !== "?" ? s : fallback;
};
const count = (value: unknown, fallback: number) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

/** Eén zin. `own`: het lid zelf ("je"); anders de trainer ("de renner"). */
export function meetcheckLine(signal: MeetcheckLineInput, own: boolean): string {
  const since = meetcheckDate(signal.since);
  switch (signal.kind) {
    case "twee-meters": {
      const device = text(signal.detail.apparaat, "de tweede opname");
      const rides = count(signal.detail.ritten, 3);
      return `Zwift meet ${pct(signal.value)} hoger dan ${device}, in ${rides} ritten sinds ${since}.`;
    }
    case "apparaat": {
      const where = signal.detail.binnen === false ? "buiten" : "binnen";
      const device = text(signal.detail.apparaat, "een nieuw apparaat");
      return own
        ? `Sinds ${since} trap je ${where} ${pct(signal.value)} meer watt bij dezelfde hartslag, met ${device}.`
        : `Sinds ${since} trapt de renner ${where} ${pct(signal.value)} meer watt bij dezelfde hartslag, met ${device}.`;
    }
    case "racevermogen": {
      const races = count(signal.detail.races, 2);
      return own
        ? `Je beste 20 minuten ligt sinds ${since} in ${races} races op rij ${pct(signal.value)} boven je beste van daarvoor.`
        : `De beste 20 minuten ligt sinds ${since} in ${races} races op rij ${pct(signal.value)} boven het beste van daarvoor.`;
    }
    case "gewicht":
      return own
        ? `Je Zwift-gewicht is sinds ${since} ${pct(signal.value)} lager dan in je races daarvoor.`
        : `Het Zwift-gewicht is sinds ${since} ${pct(signal.value)} lager dan in de races daarvoor.`;
    case "profielgewicht":
      return own
        ? `Je Zwift-gewicht ligt sinds ${since} ${kg(signal.value)} ${signal.value > 0 ? "boven" : "onder"} het gewicht op je profiel.`
        : `Het Zwift-gewicht ligt sinds ${since} ${kg(signal.value)} ${signal.value > 0 ? "boven" : "onder"} het gewicht op het profiel.`;
  }
}

/** De tekst van de pop-up bij een nieuw signaal. */
export function meetcheckNoticeBody(signal: MeetcheckLineInput): string {
  return `${meetcheckLine(signal, true)} Klopt dat, sluit het dan af bij Mijn statistieken.`;
}

export const MEETCHECK_NOTE_MAX = 280;

/** Opschonen voor opslag: witruimte eraf, hooguit 280 tekens. */
export function cleanMeetcheckNote(value: unknown): string | null {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!s || s.length > MEETCHECK_NOTE_MAX) return null;
  return s;
}
