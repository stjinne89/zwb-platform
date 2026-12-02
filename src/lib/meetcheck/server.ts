import "server-only";

// Meetcheck (0381): de dagelijkse job en het ophalen voor de schermen. De regels
// zelf staan in rules.ts, de zinnen in text.ts.

import {
  KEEP_DAYS,
  matchStored,
  meetcheckFindings,
  MEETCHECK_KINDS,
  RULES,
  type FtpPoint,
  type MeetcheckKind,
  type MeetcheckRace,
  type MeetcheckRide,
  type StoredSignal,
} from "@/lib/meetcheck/rules";
import { meetcheckNoticeBody } from "@/lib/meetcheck/text";
import { MEETCHECK_NOTICE } from "@/lib/integrations/notices";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = any;

const PAGE = 1000;
const RIDE_MONTHS = 6;
const DAY_MS = 86_400_000;

const amsterdamDay = (iso: string | Date) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/Amsterdam" });

const num = (value: unknown): number | null => {
  const n = Number(value);
  return value != null && value !== "" && Number.isFinite(n) ? n : null;
};

type Member = { id: string; zwiftId: string | null; weightKg: number | null };

async function loadMembers(admin: Client): Promise<Member[]> {
  const { data, error } = await admin
    .from("profiles")
    .select("id, zwift_id, weight_kg")
    .eq("is_approved", true)
    .eq("is_test", false)
    .eq("is_demo", false);
  if (error) throw new Error(`leden: ${error.message}`);
  return ((data ?? []) as Array<{ id: string; zwift_id: string | null; weight_kg: unknown }>).map((row) => ({
    id: row.id,
    zwiftId: row.zwift_id ? String(row.zwift_id).trim() || null : null,
    weightKg: num(row.weight_kg),
  }));
}

/** Ritten met vermogensmeter van de laatste zes maanden, per lid. */
async function loadRides(admin: Client, profileIds: string[], now: Date): Promise<Map<string, MeetcheckRide[]>> {
  const since = new Date(now);
  since.setMonth(since.getMonth() - RIDE_MONTHS);
  const out = new Map<string, MeetcheckRide[]>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("strava_activities")
      .select(
        "id, profile_id, start_date, moving_time_seconds, sport_type, trainer, average_watts:raw->average_watts, weighted_average_watts:raw->weighted_average_watts, average_heartrate:raw->average_heartrate, device_name:raw->>device_name",
      )
      .in("profile_id", profileIds)
      .gte("start_date", since.toISOString())
      .gte("moving_time_seconds", RULES.minSeconds)
      .in("sport_type", ["Ride", "VirtualRide"])
      .eq("raw->>device_watts", "true")
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`ritten: ${error.message}`);
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    for (const row of rows) {
      const watts = num(row.average_watts);
      if (!watts || watts <= 0) continue;
      const ride: MeetcheckRide = {
        id: String(row.id),
        start: String(row.start_date),
        day: amsterdamDay(String(row.start_date)),
        seconds: num(row.moving_time_seconds) ?? 0,
        indoor: row.sport_type === "VirtualRide" || row.trainer === true,
        watts,
        np: num(row.weighted_average_watts),
        heartRate: num(row.average_heartrate),
        device: typeof row.device_name === "string" && row.device_name.trim() ? row.device_name.trim() : "?",
      };
      const list = out.get(String(row.profile_id)) ?? [];
      list.push(ride);
      out.set(String(row.profile_id), list);
    }
    if (rows.length < PAGE) break;
  }
  return out;
}

async function loadFtp(admin: Client, profileIds: string[]): Promise<Map<string, FtpPoint[]>> {
  const { data, error } = await admin
    .from("profile_ftp_history")
    .select("profile_id, effective_from, ftp_watts")
    .in("profile_id", profileIds);
  if (error) throw new Error(`FTP: ${error.message}`);
  const out = new Map<string, FtpPoint[]>();
  for (const row of (data ?? []) as Array<{ profile_id: string; effective_from: string; ftp_watts: unknown }>) {
    const watts = num(row.ftp_watts);
    if (!watts) continue;
    out.set(row.profile_id, [...(out.get(row.profile_id) ?? []), { from: row.effective_from, watts }]);
  }
  return out;
}

async function loadRaces(admin: Client, zwiftIds: string[]): Promise<Map<string, MeetcheckRace[]>> {
  const out = new Map<string, MeetcheckRace[]>();
  if (zwiftIds.length === 0) return out;
  const { data, error } = await admin.rpc("meetcheck_race_rows", { zwift_ids: zwiftIds });
  if (error) throw new Error(`races: ${error.message}`);
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const at = String(row.raced_at);
    const race: MeetcheckRace = {
      eventType: String(row.event_type ?? "?"),
      at: new Date(at).toISOString(),
      day: amsterdamDay(at),
      weightKg: num(row.weight_kg),
      cp20Watts: num(row.cp20_watts),
    };
    const id = String(row.zwift_id);
    out.set(id, [...(out.get(id) ?? []), race]);
  }
  return out;
}

export type MeetcheckRunResult = {
  members: number;
  found: number;
  inserted: number;
  updated: number;
  notices: number;
  removed: number;
  byKind: Record<MeetcheckKind, number>;
};

/**
 * Rekent voor elk lid de signalen uit, werkt bestaande rijen bij, maakt nieuwe
 * met een pop-up, en ruimt rijen op die de job 60 dagen niet meer zag. Geeft
 * alleen aantallen terug.
 */
export async function runMeetcheck(admin: Client, now = new Date()): Promise<MeetcheckRunResult> {
  const today = amsterdamDay(now);
  const members = await loadMembers(admin);
  const ids = members.map((member) => member.id);
  const result: MeetcheckRunResult = {
    members: members.length,
    found: 0,
    inserted: 0,
    updated: 0,
    notices: 0,
    removed: 0,
    byKind: Object.fromEntries(MEETCHECK_KINDS.map((kind) => [kind, 0])) as Record<MeetcheckKind, number>,
  };
  if (ids.length === 0) return result;

  const [rides, ftp, races, storedRows] = await Promise.all([
    loadRides(admin, ids, now),
    loadFtp(admin, ids),
    loadRaces(admin, members.flatMap((member) => (member.zwiftId ? [member.zwiftId] : []))),
    admin
      .from("meetcheck_signals")
      .select("id, profile_id, kind, since, last_found_at, closed_at")
      .then(({ data, error }: { data: unknown; error: { message: string } | null }) => {
        if (error) throw new Error(`signalen: ${error.message}`);
        return (data ?? []) as Array<{
          id: string;
          profile_id: string;
          kind: MeetcheckKind;
          since: string;
          last_found_at: string;
          closed_at: string | null;
        }>;
      }),
  ]);

  const stored = new Map<string, StoredSignal[]>();
  for (const row of storedRows) {
    stored.set(row.profile_id, [
      ...(stored.get(row.profile_id) ?? []),
      { id: row.id, kind: row.kind, since: row.since, lastFoundAt: row.last_found_at, closedAt: row.closed_at },
    ]);
  }

  const nowIso = now.toISOString();
  const newSignals: Array<{ profileId: string; body: string }> = [];
  for (const member of members) {
    const findings = meetcheckFindings({
      rides: rides.get(member.id) ?? [],
      ftp: ftp.get(member.id) ?? [],
      races: member.zwiftId ? (races.get(member.zwiftId) ?? []) : [],
      profileKg: member.weightKg,
      today,
    });
    for (const finding of findings) {
      result.found += 1;
      result.byKind[finding.kind] += 1;
      const match = matchStored(finding, stored.get(member.id) ?? [], now);
      if (match.action === "update") {
        const { error } = await admin
          .from("meetcheck_signals")
          .update({ last_found_at: nowIso, value: finding.value, detail: finding.detail })
          .eq("id", match.id);
        if (error) throw new Error(`bijwerken: ${error.message}`);
        result.updated += 1;
        continue;
      }
      const { error } = await admin.from("meetcheck_signals").upsert(
        {
          profile_id: member.id,
          kind: finding.kind,
          since: finding.since,
          value: finding.value,
          detail: finding.detail,
          first_found_at: nowIso,
          last_found_at: nowIso,
          closed_at: null,
          close_reason: null,
          note: null,
        },
        { onConflict: "profile_id,kind,since" },
      );
      if (error) throw new Error(`opslaan: ${error.message}`);
      result.inserted += 1;
      newSignals.push({ profileId: member.id, body: meetcheckNoticeBody(finding) });
    }
  }

  // Eén pop-up per lid tegelijk: staat er nog een open, dan geen tweede.
  if (newSignals.length > 0) {
    const { data: open } = await admin
      .from("integration_notices")
      .select("profile_id")
      .eq("integration", MEETCHECK_NOTICE)
      .in("profile_id", [...new Set(newSignals.map((signal) => signal.profileId))])
      .is("seen_at", null)
      .is("resolved_at", null);
    const hasOpen = new Set(((open ?? []) as Array<{ profile_id: string }>).map((row) => row.profile_id));
    const rows = newSignals
      .filter((signal) => !hasOpen.has(signal.profileId))
      .filter((signal, index, all) => all.findIndex((other) => other.profileId === signal.profileId) === index)
      .map((signal) => ({ profile_id: signal.profileId, integration: MEETCHECK_NOTICE, body: signal.body }));
    if (rows.length > 0) {
      const { error } = await admin.from("integration_notices").insert(rows);
      if (error) throw new Error(`pop-up: ${error.message}`);
      result.notices = rows.length;
    }
  }

  const keepFrom = new Date(now.getTime() - KEEP_DAYS * DAY_MS).toISOString();
  const { data: removed, error: removeError } = await admin
    .from("meetcheck_signals")
    .delete()
    .lt("last_found_at", keepFrom)
    .select("id");
  if (removeError) throw new Error(`opruimen: ${removeError.message}`);
  result.removed = (removed ?? []).length;
  return result;
}

export type MeetcheckSignalRow = {
  id: string;
  kind: MeetcheckKind;
  since: string;
  value: number;
  detail: Record<string, unknown>;
  closedAt: string | null;
  closeReason: "opgelost" | "toelichting" | null;
  note: string | null;
};

/**
 * De signalen van één lid, onder de RLS van wie kijkt: het lid ziet alles van
 * zichzelf, een trainer alleen de soorten uit trainingsdata. `openOnly` voor het
 * eigen scherm; de trainer ziet ook afgesloten signalen met de toelichting.
 */
export async function loadMeetcheckSignals(
  supabase: Client,
  profileId: string,
  options: { openOnly: boolean },
): Promise<MeetcheckSignalRow[]> {
  let query = supabase
    .from("meetcheck_signals")
    .select("id, kind, since, value, detail, closed_at, close_reason, note")
    .eq("profile_id", profileId)
    .order("since", { ascending: false });
  if (options.openOnly) query = query.is("closed_at", null);
  const { data, error } = await query;
  // Zonder 0381 bestaat de tabel niet: dan gewoon geen signalen.
  if (error || !data) return [];
  return (data as Array<Record<string, unknown>>).flatMap((row) => {
    const kind = String(row.kind) as MeetcheckKind;
    if (!MEETCHECK_KINDS.includes(kind)) return [];
    return [
      {
        id: String(row.id),
        kind,
        since: String(row.since),
        value: Number(row.value),
        detail: (row.detail ?? {}) as Record<string, unknown>,
        closedAt: (row.closed_at as string | null) ?? null,
        closeReason: (row.close_reason as MeetcheckSignalRow["closeReason"]) ?? null,
        note: (row.note as string | null) ?? null,
      },
    ];
  });
}

/** Heeft dit lid nog een open signaal? Voor de pop-up (member-notices.ts). */
export async function hasOpenMeetcheckSignal(admin: Client, profileId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("meetcheck_signals")
    .select("id")
    .eq("profile_id", profileId)
    .is("closed_at", null)
    .limit(1);
  if (error) return true;
  return (data ?? []).length > 0;
}

export type MeetcheckTeamSignal = MeetcheckSignalRow & { profileId: string };

/**
 * Fase 2 (0382): de signalen racevermogen van leden van een team, voor de
 * captain. Met de client van de kijker, zodat de RLS beslist: alleen een
 * captain van dat ZRL-team, en pas 7 dagen nadat het lid het signaal kreeg.
 * Voor ieder ander leeg, ook zonder 0382.
 */
export async function loadTeamMeetcheckSignals(supabase: Client, profileIds: string[]): Promise<MeetcheckTeamSignal[]> {
  if (profileIds.length === 0) return [];
  const { data, error } = await supabase
    .from("meetcheck_signals")
    .select("id, profile_id, kind, since, value, detail, closed_at, close_reason, note")
    .in("profile_id", profileIds)
    .eq("kind", "racevermogen")
    .order("since", { ascending: false });
  if (error || !data) return [];
  return (data as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    profileId: String(row.profile_id),
    kind: "racevermogen" as const,
    since: String(row.since),
    value: Number(row.value),
    detail: (row.detail ?? {}) as Record<string, unknown>,
    closedAt: (row.closed_at as string | null) ?? null,
    closeReason: (row.close_reason as MeetcheckSignalRow["closeReason"]) ?? null,
    note: (row.note as string | null) ?? null,
  }));
}
