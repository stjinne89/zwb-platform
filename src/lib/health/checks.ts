// Lichte integratie-health-checks. Detecteert stille breuk van externe bronnen
// (scrapers/onofficiële API's/verlopen cookies) zodat een beheerder het merkt
// vóór een lid klaagt. Bewust goedkoop: reachability + inhoud-marker, geen
// volledige scrape. De evaluatie is gescheiden van het ophalen zodat de pure
// beoordeling testbaar is zonder netwerk.

import { safeFetch } from "@/lib/net/safe-fetch";
import { isSrcName, parseSrcRace, SRC_EVENTS_FEED_URL, type SrcFeedRow } from "@/lib/src/feed";
import { getClub } from "@/lib/club";

export type HealthCheckResult = {
  source: string;
  ok: boolean;
  detail: string;
};

const TIMEOUT_MS = 12_000;

// ---- Pure evaluators (geen netwerk; unit-getest) ------------------------------

export function evaluateZwiftFeed(
  status: number,
  payload: unknown,
): HealthCheckResult {
  const source = "zwift_feed";
  if (status !== 200) {
    return { source, ok: false, detail: `HTTP ${status}` };
  }
  if (!Array.isArray(payload)) {
    return { source, ok: false, detail: "geen JSON-array (structuur gewijzigd?)" };
  }
  return { source, ok: true, detail: `${payload.length} events bereikbaar` };
}

export function evaluateMyWhoosh(status: number, html: string): HealthCheckResult {
  const source = "mywhoosh";
  if (status !== 200) {
    return { source, ok: false, detail: `HTTP ${status}` };
  }
  if (!html.includes("event.mywhoosh.com/event/detail")) {
    return { source, ok: false, detail: "geen event-links in HTML (markup gewijzigd?)" };
  }
  return { source, ok: true, detail: "event-listing bereikbaar" };
}

// De agenda-feed van MyWhoosh waar de SRC-kalender op draait (migr. 0200). Geen
// SRC-race erin is geen storing: tussen de finale en de volgende maandag kan de
// lijst leeg zijn. Een SRC-race die we niet meer kunnen lezen wel.
export function evaluateSrcFeed(status: number, payload: unknown): HealthCheckResult {
  const source = "mywhoosh_src";
  if (status !== 200) {
    return { source, ok: false, detail: `HTTP ${status}` };
  }
  const rows = (payload as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) {
    return { source, ok: false, detail: "geen eventlijst (structuur gewijzigd?)" };
  }
  const src = (rows as SrcFeedRow[]).filter((row) => isSrcName(row?.name));
  const unreadable = src.filter((row) => !parseSrcRace(row));
  if (unreadable.length > 0) {
    return { source, ok: false, detail: `${unreadable.length} SRC-races onleesbaar (structuur gewijzigd?)` };
  }
  return { source, ok: true, detail: `${src.length} SRC-races in de feed` };
}

// Reachability-probe voor een bron waar we alleen heen linken of die we scrapen.
// `configured`-false → niet als storing tellen, alleen melden dat het ongebruikt is.
export function evaluateReachable(
  source: string,
  status: number,
  configured = true,
): HealthCheckResult {
  if (!configured) {
    return { source, ok: true, detail: "overgeslagen (niet geconfigureerd)" };
  }
  if (status >= 200 && status < 300) {
    return { source, ok: true, detail: `HTTP ${status}` };
  }
  return { source, ok: false, detail: `HTTP ${status}` };
}

/**
 * Garmin LiveTrack uitlezen zonder browser: een niet-bestaande sessie geeft
 * 404 zolang de CSRF-aanpak werkt. 403 = Garmin weigert ons; renners staan dan
 * alleen nog als "live, met link" op de kaart.
 */
export function evaluateGarminLiveTrack(status: number, configured = true): HealthCheckResult {
  const source = "garmin_livetrack";
  if (!configured) return { source, ok: true, detail: "overgeslagen (niet geconfigureerd)" };
  if (status === 404) return { source, ok: true, detail: "CSRF-route werkt" };
  if (status === 403) return { source, ok: false, detail: "Garmin weigert (HTTP 403)" };
  return { source, ok: false, detail: `HTTP ${status}` };
}

/**
 * Komen er nog webhook-events binnen? Sinds we niet meer pollen is dit het enige
 * signaal dat de Strava-koppeling nog leeft: valt de subscription weg (Strava
 * verwijdert 'm bij herhaald falen van onze callback), dan blijft de app stil
 * zonder foutmelding. De drempel is ruim, want 's nachts rijdt niemand.
 */
export function evaluateStravaWebhook(
  hasSubscription: boolean,
  lastEventAt: string | null,
  maxSilentHours: number,
  now = new Date(),
): HealthCheckResult {
  const source = "strava_webhook";
  if (!hasSubscription) {
    return { source, ok: false, detail: "geen actieve subscription" };
  }
  if (!lastEventAt) {
    return { source, ok: true, detail: "subscription actief, nog geen events" };
  }
  const parsed = Date.parse(lastEventAt);
  if (!Number.isFinite(parsed)) {
    return { source, ok: false, detail: "laatste event heeft geen geldige datum" };
  }
  const hours = Math.round((now.getTime() - parsed) / 3600_000);
  return hours > maxSilentHours
    ? { source, ok: false, detail: `${hours}u geen events` }
    : { source, ok: true, detail: `laatste event ${hours}u geleden` };
}

/**
 * Lukt de resultatensync zelf? Bereikbaarheid van de site zegt daar niets over:
 * WTRL gaf sinds juni 401 op een verlopen cookie terwijl de homepage gewoon 200
 * bleef geven. De sync schrijft per bron `last_error`; die is hier de maat.
 */
export function evaluateTeamResultSync(
  source: string,
  rows: { last_error: string | null; last_synced_at: string | null }[],
): HealthCheckResult {
  if (rows.length === 0) {
    return { source, ok: true, detail: "geen actieve bronnen" };
  }
  const failing = rows.filter((row) => row.last_error);
  if (failing.length > 0) {
    const first = (failing[0].last_error ?? "").slice(0, 120);
    return { source, ok: false, detail: `${failing.length} van ${rows.length} bronnen falen: ${first}` };
  }
  const synced = rows.filter((row) => row.last_synced_at).length;
  return synced === 0
    ? { source, ok: true, detail: `${rows.length} bronnen, nog niet gesynchroniseerd` }
    : { source, ok: true, detail: `${rows.length} bronnen zonder fout` };
}

/**
 * Draait de ritten-sync via intervals.icu (lib/intervals/ride-sync.ts)? Maat is
 * de nieuwste `last_synced_at` van de leden met die bron: de cron schrijft hem
 * elke run, ook bij een fout. Eén lid met een ingetrokken sleutel maakt de bron
 * niet rood; dat staat in de detail en op /beheer/strava.
 */
export function evaluateIntervalsRides(
  rows: { last_synced_at: string | null; last_ride_sync_error: string | null }[],
  maxSilentHours: number,
  now = new Date(),
): HealthCheckResult {
  const source = "intervals_rides";
  if (rows.length === 0) {
    return { source, ok: true, detail: "geen leden met ritten via intervals.icu" };
  }
  const times = rows
    .map((row) => Date.parse(row.last_synced_at ?? ""))
    .filter((time) => Number.isFinite(time));
  const failing = rows.filter((row) => row.last_ride_sync_error).length;
  if (times.length === 0) {
    return { source, ok: false, detail: `${rows.length} leden, nog nooit gesynct` };
  }
  const hours = Math.round((now.getTime() - Math.max(...times)) / 3600_000);
  if (hours > maxSilentHours) {
    return { source, ok: false, detail: `${hours}u geen sync-run` };
  }
  if (failing === rows.length) {
    return { source, ok: false, detail: `alle ${rows.length} leden falen` };
  }
  return {
    source,
    ok: true,
    detail:
      failing > 0
        ? `laatste run ${hours}u geleden, ${failing} van ${rows.length} leden met fout`
        : `laatste run ${hours}u geleden, ${rows.length} leden`,
  };
}

/**
 * Draait de nacht-cron van de trainingsschema's? Maat is het aantal rijen in
 * `training_adaptation_runs` van de laatste 24 uur tegen het daggemiddelde van
 * de zeven dagen daarvoor. Op 9-10 november 2026 haalde hij 6 runs tegen
 * gemiddeld 23 en bleven 19 generaties in de rij staan, zonder dat iemand het
 * merkte (doorlichting 2026-12). Onder `minAverage` is er te weinig om te
 * vergelijken en telt een stille dag niet als storing.
 */
export function evaluateTrainingCron(
  last24h: number,
  previousWeek: number,
  minAverage = 5,
): HealthCheckResult {
  const source = "training_cron";
  const average = previousWeek / 7;
  if (average < minAverage) {
    return { source, ok: true, detail: `${last24h} runs in 24u (te weinig om te vergelijken)` };
  }
  const rounded = Math.round(average);
  if (last24h < average / 2) {
    return { source, ok: false, detail: `${last24h} runs in 24u, gemiddeld ${rounded} per dag` };
  }
  return { source, ok: true, detail: `${last24h} runs in 24u, gemiddeld ${rounded} per dag` };
}

/**
 * Weigert de AI-aanbieder de sleutel? Twee generaties met een 401 binnen 24 uur
 * is geen toeval meer. Op 23 november 2026 faalden er vier in vier minuten, en
 * dat bleek pas uit de doorlichting. Of de sleutel er is, meet "openai" al.
 */
export function evaluateAiAuthFailures(failures: number, threshold = 2): HealthCheckResult {
  const source = "ai_auth";
  if (failures >= threshold) {
    return { source, ok: false, detail: `${failures} generaties met 401 in 24u` };
  }
  return {
    source,
    ok: true,
    detail: failures === 0 ? "geen 401 in 24u" : `${failures} generatie met 401 in 24u`,
  };
}

export function evaluateEnvPresent(
  source: string,
  present: boolean,
): HealthCheckResult {
  return present
    ? { source, ok: true, detail: "sleutel aanwezig" }
    : { source, ok: false, detail: "env-sleutel ontbreekt" };
}

// ---- Netwerk-runner -----------------------------------------------------------

async function withTimeout(url: string): Promise<Response> {
  const clubShort = (await getClub()).texts.shortName;
  return safeFetch(url, {
    cache: "no-store",
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "user-agent": `${clubShort}-healthcheck/1.0` },
  });
}

async function guard(
  source: string,
  fn: () => Promise<HealthCheckResult>,
): Promise<HealthCheckResult> {
  try {
    return await fn();
  } catch (err) {
    return {
      source,
      ok: false,
      detail: err instanceof Error ? err.message : "onbekende fout",
    };
  }
}

/** Draait alle probes parallel en levert één resultaat per bron. */
export async function runIntegrationHealthChecks(): Promise<HealthCheckResult[]> {
  return Promise.all([
    guard("zwift_feed", async () => {
      const res = await withTimeout(
        "https://us-or-rly101.zwift.com/api/public/events/upcoming",
      );
      const payload = res.status === 200 ? await res.json().catch(() => null) : null;
      return evaluateZwiftFeed(res.status, payload);
    }),
    guard("mywhoosh", async () => {
      const res = await withTimeout("https://mywhoosh.com/events/");
      const html = res.status === 200 ? await res.text().catch(() => "") : "";
      return evaluateMyWhoosh(res.status, html);
    }),
    guard("mywhoosh_src", async () => {
      const res = await withTimeout(SRC_EVENTS_FEED_URL);
      const payload = res.status === 200 ? await res.json().catch(() => null) : null;
      return evaluateSrcFeed(res.status, payload);
    }),
    guard("zwiftpower", async () => {
      const res = await withTimeout("https://zwiftpower.com/");
      return evaluateReachable("zwiftpower", res.status);
    }),
    // Bezoekt de ladder met de bewaarde sessie: dat verlengt hem elk uur met
    // 24 uur, en meldt het als hij toch verliep (club-ladder/session.ts).
    guard("ladder", async () => {
      const { checkLadderSession } = await import("@/lib/club-ladder/session");
      const session = await checkLadderSession();
      if (!session.configured) return evaluateReachable("ladder", 0, false);
      return { source: "ladder", ok: session.ok, detail: session.detail };
    }),
    guard("wtrl", async () => {
      const configured = Boolean(process.env.WTRL_COOKIE);
      if (!configured) return evaluateReachable("wtrl", 0, false);
      const res = await withTimeout("https://www.wtrl.racing/");
      return evaluateReachable("wtrl", res.status);
    }),
    ...(["wtrl", "club_ladder"] as const).map((provider) => {
      const source = provider === "wtrl" ? "wtrl_sync" : "ladder_sync";
      return guard(source, async () => {
        const { createAdminClient } = await import("@/lib/supabase/admin");
        const { data, error } = await createAdminClient()
          .from("team_result_sources")
          .select("last_error, last_synced_at")
          .eq("provider", provider)
          .eq("enabled", true);
        if (error) return { source, ok: false, detail: error.message };
        return evaluateTeamResultSync(
          source,
          (data ?? []) as { last_error: string | null; last_synced_at: string | null }[],
        );
      });
    }),
    guard("garmin_livetrack", async () => {
      if (!process.env.LIVE_INBOUND_DOMAIN) return evaluateGarminLiveTrack(0, false);
      const { probeGarminLiveTrack } = await import("@/lib/live/external-livetrack");
      return evaluateGarminLiveTrack(await probeGarminLiveTrack());
    }),
    // De bron heet nog "openai" zodat de bestaande meldingen blijven kloppen; hij
    // kijkt naar de sleutel van de aanbieder die AI_PROVIDER kiest.
    guard("openai", async () => {
      const { aiConfigured } = await import("@/lib/ai/settings");
      return evaluateEnvPresent("openai", aiConfigured());
    }),
    guard("intervals_rides", async () => {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const admin = createAdminClient();
      const [connections, strava] = await Promise.all([
        admin
          .from("intervals_connections")
          .select("profile_id, last_synced_at, last_ride_sync_error"),
        admin.from("strava_connections").select("profile_id"),
      ]);
      if (connections.error) {
        return { source: "intervals_rides", ok: false, detail: connections.error.message };
      }
      const withStrava = new Set(
        ((strava.data ?? []) as { profile_id: string }[]).map((row) => row.profile_id),
      );
      const rows = (
        (connections.data ?? []) as {
          profile_id: string;
          last_synced_at: string | null;
          last_ride_sync_error: string | null;
        }[]
      ).filter((row) => !withStrava.has(row.profile_id));
      return evaluateIntervalsRides(rows, 3);
    }),
    guard("training_cron", async () => {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const admin = createAdminClient();
      const now = Date.now();
      const dayAgo = new Date(now - 86_400_000).toISOString();
      const weekBefore = new Date(now - 8 * 86_400_000).toISOString();
      const [recent, previous] = await Promise.all([
        admin
          .from("training_adaptation_runs")
          .select("id", { count: "exact", head: true })
          .gte("created_at", dayAgo),
        admin
          .from("training_adaptation_runs")
          .select("id", { count: "exact", head: true })
          .gte("created_at", weekBefore)
          .lt("created_at", dayAgo),
      ]);
      const error = recent.error ?? previous.error;
      if (error) return { source: "training_cron", ok: false, detail: error.message };
      return evaluateTrainingCron(recent.count ?? 0, previous.count ?? 0);
    }),
    guard("ai_auth", async () => {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const { count, error } = await createAdminClient()
        .from("training_ai_generations")
        .select("id", { count: "exact", head: true })
        .eq("status", "failed")
        .gte("created_at", new Date(Date.now() - 86_400_000).toISOString())
        .or("error.ilike.%401%,error.ilike.%authentication_error%");
      if (error) return { source: "ai_auth", ok: false, detail: error.message };
      return evaluateAiAuthFailures(count ?? 0);
    }),
    guard("strava_webhook", async () => {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const admin = createAdminClient();
      const [{ data: subscription }, { data: lastEvent }] = await Promise.all([
        admin
          .from("strava_webhook_subscriptions")
          .select("id")
          .is("deleted_at", null)
          .limit(1)
          .maybeSingle(),
        admin
          .from("strava_webhook_events")
          .select("received_at")
          .order("received_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      return evaluateStravaWebhook(
        Boolean(subscription),
        (lastEvent?.received_at as string | null) ?? null,
        48,
      );
    }),
  ]);
}
