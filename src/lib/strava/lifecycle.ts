// De toestandsmachine van een Strava-koppeling.
//
// Achtergrond: strava_connections had geen enkele kolom om vast te leggen dat een
// koppeling dood is (migratie 0148 voegt ze toe). Een ingetrokken koppeling werd
// daardoor elke cronrun opnieuw geprobeerd, en een lid dat in de app ontkoppelde
// bleef op Strava's kant gekoppeld. Beide kosten ons plekken in de athlete cap.
//
// Twee tijdstempels, geen statuskolom:
//   revoked_at       -- de koppeling is opgeheven; de app negeert de rij vanaf nu.
//   deauthorized_at  -- Strava's kant is ook echt los.
// Zolang het eerste gezet is en het tweede niet, moet de sweeper de
// deauthorize-call nog doen. Daarom blijft de rij staan: we hebben de token nog
// nodig. Pas als deauthorized_at gezet is mag de rij (en de ruwe data) weg.
//
// De beslisfuncties hieronder zijn puur, zodat ze zonder database te testen zijn.

export const REVOKED_REASONS = [
  /** Lid drukte zelf op "Ontkoppel Strava". */
  "member",
  /** Lid verwijderde zijn account (AVG art. 17). */
  "account_deleted",
  /** Lid trok de app in op strava.com; kwam binnen als webhook-event. */
  "strava",
  /** Refresh-token wordt niet meer geaccepteerd — feitelijk hetzelfde als 'strava'. */
  "invalid_grant",
  /** Opgeruimd wegens langdurige inactiviteit, na waarschuwing. */
  "inactive",
  /** Beheerder ruimde de koppeling namens het lid op. */
  "admin",
  /** Lid stapte over naar ritten via intervals.icu (lib/intervals/ride-sync.ts). */
  "switched_to_intervals",
  /** Lid ontkoppelde zelf en koos ervoor zijn ritten in ZWB te houden. */
  "member_keep_data",
] as const;

export type RevokedReason = (typeof REVOKED_REASONS)[number];

/**
 * Of de opgehaalde Strava-data na het opheffen blijft staan. Besluit van de
 * eigenaar (2026-10-01): als het lid daar bij het ontkoppelen zelf voor kiest.
 * Sinds 2026-12-03 ook bij overstappen naar intervals.icu: dat geeft ritten die
 * via Strava in intervals.icu komen niet door, dus wissen liet gaten achter.
 * De keuze zit in de reden, zodat ook de nachtrun hem kent als de
 * deauthorisatie eerst mislukte.
 */
export function keepsStravaData(reason: string | null | undefined): boolean {
  return reason === "member_keep_data" || reason === "switched_to_intervals";
}

export function isRevokedReason(value: unknown): value is RevokedReason {
  return (REVOKED_REASONS as readonly string[]).includes(String(value));
}

export type RevocationPatch = {
  revoked_at: string;
  revoked_reason: RevokedReason;
  deauthorized_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
};

/**
 * Welke kolommen horen bij deze revocatie?
 *
 * `deauthorized` staat op true zodra er niets meer te deauthoriseren valt: het lid
 * trok het op strava.com in, de token is al dood, of onze deauthorize-call is
 * geslaagd. Staat het op false, dan blijft de rij op de werklijst van de sweeper.
 */
export function revocationPatch(
  reason: RevokedReason,
  options: { deauthorized: boolean; at?: Date; error?: string | null } = {
    deauthorized: false,
  },
): RevocationPatch {
  const at = (options.at ?? new Date()).toISOString();
  const error = options.error?.trim() || null;
  return {
    revoked_at: at,
    revoked_reason: reason,
    deauthorized_at: options.deauthorized ? at : null,
    last_error: error,
    last_error_at: error ? at : null,
  };
}

/**
 * Wat een (her)koppeling moet schoonvegen. Zonder dit blijft een lid dat opnieuw
 * koppelt gemarkeerd staan als opgeheven en wordt hij door de sync overgeslagen.
 */
export function reconnectPatch() {
  return {
    revoked_at: null,
    revoked_reason: null,
    deauthorized_at: null,
    inactivity_warned_at: null,
    consecutive_failures: 0,
    last_error: null,
    last_error_at: null,
  };
}

export type InactivityDecision =
  /** Recent gereden of ingelogd: niets doen (en een eerdere waarschuwing intrekken). */
  | "active"
  /** Voldoet aan de inactiviteitsdrempel en is nog niet gewaarschuwd. */
  | "warn"
  /** Gewaarschuwd, respijt verstreken, nog steeds stil: opheffen. */
  | "revoke"
  /** Gewaarschuwd, respijt loopt nog. */
  | "waiting";

export type InactivityInput = {
  /** Laatste rit in strava_activities. */
  lastActivityAt: string | null;
  /** Laatst in de app gezien (`member_last_seen()`), zie migratie 0189. */
  lastSeenAt: string | null;
  /**
   * Wie koppelt is op dat moment in de app. Ondergrens voor lastSeenAt, zodat een
   * lid zonder bekende sessie niet meteen als afwezig telt.
   */
  connectedAt?: string | null;
  inactivityWarnedAt: string | null;
  now: Date;
  inactiveMonths: number;
  graceDays: number;
  /**
   * Strengere regel zolang de atletenlimiet krap is: wie `days` dagen niet in de
   * app is geweest verliest de koppeling, ook als hij nog rijdt. De waarschuwing
   * valt `graceDays` eerder, zodat het verlies op dag `days` zelf valt.
   */
  loginRule?: { days: number; graceDays: number } | null;
};

/** Beleid voor de loginregel: alleen zolang de limiet op dit aantal of lager staat. */
export const LOGIN_RULE_MAX_CAP = 10;

export type LoginRuleConfig = { days: number; graceDays: number };

/**
 * Of de loginregel geldt. Besluit van de eigenaar (2026-09-23): na 90 dagen
 * zonder bezoek vervalt de koppeling, zolang de limiet 10 is. Gaat de limiet
 * omhoog, dan zet STRAVA_ATHLETE_CAP de regel vanzelf uit.
 */
export function loginRuleFor(options: {
  athleteCap: number;
  days: number;
  graceDays: number;
}): LoginRuleConfig | null {
  if (options.athleteCap > LOGIN_RULE_MAX_CAP) return null;
  if (options.days < 1) return null;
  const graceDays = Math.min(Math.max(1, options.graceDays), options.days - 1);
  return { days: options.days, graceDays: Math.max(1, graceDays) };
}

function daysBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 86400_000);
}

function laterOf(a: string | null | undefined, b: string | null | undefined) {
  const pa = a ? Date.parse(a) : NaN;
  const pb = b ? Date.parse(b) : NaN;
  if (!Number.isFinite(pa)) return Number.isFinite(pb) ? (b as string) : null;
  if (!Number.isFinite(pb)) return a as string;
  return pa >= pb ? (a as string) : (b as string);
}

function monthsBefore(now: Date, months: number): Date {
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - months);
  return cutoff;
}

function isAfter(value: string | null, cutoff: Date): boolean {
  if (!value) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && parsed > cutoff.getTime();
}

/**
 * Inactiviteitsbeleid: een koppeling die niets meer oplevert en waarvan het lid
 * niet meer langskomt, houdt een plek bezet die een actief lid kan gebruiken.
 *
 * Bewust twee signalen: iemand kan maandenlang niet fietsen maar wel de app
 * gebruiken. Alleen wie op beide fronten stil is komt in aanmerking, en dan nog
 * pas na een waarschuwing plus respijtperiode.
 *
 * Daarbovenop de loginregel (`loginRule`): zolang de limiet krap is, telt alleen
 * bezoek aan de app. Rijden zonder langs te komen houdt de plek dan niet vast.
 */
export function decideInactivity(input: InactivityInput): InactivityDecision {
  return evaluateInactivity(input).decision;
}

/**
 * Zelfde beslissing, plus het respijt dat erbij hoort; de waarschuwing noemt dat
 * aantal dagen.
 */
export function evaluateInactivity(input: InactivityInput): {
  decision: InactivityDecision;
  graceDays: number;
} {
  const seenAt = laterOf(input.lastSeenAt, input.connectedAt);
  const cutoff = monthsBefore(input.now, input.inactiveMonths);
  const yearRuleHits = !(
    isAfter(input.lastActivityAt, cutoff) || isAfter(seenAt, cutoff)
  );

  const rule = input.loginRule;
  const loginRuleHits = rule
    ? !isAfter(seenAt, daysBefore(input.now, rule.days - rule.graceDays))
    : false;

  if (!yearRuleHits && !loginRuleHits) {
    return { decision: "active", graceDays: input.graceDays };
  }

  // Raken beide regels, dan geldt de kortste termijn.
  const graceDays =
    loginRuleHits && rule ? Math.min(rule.graceDays, input.graceDays) : input.graceDays;

  if (!input.inactivityWarnedAt) return { decision: "warn", graceDays };

  const warnedAt = Date.parse(input.inactivityWarnedAt);
  if (!Number.isFinite(warnedAt)) return { decision: "warn", graceDays };

  const graceEnds = warnedAt + graceDays * 86400_000;
  return {
    decision: input.now.getTime() >= graceEnds ? "revoke" : "waiting",
    graceDays,
  };
}

/**
 * Gegooid zodra een koppeling niet meer bruikbaar is. Bestaat zodat de cron een
 * dode koppeling kan overslaan in plaats van 'm als generieke fout te tellen en
 * de volgende run opnieuw te proberen — precies het gedrag dat Strava "stale
 * athletes" noemt.
 */
export class StravaConnectionRevokedError extends Error {
  readonly reason: RevokedReason;

  constructor(reason: RevokedReason, message?: string) {
    super(message ?? "De Strava-koppeling van dit lid is niet meer geldig.");
    this.name = "StravaConnectionRevokedError";
    this.reason = reason;
  }
}
