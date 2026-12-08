// Live ZRL-stand voor één ZWB-teamevent: Zwift-data ophalen en doorrekenen.
//
// Tijdens de race wordt niets opgeslagen. De Zwift-kant is 15 s gecachet per
// Zwift-event, dus de belasting op Zwift is gelijk bij één of duizend kijkers
// (hetzelfde patroon als src/lib/live/external-timing.ts). Zodra alle renners
// binnen zijn, bevriest deze module de ruwe Zwift-data van het event (migr.
// 0197): daarna rekent de stand alleen nog uit de database. Direct na de finish
// kijkt iedereen tegelijk, en juist dan knijpt Zwift het serviceaccount af.
// Daarnaast de plaats van ons team (migr. 0188), voor de raceweekpagina; de
// cron `/api/zrl/freeze` zorgt dat beide ook gebeuren als niemand kijkt. Zie
// docs/live-zrl-dashboard.md.

import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  fetchEntrants,
  fetchSegmentResults,
  fetchSubgroupResults,
  fetchZwiftEvent,
  type SubgroupResult,
} from "@/lib/events/zwift-club";
import { routeSegments } from "@/lib/zwift/route-segments";
import {
  scoreRace,
  type Passage,
  type Rider,
  type ScoreResult,
  type ZrlScoringFormat,
} from "@/lib/zrl-live/scoring";
import { extractTeamTag, pickTeamLabel, teamKey, zrlLeagueKey } from "@/lib/zrl-live/team-tags";
import { carriedTeams, parseDivisionKey, resolveTeamLabels, type CarriedRow } from "@/lib/zrl-live/team-resolve";
import { freezeZrlTeamResult, RACE_OVER_AFTER_MS } from "@/lib/zrl-live/team-result";
import { getClub } from "@/lib/club";
import { zrlFormatFromZwift } from "@/lib/events/zrl-format";

/** Geen nieuwe passage of uitslag meer: dan noemen we de stand definitief. */
const QUIET_BEFORE_FINAL_MS = 15 * 60 * 1000;
/**
 * Heeft iedereen die aan de race begon een finishtijd, dan wachten we alleen
 * nog even op passages die Zwift later doorgeeft (mediaan 9 s, 2026-09-22).
 */
const ALL_IN_QUIET_MS = 2 * 60 * 1000;

/**
 * Tot hoe lang na de laatste subgroepstart passages meetellen. Een ZRL-race duurt
 * ongeveer drie kwartier (de traagste finisher van 22 september: 58 minuten).
 * Daarna halen we een vast venster op in plaats van "tot nu": wie dagen later
 * over hetzelfde segment rijdt, verandert de uitslag niet meer, en er komen geen
 * tienduizenden passages van de rest van de wereld mee.
 */
export const RACE_WINDOW_MS = 2 * 60 * 60 * 1000;

/**
 * Zo lang na de eigen finishtijd telt een passage nog mee. Ligt de laatste sprint
 * op de finishlijn (Urumaze, Tidepool Sprint, 2026-10-06), dan kan Zwift die
 * passage net na de finishtijd stempelen. Doorfietsen levert binnen deze marge
 * geen nieuwe sprint op, en `scoreRace` negeert passages boven het aantal op de route.
 */
export const FINISH_MARGIN_MS = 10 * 1000;

type ZwiftSubgroup = {
  id: string;
  label: string;
  startAt: number;
  routeId: string | null;
  laps: number;
  /** TTT: tijd tussen twee startrijen. Ontbreekt in data van vóór 2026-10-13. */
  rowGapMs?: number;
};

export type RaceData = {
  fetchedAt: number;
  eventName: string;
  format: ZrlScoringFormat;
  subgroups: Array<
    ZwiftSubgroup & {
      entrants: Array<{ zwiftId: string; name: string }>;
      results: SubgroupResult[];
      /** Zwift gaf de uitslag zonder fout (leeg kan ook: nog niemand binnen). */
      resultsOk: boolean;
    }
  >;
  passages: Passage[];
  /** Alle segmenten van de route kwamen zonder fout terug. */
  segmentsOk: boolean;
  /**
   * Uitslag en passages hebben vermogen (ZWBeter racen). Ontbreekt in data van
   * vóór 2026-10-15; loadZwiftRaceData vult die één keer aan.
   */
  withPower?: boolean;
  /**
   * De uitslag heeft de ZRS van vóór de race (`scoreBefore`). Ontbreekt in data
   * van vóór 2026-10-28; loadZwiftRaceData vult die één keer aan.
   */
  withScores?: boolean;
  /** Zwifts `eventType`: "RACE", "TIME_TRIAL" of "TEAM_TIME_TRIAL". Ontbreekt in data van vóór 2026-10-15. */
  eventType?: string;
};

function toMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function parseSubgroups(event: unknown): ZwiftSubgroup[] {
  const rows = ((event as { eventSubgroups?: unknown[] })?.eventSubgroups ?? []) as Array<Record<string, unknown>>;
  return rows.flatMap((row) => {
    const startAt = toMs(row.eventSubgroupStart);
    if (row.id == null || startAt == null) return [];
    const rowGapMs = Number((row.timeTrialOptions as { timeGapBetweenRowsMs?: unknown } | null)?.timeGapBetweenRowsMs);
    return [{
      ...(rowGapMs > 0 ? { rowGapMs } : {}),
      id: String(row.id),
      label: String(row.subgroupLabel ?? ""),
      startAt,
      routeId: row.routeId == null ? null : String(row.routeId),
      laps: Number(row.laps) || 1,
    }];
  });
}

/**
 * Het format voor de telling, uit wat Zwift opgeeft (zie zrlFormatFromZwift).
 * Onbekend telt als puntenrace, net als de Race of Truth.
 */
export function zrlFormatOf(event: unknown): ZrlScoringFormat {
  const format = zrlFormatFromZwift(event);
  return format === "ttt" || format === "scratch" ? format : "points";
}

export type RaceSubgroup = RaceData["subgroups"][number];

/** Finishmoment per renner (Unix-ms): doorfietsen na de finish telt niet. */
function finishMoments(subgroup: RaceSubgroup): Map<number, number> {
  return new Map(
    subgroup.results
      .filter((r) => r.durationMs != null)
      .map((r) => [r.profileId, subgroup.startAt + (r.durationMs as number) + FINISH_MARGIN_MS]),
  );
}

/**
 * Is de uitslag van deze subgroep compleet? Alle renners die aan de race
 * begonnen, hebben een finishtijd en er kwam even niets meer binnen; of er kwam
 * een kwartier niets meer binnen (wie niet finisht, is uitgestapt). Alleen
 * passages die meetellen: doorfietsen na de eigen finish houdt de stand anders
 * "voorlopig" zolang iemand uitrijdt over een sprint.
 */
export function subgroupSettled(subgroup: RaceSubgroup, passages: Passage[], now: number): boolean {
  if (!subgroup.resultsOk || subgroup.results.length === 0) return false;
  const riderIds = new Set(subgroup.entrants.map((e) => Number(e.zwiftId)));
  const finishedAt = finishMoments(subgroup);
  const counted = passages.filter(
    (p) =>
      riderIds.has(p.athleteId) &&
      p.ts >= subgroup.startAt &&
      p.ts <= (finishedAt.get(p.athleteId) ?? Infinity),
  );
  let lastActivity = subgroup.startAt;
  for (const p of counted) lastActivity = Math.max(lastActivity, p.ts);
  for (const r of subgroup.results) lastActivity = Math.max(lastActivity, subgroup.startAt + (r.durationMs ?? 0));
  const quiet = now - lastActivity;
  if (quiet > QUIET_BEFORE_FINAL_MS) return true;
  const allIn = counted.every((p) => finishedAt.has(p.athleteId));
  return allIn && quiet > ALL_IN_QUIET_MS;
}

/**
 * Niemand finishte: geen uitslag, de race is al voorbij en er kwam al een
 * kwartier geen passage meer van de renners van deze groep (of geen enkele).
 * Zo'n groep hield het hele event open. Op 2026-11-24 bleven B1, B2 en C
 * onbevroren door een groep E waarin niemand reed; op 2026-12-08 Zwiftladies B
 * door een groep E waarin één renner begon en uitstapte. Zijn uitslag komt nooit.
 */
function nobodyFinished(subgroup: RaceSubgroup, passages: Passage[], now: number): boolean {
  if (!subgroup.resultsOk || subgroup.results.length > 0) return false;
  if (now - subgroup.startAt <= RACE_OVER_AFTER_MS) return false;
  const riderIds = new Set(subgroup.entrants.map((e) => Number(e.zwiftId)));
  let lastPassage = -Infinity;
  for (const p of passages) {
    if (riderIds.has(p.athleteId) && p.ts >= subgroup.startAt) lastPassage = Math.max(lastPassage, p.ts);
  }
  return now - lastPassage > QUIET_BEFORE_FINAL_MS;
}

/** Alle Zwift-data compleet en elke bezette subgroep klaar: dan mag het event bevroren worden. */
export function raceSettled(data: RaceData): boolean {
  const ridden = data.subgroups.filter(
    (s) => s.entrants.length > 0 && !nobodyFinished(s, data.passages, data.fetchedAt),
  );
  return (
    data.segmentsOk &&
    ridden.length > 0 &&
    ridden.every((subgroup) => subgroupSettled(subgroup, data.passages, data.fetchedAt))
  );
}

async function loadFrozenRaceData(zwiftEventId: string): Promise<RaceData | null> {
  try {
    const { data } = await createAdminClient()
      .from("zrl_race_snapshots")
      .select("data")
      .eq("zwift_event_id", zwiftEventId)
      .maybeSingle();
    const frozen = data?.data as RaceData | undefined;
    return frozen && Array.isArray(frozen.subgroups) && Array.isArray(frozen.passages) ? frozen : null;
  } catch {
    // Tabel nog niet toegepast of database even weg: dan gewoon bij Zwift.
    return null;
  }
}

async function saveFrozenRaceData(zwiftEventId: string, data: RaceData): Promise<void> {
  try {
    await createAdminClient()
      .from("zrl_race_snapshots")
      .upsert(
        { zwift_event_id: zwiftEventId, data, frozen_at: new Date(data.fetchedAt).toISOString() },
        { onConflict: "zwift_event_id" },
      );
  } catch {
    // Bevriezen mag de live stand nooit breken; de volgende bezoeker probeert het opnieuw.
  }
}

/**
 * Laatste goede uitslag per subgroep, binnen deze server-instance. Hapert Zwift
 * een ronde, dan blijven de finishers staan in plaats van dat FIN en podium
 * terugvallen op nul. `resultsOk` blijft dan onwaar: definitief worden of
 * bevriezen kan alleen met een verse uitslag.
 */
const lastResults = new Map<string, SubgroupResult[]>();

async function fetchRaceData(zwiftEventId: string): Promise<RaceData> {
  const zwiftEvent = await fetchZwiftEvent(zwiftEventId);
  const subgroups = parseSubgroups(zwiftEvent);
  const withRiders = await Promise.all(
    subgroups.map(async (subgroup) => {
      const [entrants, outcome] = await Promise.all([
        fetchEntrants([subgroup.id]),
        // Een haperende uitslag mag de live stand niet breken, maar mag ook niet
        // stil als "nog niemand binnen" gelden: dan zou er bevroren worden.
        fetchSubgroupResults(subgroup.id).then(
          (results) => {
            lastResults.set(subgroup.id, results);
            return { results, resultsOk: true };
          },
          () => ({ results: lastResults.get(subgroup.id) ?? [], resultsOk: false }),
        ),
      ]);
      return { ...subgroup, entrants: entrants.map(({ zwiftId, name }) => ({ zwiftId, name })), ...outcome };
    }),
  );

  const occupied = withRiders.filter((subgroup) => subgroup.entrants.length > 0);
  const entrantIds = new Set(occupied.flatMap((s) => s.entrants.map((e) => Number(e.zwiftId))));
  const segmentIds = new Set<string>();
  for (const subgroup of occupied) {
    for (const ref of (subgroup.routeId && routeSegments(subgroup.routeId, subgroup.laps)) || []) {
      segmentIds.add(ref.segmentId);
    }
  }
  const from = Math.min(...occupied.map((s) => s.startAt));
  const windowEnd = Math.max(...occupied.map((s) => s.startAt)) + RACE_WINDOW_MS;
  // Tijdens de race geeft Zwift zonder `to` alles tot nu; daarna een vast venster.
  const to = Date.now() > windowEnd ? windowEnd : undefined;
  const passages: Passage[] = [];
  let segmentsOk = true;
  if (Number.isFinite(from) && Date.now() > from) {
    const settled = await Promise.allSettled(
      [...segmentIds].map((segmentId) => fetchSegmentResults(segmentId, { from, to })),
    );
    // Eén haperend segment mag de live stand niet breken; allemaal wel een fout.
    // Bevriezen mag dan niet: de punten van dat segment ontbreken.
    const failed = settled.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed && settled.every((r) => r.status === "rejected")) throw failed.reason;
    segmentsOk = !failed;
    const perSegment = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    for (const result of perSegment.flat()) {
      if (!entrantIds.has(result.athleteId)) continue;
      passages.push({
        id: result.id,
        athleteId: result.athleteId,
        segmentId: result.segmentId,
        ts: result.ts,
        elapsed: result.elapsed,
        avgPower: result.avgPower,
        weightKg: result.weightKg,
      });
    }
  }
  const eventName = String((zwiftEvent as { name?: unknown })?.name ?? "");
  return {
    fetchedAt: Date.now(),
    eventName,
    format: zrlFormatOf(zwiftEvent),
    subgroups: withRiders,
    passages,
    segmentsOk,
    withPower: true,
    withScores: true,
    ...(typeof (zwiftEvent as { eventType?: unknown })?.eventType === "string"
      ? { eventType: (zwiftEvent as { eventType: string }).eventType }
      : {}),
  };
}

/** Het venster waarin passages van deze race vallen: vanaf de eerste start tot RACE_WINDOW_MS na de laatste. */
function raceWindow(subgroups: RaceSubgroup[]): { from: number; to: number } | null {
  const occupied = subgroups.filter((subgroup) => subgroup.entrants.length > 0);
  if (occupied.length === 0) return null;
  return {
    from: Math.min(...occupied.map((s) => s.startAt)),
    to: Math.max(...occupied.map((s) => s.startAt)) + RACE_WINDOW_MS,
  };
}

/**
 * Vult bevroren data van vóór 2026-10-15 aan met vermogen: de uitslag opnieuw
 * per subgroep, en het vermogen per passage uit de segmentresultaten, gekoppeld
 * op het passage-ID. Zwift gaf beide nog voor een race van zestien dagen eerder
 * (gemeten 2026-10-15). Lukt een deel niet, dan blijft `withPower` onwaar en
 * probeert een volgende bezoeker het opnieuw.
 */
async function addPower(data: RaceData): Promise<RaceData> {
  let ok = true;
  const subgroups: RaceData["subgroups"] = [];
  for (const subgroup of data.subgroups) {
    if (subgroup.entrants.length === 0) {
      subgroups.push(subgroup);
      continue;
    }
    try {
      subgroups.push({ ...subgroup, results: await fetchSubgroupResults(subgroup.id) });
    } catch {
      ok = false;
      subgroups.push(subgroup);
    }
  }
  const window = raceWindow(data.subgroups);
  const segmentIds = new Set(data.passages.map((p) => p.segmentId));
  const power = new Map<string, { avgPower: number | null; weightKg: number | null }>();
  for (const segmentId of segmentIds) {
    if (!window) break;
    try {
      for (const result of await fetchSegmentResults(segmentId, window)) {
        power.set(result.id, { avgPower: result.avgPower, weightKg: result.weightKg });
      }
    } catch {
      ok = false;
    }
  }
  const passages = data.passages.map((p) => ({ ...p, ...(power.get(p.id) ?? {}) }));
  // De uitslag is opnieuw opgehaald, dus de ZRS van vóór de race zit er nu ook in.
  return { ...data, subgroups, passages, withPower: ok, withScores: ok };
}

/**
 * Vult bevroren data van vóór 2026-10-28 aan met de ZRS van vóór de race: de
 * uitslag opnieuw per subgroep, alleen `scoreBefore` overgenomen. Zwift gaf hem
 * nog voor de ZRL-race van 22 september (gemeten 2026-10-28). Lukt een subgroep
 * niet, dan blijft `withScores` onwaar en probeert een volgende bezoeker het opnieuw.
 */
async function addScores(data: RaceData): Promise<RaceData> {
  let ok = true;
  const subgroups: RaceData["subgroups"] = [];
  for (const subgroup of data.subgroups) {
    if (subgroup.results.length === 0) {
      subgroups.push(subgroup);
      continue;
    }
    try {
      const scores = new Map((await fetchSubgroupResults(subgroup.id)).map((r) => [r.profileId, r.scoreBefore ?? null]));
      subgroups.push({ ...subgroup, results: subgroup.results.map((r) => ({ ...r, scoreBefore: scores.get(r.profileId) ?? null })) });
    } catch {
      ok = false;
      subgroups.push(subgroup);
    }
  }
  return { ...data, subgroups, withScores: ok };
}

/**
 * Buiten de ZRL bewaren we van renners die niet bij ZWB horen alleen wat de
 * plaats, de segmentrangen en de verwachte volgorde nodig hebben: plek, tijd,
 * segmenttijden en de ZRS van vóór de race. Geen naam, vermogen, gewicht of
 * meter: het gaat om duizenden onbekenden in een openbare race. In de ZRL blijft alles staan; de live stand leest daar de
 * teamtags uit de namen.
 */
export function minimizeRaceData(data: RaceData, keep: Set<number>): RaceData {
  return {
    ...data,
    subgroups: data.subgroups.map((subgroup) => ({
      ...subgroup,
      entrants: subgroup.entrants.map((e) => (keep.has(Number(e.zwiftId)) ? e : { zwiftId: e.zwiftId, name: "" })),
      results: subgroup.results.map((r) =>
        keep.has(r.profileId)
          ? r
          : { profileId: r.profileId, rank: r.rank, durationMs: r.durationMs, ...(r.scoreBefore !== undefined ? { scoreBefore: r.scoreBefore } : {}) },
      ),
    })),
    passages: data.passages.map((p) =>
      keep.has(p.athleteId) ? p : { id: p.id, athleteId: p.athleteId, segmentId: p.segmentId, ts: p.ts, elapsed: p.elapsed },
    ),
  };
}

/** Staat deze renner in de uitslag van een subgroep? Zonder segmenten op te halen. */
async function riderInResults(zwiftEventId: string, zwiftId: number): Promise<boolean> {
  const subgroups = parseSubgroups(await fetchZwiftEvent(zwiftEventId));
  for (const subgroup of subgroups) {
    if ((await fetchSubgroupResults(subgroup.id)).some((r) => r.profileId === zwiftId)) return true;
  }
  return false;
}

export function hasResult(data: RaceData, zwiftId: number): boolean {
  return data.subgroups.some((s) => s.results.some((r) => r.profileId === zwiftId));
}

export type RaceDataOptions = {
  /**
   * Een race buiten de ZRL: bewaar details alleen van deze renners (de
   * ZWB'ers), zie minimizeRaceData. Zonder deze optie bewaren we alles.
   */
  keepDetailsOf?: Set<number>;
  /**
   * Haal een race die nog niet bewaard is alleen op als deze renner in de
   * uitslag staat. Zo kan een lid met een geplakte link het serviceaccount geen
   * willekeurige races laten ophalen: eerst het event en de uitslag (een paar
   * verzoeken), de segmenten pas als hij meereed.
   */
  requireRider?: number;
};

/**
 * Ruwe Zwift-data van een race voor de analyse achteraf (ZWBeter racen). Uit
 * de database als de race bewaard is, anders vers bij Zwift; een gereden race
 * wordt daarna bewaard. Bewaarde data zonder vermogen of zonder de ZRS van vóór
 * de race wordt één keer aangevuld; `frozen_at` blijft dan staan, want
 * `fetchedAt` verandert niet.
 */
export async function loadZwiftRaceData(zwiftEventId: string, options: RaceDataOptions = {}): Promise<RaceData | null> {
  const store = (data: RaceData) =>
    saveFrozenRaceData(zwiftEventId, options.keepDetailsOf ? minimizeRaceData(data, options.keepDetailsOf) : data);
  const frozen = await loadFrozenRaceData(zwiftEventId);
  if (frozen) {
    if (options.requireRider !== undefined && !hasResult(frozen, options.requireRider)) return null;
    if (frozen.withPower && frozen.withScores) return frozen;
    const enriched = frozen.withPower ? await addScores(frozen) : await addPower(frozen);
    // Bewaar wat erbij kwam; wat mislukte, probeert een volgende bezoeker opnieuw.
    const gained = (key: "withPower" | "withScores") => Boolean(enriched[key]) && !frozen[key];
    if (gained("withPower") || gained("withScores")) await store(enriched);
    return enriched;
  }
  try {
    if (options.requireRider !== undefined && !(await riderInResults(zwiftEventId, options.requireRider))) return null;
    const data = await fetchRaceData(zwiftEventId);
    if (raceSettled(data)) await store(data);
    return data;
  } catch {
    return null;
  }
}

// Versie in de sleutel: Netlify bewaart deze cache over deploys heen.
const fetchCachedRaceData = unstable_cache(fetchRaceData, ["zrl-live-race", "v4"], { revalidate: 15 });

/**
 * Verversen op de achtergrond kan stil mislukken; Next blijft dan oude data geven
 * (gezien 2026-09-22: na een deploy bleef "bijgewerkt" op één tijd staan). Is de
 * cache ouder dan dit, dan halen we direct op, en een fout wordt zichtbaar.
 */
const MAX_CACHE_AGE_MS = 60 * 1000;

/**
 * Dezelfde Zwift-data als de live ZRL-stand, met dezelfde cache van 15 s per
 * Zwift-event, maar zonder te bevriezen of iets te bewaren. Voor de live
 * ladderstand (club-ladder/live-load.ts); daar geldt na de race de uitslag van
 * de ladder.
 */
export async function loadLiveRaceData(zwiftEventId: string): Promise<RaceData> {
  const data = await fetchCachedRaceData(zwiftEventId);
  return Date.now() - data.fetchedAt > MAX_CACHE_AGE_MS ? fetchRaceData(zwiftEventId) : data;
}

export type ZrlLiveView = {
  event: { id: string; title: string; teamName: string | null; zwiftEventId: string };
  subgroupLabel: string;
  /** Zwift-eventnaam met league en divisie; de racebriefing leest er de divisie uit. */
  eventName: string;
  routeId: string | null;
  laps: number;
  startAt: number;
  fetchedAt: number;
  /** Onze team-sleutel in `score.teams`. */
  ownTeam: string | null;
  ownRiders: number[];
  /** Waaronder een teambijstelling bewaard wordt. */
  leagueKey: string;
  /** Alle inschrijvers van onze subgroep, ook zonder punten. */
  entrants: Rider[];
  /** Teamsleutel → weergavenaam (eigen teamnaam, anders de eerste tag zoals getypt). */
  teamLabels: Record<string, string>;
  score: ScoreResult;
  /** Uitslag en alle segmenten kwamen zonder fout van Zwift; voorwaarde om te bevriezen. */
  complete: boolean;
  /** Wat er ontbrak als `complete` onwaar is. */
  missing?: "uitslag" | "segmenten";
};

export type ZrlLiveOutcome =
  | { status: "ok"; view: ZrlLiveView; /** Wat het bevriezen deed, of waarom niet. */ freeze?: string }
  | { status: "not-found" | "no-zwift-event" | "no-route" | "error"; message?: string };

function addZwiftIds(ids: Set<number>, rows: unknown) {
  // Supabase typeert een to-one-join soms als lijst.
  for (const row of [rows].flat() as Array<{ zwift_id?: string | null } | null>) {
    const id = Number(row?.zwift_id);
    if (id) ids.add(id);
  }
}

/**
 * Renners van een team: WTRL-renners en leden, plus de opstelling van dit event
 * of van het hoofdevent van de raceweek (daar staat die sinds migr. 0178). De
 * opstelling ook apart: die zegt voor wie iemand deze week rijdt.
 */
async function teamZwiftIds(teamId: string | null, eventIds: string[]): Promise<{ all: Set<number>; lineup: Set<number> }> {
  if (!teamId) return { all: new Set(), lineup: new Set() };
  const admin = createAdminClient();
  const lineupIds = new Set<number>();
  const { data: lineup } = await admin
    .from("team_event_lineups")
    .select("profiles!team_event_lineups_profile_id_fkey(zwift_id), roster_entries(zwift_id)")
    .in("event_id", eventIds)
    .eq("team_id", teamId);
  for (const row of (lineup ?? []) as unknown as Array<{ profiles: unknown; roster_entries: unknown }>) {
    addZwiftIds(lineupIds, row.profiles);
    addZwiftIds(lineupIds, row.roster_entries);
  }
  const ids = new Set(lineupIds);
  const { data: wtrl } = await admin.from("wtrl_teams").select("trc_ref").eq("team_id", teamId);
  const refs = (wtrl ?? []).map((row) => row.trc_ref as string);
  if (refs.length) {
    const { data } = await admin.from("wtrl_team_riders").select("zwift_id").in("trc_ref", refs);
    for (const row of data ?? []) ids.add(Number(row.zwift_id));
  }
  const { data: members } = await admin
    .from("team_members")
    .select("profiles(zwift_id)")
    .eq("team_id", teamId);
  for (const row of (members ?? []) as unknown as Array<{ profiles: unknown }>) {
    addZwiftIds(ids, row.profiles);
  }
  return { all: ids, lineup: lineupIds };
}

/**
 * Onze renners en die van andere ZWB-ploegen in hetzelfde Zwift-event. A en B1
 * rijden vaak in één Zwift-event, in groep A en groep B. Wie deze week bij de
 * andere ploeg in de opstelling staat, rijdt daar, ook als hij in onze
 * WTRL-selectie of ledenlijst staat (W6, 2026-10-27: zo telde groep B voor A).
 */
export function splitTeamRiders(
  ours: { all: Set<number>; lineup: Set<number> },
  siblings: Array<{ all: Set<number>; lineup: Set<number> }>,
): { own: Set<number>; others: Set<number> } {
  const elsewhere = (id: number) => siblings.some((s) => s.lineup.has(id));
  const own = new Set([...ours.all].filter((id) => ours.lineup.has(id) || !elsewhere(id)));
  const others = new Set(siblings.flatMap((s) => [...s.all]).filter((id) => !own.has(id)));
  return { own, others };
}

async function ownAndOtherZwiftIds(
  event: { id: string; team_id: string | null; parent_event_id: string | null; zwift_event_id: number | string },
): Promise<{ own: Set<number>; others: Set<number> }> {
  const eventIds = (row: { id: string; parent_event_id: string | null }) => [row.id, row.parent_event_id].filter((id): id is string => Boolean(id));
  const { data: siblingRows } = await createAdminClient()
    .from("events")
    .select("id, team_id, parent_event_id")
    .eq("type", "zrl")
    .eq("zwift_event_id", event.zwift_event_id)
    .neq("id", event.id)
    .not("team_id", "is", null);
  const siblings = ((siblingRows ?? []) as Array<{ id: string; team_id: string; parent_event_id: string | null }>).filter(
    (row) => row.team_id !== event.team_id,
  );
  const [ours, ...others] = await Promise.all([
    teamZwiftIds(event.team_id, eventIds(event)),
    ...siblings.map((row) => teamZwiftIds(row.team_id, eventIds(row))),
  ]);
  return splitTeamRiders(ours, others);
}

/** "Linda Kuiper [ZWB]", "Femke Vaessen [ZWB-Synergy]", met de teamtag van de club. */
export function hasClubTag(name: string, teamTag: string): boolean {
  const tag = teamKey(teamTag);
  if (!tag) return false;
  return teamKey(extractTeamTag(name) ?? "").split(" ").includes(tag);
}

/**
 * Onze subgroep: waar de meeste renners staan die we als eigen kennen óf die
 * de teamtag van de club hebben; zonder zulke renners de eerste met inschrijvers.
 */
export function pickSubgroup<T extends { entrants: Array<{ zwiftId: string; name: string }> }>(
  subgroups: T[],
  own: Set<number>,
  /** Renners van een andere ZWB-ploeg in hetzelfde Zwift-event: hun ZWB-tag telt niet voor ons. */
  others: Set<number> = new Set(),
  /** De teamtag van de club (getClub().recognition.teamTag); leeg telt geen tags. */
  teamTag = "",
): T | undefined {
  const occupied = subgroups.filter((s) => s.entrants.length > 0);
  // Eigen renner of ZWB-tag, elk één keer: één verkeerd gekoppelde "Femke" in A
  // mag niet winnen van vier ZWB'ers in B (Zwiftladies B, 2026-09-22).
  const score = (s: T) =>
    s.entrants.filter((e) => own.has(Number(e.zwiftId)) || (hasClubTag(e.name, teamTag) && !others.has(Number(e.zwiftId)))).length;
  // Bij gelijkspel de groep met onze eigen renners. Twee ZWB-ploegen kunnen in
  // hetzelfde Zwift-event zitten: A in groep A en B1 in groep B (Open Aqua
  // Division 1, 2026-09-22), allebei vijf ZWB-tags. Zonder deze regel won de
  // eerste groep en kreeg B1 de stand van A te zien.
  const ourRiders = (s: T) => s.entrants.filter((e) => own.has(Number(e.zwiftId))).length;
  return [...occupied].sort((a, b) => score(b) - score(a) || ourRiders(b) - ourRiders(a))[0];
}

export async function loadZrlLive(
  eventId: string,
  options: {
    /** Vaste Zwift-subgroep (de Sauce-overlay volgt de renner in beeld). */
    subgroupId?: string;
    /**
     * Een ploegleider zegt dat de race voorbij is ("Uitslag vastzetten"): verse
     * Zwift-data, de Zwift-uitslag geldt direct als definitief en er wordt
     * bevroren zonder de 90 minuten af te wachten. De controle of alle data
     * binnen is, blijft staan.
     */
    raceOver?: boolean;
  } = {},
): Promise<ZrlLiveOutcome> {
  const admin = createAdminClient();
  const { data: event } = await admin
    .from("events")
    .select("id, title, type, team_id, parent_event_id, zwift_event_id, teams(name)")
    .eq("id", eventId)
    .maybeSingle();
  if (!event || event.type !== "zrl") return { status: "not-found" };
  if (!event.zwift_event_id) return { status: "no-zwift-event" };
  const teamName = (event.teams as { name?: string } | null)?.name ?? null;

  const zwiftEventId = String(event.zwift_event_id);
  // Bevroren: geen Zwift meer. De knop haalt wel vers op, voor wie meent dat er
  // nog iets veranderd is.
  let data = options.raceOver ? null : await loadFrozenRaceData(zwiftEventId);
  const frozen = data !== null;
  if (!data) {
    try {
      data = options.raceOver ? await fetchRaceData(zwiftEventId) : await fetchCachedRaceData(zwiftEventId);
      if (Date.now() - data.fetchedAt > MAX_CACHE_AGE_MS) {
        data = await fetchRaceData(zwiftEventId);
      }
    } catch (error) {
      return { status: "error", message: error instanceof Error ? error.message : undefined };
    }
    if (raceSettled(data)) await saveFrozenRaceData(zwiftEventId, data);
  }

  const teamTag = (await getClub()).recognition.teamTag;
  const { own, others } = await ownAndOtherZwiftIds({
    id: event.id as string,
    team_id: event.team_id as string | null,
    parent_event_id: event.parent_event_id as string | null,
    zwift_event_id: event.zwift_event_id as number | string,
  });
  const subgroup = options.subgroupId
    ? data.subgroups.find((s) => s.id === options.subgroupId && s.entrants.length > 0)
    : pickSubgroup(data.subgroups, own, others, teamTag);
  if (!subgroup) return { status: options.subgroupId ? "not-found" : "no-route" };
  // Kent het platform niemand in deze groep, dan gelden de ZWB-tags als ons team,
  // behalve die van een andere ZWB-ploeg in dit Zwift-event.
  if (!subgroup.entrants.some((e) => own.has(Number(e.zwiftId)))) {
    for (const e of subgroup.entrants) if (hasClubTag(e.name, teamTag) && !others.has(Number(e.zwiftId))) own.add(Number(e.zwiftId));
  }
  const route = subgroup.routeId ? routeSegments(subgroup.routeId, subgroup.laps) : null;
  if (!route) return { status: "no-route" };

  const leagueKey = zrlLeagueKey(data.eventName, subgroup.label, String(event.zwift_event_id));
  const { data: assignmentRows } = await admin
    .from("zrl_team_assignments")
    .select("zwift_id, team_label")
    .eq("league_key", leagueKey);
  const assignments = new Map(
    (assignmentRows ?? []).map((row) => [Number(row.zwift_id), String(row.team_label)]),
  );
  // Nog niet ingedeeld in deze ronde: het WTRL-team uit een andere divisie van
  // dit seizoen (team-resolve.ts), zodat een nieuwe ronde niet leeg begint.
  const division = parseDivisionKey(leagueKey);
  const unassigned = subgroup.entrants.map((e) => Number(e.zwiftId)).filter((id) => !own.has(id) && !assignments.has(id));
  const { data: carriedRows } =
    division && unassigned.length > 0
      ? await admin
          .from("zrl_team_assignments")
          .select("zwift_id, team_label, league_key, updated_at")
          .eq("source", "wtrl")
          .like("league_key", `${division.season}|r%`)
          .in("zwift_id", unassigned)
      : { data: [] };
  const labels = resolveTeamLabels({
    entrants: subgroup.entrants.map((e) => ({ id: Number(e.zwiftId), name: e.name })),
    assignments,
    carried: carriedTeams((carriedRows ?? []) as CarriedRow[], leagueKey),
    own,
  });

  const ownTeam = teamName ? teamKey(teamName) : null;
  const spellings = new Map<string, string[]>();
  const riders: Rider[] = subgroup.entrants.map((entrant) => {
    const id = Number(entrant.zwiftId);
    // Eigen renners kennen we; daarna de indeling, het vorige WTRL-team en de tag.
    const label = labels.get(id) ?? null;
    const team = own.has(id) && ownTeam ? ownTeam : label ? teamKey(label) || null : null;
    if (team && label) spellings.set(team, [...(spellings.get(team) ?? []), label]);
    return { athleteId: id, name: entrant.name, team };
  });
  const teamLabels: Record<string, string> = Object.fromEntries(
    [...spellings].map(([team, list]) => [team, pickTeamLabel(list)]),
  );
  if (ownTeam && teamName) teamLabels[ownTeam] = teamName;

  const finishedAt = finishMoments(subgroup);
  const final = options.raceOver
    ? subgroup.resultsOk && subgroup.results.length > 0
    : subgroupSettled(subgroup, data.passages, data.fetchedAt);

  const score = scoreRace({
    format: data.format,
    route: route.map(({ segmentId, name }) => ({ segmentId, name })),
    riders,
    passages: data.passages,
    startAt: subgroup.startAt,
    finishedAt,
    rowGapMs: subgroup.rowGapMs,
    finish: {
      finishers: subgroup.results.map((r) => r.profileId),
      final,
      times: new Map(
        subgroup.results.flatMap((r) => (r.durationMs == null ? [] : [[r.profileId, r.durationMs] as const])),
      ),
    },
  });

  const view: ZrlLiveView = {
    event: { id: event.id as string, title: event.title as string, teamName, zwiftEventId: String(event.zwift_event_id) },
    subgroupLabel: subgroup.label,
    eventName: data.eventName,
    routeId: subgroup.routeId,
    laps: subgroup.laps,
    startAt: subgroup.startAt,
    fetchedAt: data.fetchedAt,
    ownTeam,
    ownRiders: riders.filter((r) => own.has(r.athleteId)).map((r) => r.athleteId),
    leagueKey,
    entrants: riders,
    teamLabels,
    score,
    complete: subgroup.resultsOk && data.segmentsOk,
    missing: !subgroup.resultsOk ? "uitslag" : !data.segmentsOk ? "segmenten" : undefined,
  };

  // Race gereden en alle Zwift-data binnen: wegschrijven, zodat de raceweekpagina
  // de plaats kan tonen zonder Zwift opnieuw te bevragen. Uit bevroren data mag
  // dat direct; anders pas na 90 minuten. Opnieuw schrijven neemt alleen een
  // latere teambijstelling mee.
  const freeze = await freezeZrlTeamResult(
    view.event.id,
    (event.team_id as string | null) ?? null,
    subgroup.startAt,
    view,
    { raceOver: options.raceOver || frozen || raceSettled(data) },
  );

  return { status: "ok", view, freeze };
}

/**
 * Het ZWB-teamevent bij een Zwift-event en -subgroep, voor de Sauce-overlay.
 * Alleen Zwift-events die aan een ZWB-ZRL-event hangen: anders zou iedereen het
 * serviceaccount willekeurige events laten ophalen. Hangen er meerdere teams aan
 * hetzelfde Zwift-event, dan wint het team met de meeste eigen renners in die groep.
 */
export async function loadZrlLiveForZwift(
  zwiftEventId: string,
  subgroupId: string,
): Promise<ZrlLiveOutcome> {
  if (!/^\d+$/.test(zwiftEventId) || !/^\d+$/.test(subgroupId)) return { status: "not-found" };
  const admin = createAdminClient();
  const { data: events } = await admin
    .from("events")
    .select("id")
    .eq("type", "zrl")
    .eq("zwift_event_id", zwiftEventId)
    .not("team_id", "is", null)
    .limit(10);
  let best: ZrlLiveOutcome = { status: "not-found" };
  for (const row of events ?? []) {
    const outcome = await loadZrlLive(row.id as string, { subgroupId });
    if (outcome.status !== "ok") {
      if (best.status === "not-found") best = outcome;
      continue;
    }
    if (best.status !== "ok" || outcome.view.ownRiders.length > best.view.ownRiders.length) best = outcome;
  }
  return best;
}
