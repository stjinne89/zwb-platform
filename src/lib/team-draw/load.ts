import "server-only";

// Teamloting laden en bewaren (0387). Zonder 0387 is er geen loting en werkt
// de rest van de racepagina gewoon.

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUserAccess } from "@/lib/auth/permissions";
import { withPuzzleZmap } from "@/app/(app)/teams/club-ladder/_lib/load";
import type { LadderPuzzleRider } from "@/lib/club-ladder/puzzle";
import { parseDrawRiders, type DrawCandidate, type TeamDraw } from "./draw";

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
 * Ladderpuzzel.
 */
export async function loadDrawCandidates(admin: Admin, profileIds?: string[]): Promise<DrawCandidate[]> {
  let query = admin
    .from("profiles")
    .select("id, display_name, zwift_id")
    .eq("is_approved", true)
    .eq("is_test", false)
    .not("zwift_id", "is", null);
  if (profileIds) query = query.in("id", profileIds.length ? profileIds : ["00000000-0000-0000-0000-000000000000"]);
  const { data } = await query.order("display_name");
  const rows = ((data ?? []) as Array<{ id: string; display_name: string | null; zwift_id: string | null }>).filter(
    (row) => row.zwift_id && /^\d+$/.test(row.zwift_id.trim()),
  );
  const puzzle: LadderPuzzleRider[] = rows.map((row) => ({
    key: `p:${row.id}`,
    kind: "profile",
    id: row.id,
    name: row.display_name?.trim() || "Onbekend",
    sex: null,
    zwiftId: row.zwift_id!.trim(),
    rank: null,
    velo: null,
    teamId: null,
  }));
  const withZmap = await withPuzzleZmap(puzzle, admin);
  return withZmap.map((rider) => {
    const value = rider.zmap ? (rider.zmap.spread ?? rider.zmap.value) : null;
    return {
      profileId: rider.id,
      zwiftId: rider.zwiftId!,
      name: rider.name,
      zmap: value == null ? null : Math.round(value * 100) / 100,
    };
  });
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
