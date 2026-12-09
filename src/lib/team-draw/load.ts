import "server-only";

// Teamloting laden en bewaren (0387). Zonder 0387 is er geen loting en werkt
// de rest van de racepagina gewoon.

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserAccess } from "@/lib/auth/permissions";
import { memberAvatar } from "@/lib/avatar";
import { withPuzzleZmap } from "@/app/(app)/teams/club-ladder/_lib/load";
import { bestPower } from "@/lib/teams/zrl-ranking";
import type { LadderPuzzleRider } from "@/lib/club-ladder/puzzle";
import { fetchEntrants, fetchZwiftEvent } from "@/lib/events/zwift-club";
import { cleanRiderName } from "@/lib/race-briefing/field";
import { parseDrawRiders, type DrawCandidate, type DrawPower, type DrawRider, type TeamDraw } from "./draw";

type Admin = ReturnType<typeof createAdminClient>;

export async function loadTeamDraw(admin: Admin, eventId: string): Promise<TeamDraw | null> {
  const { data, error } = await admin
    .from("event_team_draws")
    .select("event_id, team_a, team_b, riders, drawn_at")
    .eq("event_id", eventId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    eventId: data.event_id as string,
    teamA: data.team_a as string,
    teamB: data.team_b as string,
    riders: parseDrawRiders(data.riders),
    drawnAt: (data.drawn_at as string | null) ?? null,
  };
}

/**
 * Leden met een Zwift-ID, met zMAP: de Spread Value van de ladder (daar rekent
 * de ladder nu mee), anders de live-waarde, anders onze schatting zoals in de
 * Ladderpuzzel. Ook rosterregels die nog niemand claimde (lid zonder account,
 * eigenaar 2026-12-09), zoals in de Ladderpuzzel; hun sleutel is het id van de
 * rosterregel. `ids` mag beide soorten bevatten.
 */
export async function loadDrawCandidates(admin: Admin, ids?: string[]): Promise<DrawCandidate[]> {
  const filter = ids ? (ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]) : null;
  let profileQuery = admin
    .from("profiles")
    .select("id, display_name, zwift_id")
    .eq("is_approved", true)
    .eq("is_test", false)
    .not("zwift_id", "is", null);
  let rosterQuery = admin.from("roster_entries").select("id, name, zwift_id").is("claimed_by", null).not("zwift_id", "is", null);
  if (filter) {
    profileQuery = profileQuery.in("id", filter);
    rosterQuery = rosterQuery.in("id", filter);
  }
  const [{ data }, { data: rosterData }] = await Promise.all([profileQuery.order("display_name"), rosterQuery]);
  const validZwiftId = (id: string | null) => Boolean(id && /^\d+$/.test(id.trim()));
  const rows = ((data ?? []) as Array<{ id: string; display_name: string | null; zwift_id: string | null }>).filter((row) =>
    validZwiftId(row.zwift_id),
  );
  // Een rosterregel met het Zwift-ID van een lid is dat lid: het profiel gaat voor.
  const memberZwiftIds = new Set(rows.map((row) => row.zwift_id!.trim()));
  const rosterRows = ((rosterData ?? []) as Array<{ id: string; name: string | null; zwift_id: string | null }>).filter(
    (row) => validZwiftId(row.zwift_id) && !memberZwiftIds.has(row.zwift_id!.trim()),
  );
  const puzzle: LadderPuzzleRider[] = [
    ...rows.map((row) => ({ kind: "profile" as const, id: row.id, name: row.display_name, zwiftId: row.zwift_id! })),
    ...rosterRows.map((row) => ({ kind: "roster" as const, id: row.id, name: row.name, zwiftId: row.zwift_id! })),
  ].map((row) => ({
    key: `${row.kind === "roster" ? "r" : "p"}:${row.id}`,
    kind: row.kind,
    id: row.id,
    name: row.name?.trim() || "Onbekend",
    sex: null,
    zwiftId: row.zwiftId.trim(),
    rank: null,
    velo: null,
    teamId: null,
  }));
  const withZmap = await withPuzzleZmap(puzzle, admin);
  return withZmap
    .map((rider): DrawCandidate => {
      const value = rider.zmap ? (rider.zmap.spread ?? rider.zmap.value) : null;
      const candidate: DrawCandidate = {
        profileId: rider.id,
        zwiftId: rider.zwiftId!,
        name: rider.name,
        zmap: value == null ? null : Math.round(value * 100) / 100,
      };
      if (rider.kind === "roster") candidate.roster = true;
      return candidate;
    })
    .sort((a, b) => a.name.localeCompare(b.name, "nl"));
}

/**
 * De avatar per renner voor de show: foto of kopman, zoals overal. Wie zijn
 * avatar op het profiel verbergt, krijgt null (initialen), zoals op /leden/[id].
 * Niet in de loting bewaard: een nieuwe foto staat zo meteen in de show.
 */
export async function loadDrawAvatars(admin: Admin, profileIds: string[]): Promise<Record<string, string | null>> {
  if (profileIds.length === 0) return {};
  const { data } = await admin.from("profiles").select("id, avatar_url, profile_visibility").in("id", profileIds);
  const out: Record<string, string | null> = {};
  for (const row of (data ?? []) as Array<{ id: string; avatar_url: string | null; profile_visibility: Record<string, boolean> | null }>) {
    out[row.id] = row.profile_visibility?.avatar === false ? null : memberAvatar(row.id, row.avatar_url);
  }
  return out;
}

const positive = (value: unknown) => {
  const n = Number(value ?? NaN);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
};

/**
 * W/kg over 15 s, 1, 2, 5 en 20 minuten per renner voor de show: per duur de
 * hoogste van ZwiftRacing en intervals.icu (`bestPower`, zoals de
 * ZRL-ranking; 2 minuten met dezelfde regel). Niet in de loting bewaard; null
 * zonder enige waarde. Een renner zonder profiel (een tegenstander bij de
 * ladder) heeft alleen ZwiftRacing.
 */
export async function loadRiderPower(
  admin: Admin,
  riders: Array<{ key: string; zwiftId: string; profileId: string | null }>,
): Promise<Record<string, DrawPower | null>> {
  if (riders.length === 0) return {};
  const zwiftIds = riders.map((rider) => Number(rider.zwiftId)).filter((id) => Number.isSafeInteger(id) && id > 0);
  const profileIds = riders.map((rider) => rider.profileId).filter((id): id is string => Boolean(id));
  const [{ data: metricRows }, { data: intervalsRows }] = await Promise.all([
    zwiftIds.length
      ? admin.from("zwift_rider_metrics").select("zwift_id, power_wkg").in("zwift_id", zwiftIds)
      : Promise.resolve({ data: [] }),
    profileIds.length
      ? admin
          .from("rider_power_profiles")
          .select("profile_id, wkg_15s, wkg_1m, wkg_2m, wkg_5m, wkg_20m")
          .in("profile_id", profileIds)
      : Promise.resolve({ data: [] }),
  ]);
  type Values = Record<"s15" | "m1" | "m2" | "m5" | "m20", number | null>;
  const zwiftracing = new Map(
    ((metricRows ?? []) as Array<{ zwift_id: number | string; power_wkg: Record<string, unknown> | null }>).map((row) => [
      String(row.zwift_id),
      row.power_wkg
        ? ({
            s15: positive(row.power_wkg.s15),
            m1: positive(row.power_wkg.m1),
            m2: positive(row.power_wkg.m2),
            m5: positive(row.power_wkg.m5),
            m20: positive(row.power_wkg.m20),
          } satisfies Values)
        : null,
    ]),
  );
  const intervals = new Map(
    ((intervalsRows ?? []) as Array<Record<string, unknown> & { profile_id: string }>).map((row) => [
      row.profile_id,
      {
        s15: positive(row.wkg_15s),
        m1: positive(row.wkg_1m),
        m2: positive(row.wkg_2m),
        m5: positive(row.wkg_5m),
        m20: positive(row.wkg_20m),
      } satisfies Values,
    ]),
  );
  const out: Record<string, DrawPower | null> = {};
  for (const rider of riders) {
    const zr = zwiftracing.get(rider.zwiftId);
    const iv = rider.profileId ? intervals.get(rider.profileId) : undefined;
    const best = bestPower(zr, iv);
    // 2 minuten zit niet in de ZRL-ranking: dezelfde regel, de hoogste van beide.
    const m2 = Math.max(zr?.m2 ?? 0, iv?.m2 ?? 0) || null;
    out[rider.key] =
      best || m2 ? { s15: best?.power.s15 ?? null, m1: best?.power.m1 ?? null, m2, m5: best?.power.m5 ?? null, m20: best?.power.m20 ?? null } : null;
  }
  return out;
}

/** De vermogens van de geloten renners, per sleutel (profiel of rosterregel). */
export async function loadDrawPower(admin: Admin, riders: DrawRider[]): Promise<Record<string, DrawPower | null>> {
  return loadRiderPower(
    admin,
    riders.map((rider) => ({ key: rider.profileId, zwiftId: rider.zwiftId, profileId: rider.roster ? null : rider.profileId })),
  );
}

/** Loten mag beheer van events, wie het event maakte, en een (co-)captain. */
export async function canRunDraw(supabase: SupabaseClient, eventCreatedBy: string | null): Promise<boolean> {
  const access = await getCurrentUserAccess(supabase);
  const user = access.user;
  if (!user) return false;
  if (access.has("events.manage_all") || user.id === eventCreatedBy) return true;
  const { data } = await supabase
    .from("team_members")
    .select("role")
    .eq("profile_id", user.id)
    .in("role", ["captain", "co-captain"])
    .limit(1);
  return (data ?? []).length > 0;
}

export type ZwiftSignups = {
  /** Leden die zich bij Zwift hebben aangemeld: profiel-id, of id van de rosterregel zonder account. */
  profileIds: string[];
  /** Aangemeld zonder ZWB-profiel met dat Zwift-ID. */
  unknown: string[];
};

/** Wie zich in het Zwift-event heeft aangemeld, over alle subgroepen. */
export async function loadZwiftSignups(admin: Admin, zwiftEventId: string): Promise<ZwiftSignups> {
  const event = (await fetchZwiftEvent(zwiftEventId)) as { eventSubgroups?: Array<{ id?: unknown }> } | null;
  const subgroupIds = (event?.eventSubgroups ?? [])
    .map((subgroup) => String(subgroup.id ?? ""))
    .filter((id) => /^\d+$/.test(id));
  const entrants = await fetchEntrants(subgroupIds, { strict: true });
  if (entrants.length === 0) return { profileIds: [], unknown: [] };
  const zwiftIds = entrants.map((entrant) => entrant.zwiftId);
  const [{ data }, { data: rosterData }] = await Promise.all([
    admin.from("profiles").select("id, zwift_id").eq("is_approved", true).eq("is_test", false).in("zwift_id", zwiftIds),
    admin.from("roster_entries").select("id, zwift_id").is("claimed_by", null).in("zwift_id", zwiftIds),
  ]);
  const byZwiftId = new Map<string, string>();
  // Eerst de rosterregels, dan de profielen: een profiel met hetzelfde Zwift-ID gaat voor.
  for (const row of [...((rosterData ?? []) as Array<{ id: string; zwift_id: string | null }>), ...((data ?? []) as Array<{ id: string; zwift_id: string | null }>)]) {
    if (row.zwift_id) byZwiftId.set(row.zwift_id.trim(), row.id);
  }
  const profileIds: string[] = [];
  const unknown: string[] = [];
  for (const entrant of entrants) {
    const profileId = byZwiftId.get(entrant.zwiftId);
    if (profileId) profileIds.push(profileId);
    else unknown.push(cleanRiderName(entrant.name));
  }
  return { profileIds, unknown };
}
