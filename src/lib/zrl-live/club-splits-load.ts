// Laadt de onderlinge tijden van een ZRL-raceweek (zie club-splits.ts) uit de
// bevroren Zwift-data. Alleen databaselezingen: wat de freeze-cron nog niet
// bewaarde, staat er pas bij een volgend bezoek. De snapshots hebben geen
// policies, dus de admin-client; de pagina toont dit alleen aan ingelogde leden.

import { createAdminClient } from "@/lib/supabase/admin";
import { routes } from "@/lib/zwift/routes";
import { clubSplitTables, type ClubSplitTable, type SplitMember, type SplitRace, type SplitRaceData } from "./club-splits";

export type ClubSplitView = ClubSplitTable & { title: string };

type TeamRace = { teamId: string | null; name: string; zwiftEventId: string | null };

function routeTitle(routeId: string, laps: number): string {
  const route = routes.find((item) => String(item.id) === routeId);
  if (!route) return laps > 1 ? `${laps} rondes` : "Route";
  const km = route.distance * laps + (route.leadInDistance ?? 0);
  const distance = `${km.toLocaleString("nl-NL", { maximumFractionDigits: 1 })} km`;
  return laps > 1 ? `${route.name} · ${laps} rondes · ${distance}` : `${route.name} · ${distance}`;
}

export async function loadClubSplits(
  teamRaces: TeamRace[],
  /** Profiel-ID → team-id's uit de opstelling van de raceweek. */
  lineupTeams: ReadonlyMap<string, readonly string[]>,
): Promise<ClubSplitView[]> {
  const teamsByEvent = new Map<string, SplitRace["teams"]>();
  for (const race of teamRaces) {
    if (!race.zwiftEventId || !race.teamId) continue;
    const teams = teamsByEvent.get(race.zwiftEventId) ?? [];
    if (!teams.some((team) => team.id === race.teamId)) teams.push({ id: race.teamId, name: race.name });
    teamsByEvent.set(race.zwiftEventId, teams);
  }
  if (teamsByEvent.size === 0) return [];

  try {
    const admin = createAdminClient();
    const { data: snapshots } = await admin
      .from("zrl_race_snapshots")
      .select("zwift_event_id, data")
      .in("zwift_event_id", [...teamsByEvent.keys()]);
    const stored = (snapshots ?? []) as Array<{ zwift_event_id: string; data: SplitRaceData | null }>;
    if (stored.length === 0) return [];

    const shared = [...teamsByEvent.values()].filter((teams) => teams.length > 1).flat();
    const [{ data: profiles }, { data: memberships }] = await Promise.all([
      admin
        .from("profiles")
        .select("id, display_name, zwift_id")
        .eq("is_approved", true)
        .eq("is_test", false)
        .not("zwift_id", "is", null),
      shared.length > 0
        ? admin.from("team_members").select("team_id, profile_id").in("team_id", shared.map((team) => team.id))
        : Promise.resolve({ data: [] as Array<{ team_id: string; profile_id: string }> }),
    ]);

    const members = new Map<string, SplitMember>();
    for (const row of (profiles ?? []) as Array<{ id: string; display_name: string | null; zwift_id: string | null }>) {
      const zwiftId = (row.zwift_id ?? "").trim();
      if (zwiftId) members.set(zwiftId, { profileId: row.id, name: row.display_name ?? "ZWB'er" });
    }
    const memberTeams = new Map<string, string[]>();
    for (const row of (memberships ?? []) as Array<{ team_id: string; profile_id: string }>) {
      memberTeams.set(row.profile_id, [...(memberTeams.get(row.profile_id) ?? []), row.team_id]);
    }

    const races: SplitRace[] = stored
      .filter((row) => row.data && Array.isArray(row.data.subgroups) && Array.isArray(row.data.passages))
      .map((row) => ({
        zwiftEventId: String(row.zwift_event_id),
        teams: teamsByEvent.get(String(row.zwift_event_id)) ?? [],
        data: row.data!,
      }));

    return clubSplitTables({ races, members, lineupTeams, memberTeams })
      .filter((table) => table.rows.length >= 2)
      .map((table) => ({ ...table, title: routeTitle(table.routeId, table.laps) }));
  } catch {
    // De rest van de eventpagina mag hier nooit op breken.
    return [];
  }
}
