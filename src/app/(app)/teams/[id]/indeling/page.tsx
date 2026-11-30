import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { withPowerScope } from "@/lib/teams/power-scope";
import { readPowerScope } from "@/lib/teams/power-scope-server";
import { PowerScopeToggle } from "@/components/power-scope-toggle";
import { BackLink } from "@/components/app-ui";
import { getRequestAccess, getRequestUser } from "@/lib/auth/request";
import { loadWtrlSummaries } from "@/lib/teams/wtrl-summary";
import type { PowerWkg } from "@/lib/club-ladder/team-power";
import {
  bestPower,
  categoryFromTeamName,
  isWomenTeamName,
  rankRider,
  type RankingLineup,
} from "@/lib/teams/zrl-ranking";
import {
  racefitScores,
  soloTeamRaces,
  weekCourses,
  type BorrowRace,
  type IndelingRace,
  type TeamRace,
} from "@/lib/teams/zrl-racefit";
import { zrlCategoryFromTeamName } from "@/lib/events/zwift-route";
import { racepassFor, type RacepassRow } from "@/lib/events/race-links";
import { amsterdamDateKey } from "@/lib/birthdays";
import {
  racedPerTeam,
  zrlSeasonOfTitle,
  type RacedCount,
  type RacedOfficial,
  type RacedWtrlRace,
} from "@/lib/teams/zrl-raced";
import {
  ZrlRankingTable,
  type RankingAvailabilityEntry,
  type RankingRacefit,
} from "../_components/zrl-ranking-table";

// Teamindeling van een ZRL-hoofdteam (eigen pagina sinds 2026-11-16): de
// ranglijst op ZRS en geschatte zFTP en zMAP, en per raceweek de echte opstelling
// (team_event_lineups) die de captain hier met de hand verdeelt.
//
// Een team zonder subteams (ZRL A en C, 2026-11-23) is één blok. Zijn opstelling
// en beschikbaarheid staan op zijn eigen races, dus die zijn hier de "weken".

// Buiten de component zodat de purity-lint Date.now() niet als impure-in-render markeert.
function upcomingEventsCutoffIso() {
  return new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
}

function nowIso() {
  return new Date().toISOString();
}

type Status = RankingAvailabilityEntry["status"];

export default async function TeamIndelingPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, powerScope] = await Promise.all([params, readPowerScope()]);
  const supabase = await createClient();
  const admin = createAdminClient();
  const [user, access] = await Promise.all([getRequestUser(), getRequestAccess()]);

  const { data: team } = await supabase
    .from("teams")
    .select("id, name, type, parent_team_id")
    .eq("id", id)
    .maybeSingle<{ id: string; name: string; type: string; parent_team_id: string | null }>();
  if (!team) notFound();
  if (team.parent_team_id) redirect(`/teams/${team.parent_team_id}/indeling`);

  const { data: childRows } = await supabase
    .from("teams")
    .select("id, name")
    .eq("parent_team_id", team.id)
    .order("name");
  const childTeams = (childRows ?? []) as Array<{ id: string; name: string }>;
  if (team.type !== "zrl") redirect(`/teams/${team.id}`);
  const solo = childTeams.length === 0;
  const rankingTeams = solo ? [{ id: team.id, name: team.name }] : childTeams;
  const scopeIds = [team.id, ...childTeams.map((row) => row.id)];

  const weekQuery = supabase
    .from("events")
    .select("id, title, start_at, parent_event_id, zwift_route_id, laps")
    .eq("type", "zrl")
    .gte("start_at", upcomingEventsCutoffIso());

  const [{ data: memberRows }, { data: rosterRows }, { data: weekRows }] = await Promise.all([
    admin
      .from("team_members")
      .select("team_id, profile_id, role, profiles(display_name)")
      .in("team_id", scopeIds),
    supabase
      .from("roster_entries")
      .select("id, name, zwift_id")
      .in("team_id", scopeIds)
      .is("claimed_by", null)
      .order("name"),
    (solo ? weekQuery.eq("team_id", team.id) : weekQuery.is("team_id", null).is("parent_event_id", null))
      .order("start_at")
      .limit(12),
  ]);
  const members = (memberRows ?? []) as unknown as Array<{
    team_id: string;
    profile_id: string;
    role: string;
    profiles: { display_name: string | null } | null;
  }>;

  const captainOf = new Set(
    members
      .filter((member) => member.profile_id === user?.id && (member.role === "captain" || member.role === "co-captain"))
      .map((member) => member.team_id),
  );
  const canManageRoster = access.has("teams.manage_roster");
  if (!canManageRoster && !access.has("teams.manage_results") && captainOf.size === 0) {
    redirect(`/teams/${team.id}`);
  }

  const weeks = (weekRows ?? []) as Array<{
    id: string;
    title: string;
    start_at: string;
    parent_event_id: string | null;
    zwift_route_id: number | string | null;
    laps: number | null;
  }>;
  const weekIds = weeks.map((week) => week.id);
  // Zonder subteams: de andere races in dezelfde raceweek, om een route van te lenen.
  const raceParentIds = solo
    ? [...new Set(weeks.flatMap((week) => (week.parent_event_id ? [week.parent_event_id] : [])))]
    : weekIds;
  const [{ data: availabilityRows }, { data: lineupRows }, { data: raceRows }, { data: racepassRows }] = await Promise.all([
    weekIds.length > 0
      ? supabase
          .from("team_event_availability")
          .select("event_id, profile_id, roster_entry_id, set_by, status")
          .eq("team_id", team.id)
          .in("event_id", weekIds)
      : Promise.resolve({ data: [] }),
    weekIds.length > 0
      ? supabase
          .from("team_event_lineups")
          .select("id, event_id, team_id, profile_id, roster_entry_id")
          .eq("parent_team_id", team.id)
          .in("event_id", weekIds)
      : Promise.resolve({ data: [] }),
    raceParentIds.length > 0
      ? supabase
          .from("events")
          .select("id, parent_event_id, team_id, title, zwift_route_id, laps")
          .in("parent_event_id", raceParentIds)
      : Promise.resolve({ data: [] }),
    // WTRL-racepass per team per race (migr. 0353), voor het WhatsApp-deelbericht.
    weekIds.length > 0
      ? supabase
          .from("zrl_race_passes")
          .select("team_id, url, race_date")
          .in("team_id", rankingTeams.map((row) => row.id))
          .in("race_date", weeks.map((week) => amsterdamDateKey(new Date(week.start_at))))
      : Promise.resolve({ data: [] }),
  ]);
  const availability = (availabilityRows ?? []) as Array<{
    event_id: string;
    profile_id: string | null;
    roster_entry_id: string | null;
    set_by: string | null;
    status: Status;
  }>;
  const lineups = (lineupRows ?? []) as Array<{
    id: string;
    event_id: string;
    team_id: string;
    profile_id: string | null;
    roster_entry_id: string | null;
  }>;

  // Renners: leden van het hoofdteam en de subteams, wie zich beschikbaar of
  // misschien meldde, rosternamen zonder account, en wie al in een opstelling staat.
  const nameOf = new Map<string, string>();
  for (const member of members) nameOf.set(member.profile_id, member.profiles?.display_name ?? "Onbekend");
  const extraProfiles = [
    ...availability.filter((row) => row.status !== "unavailable").map((row) => row.profile_id),
    ...lineups.map((row) => row.profile_id),
  ].filter((value): value is string => value != null && !nameOf.has(value));
  const roster = new Map(
    ((rosterRows ?? []) as Array<{ id: string; name: string; zwift_id: string | null }>).map((row) => [row.id, row]),
  );
  const extraRoster = lineups
    .map((row) => row.roster_entry_id)
    .filter((value): value is string => value != null && !roster.has(value));
  const [{ data: extraProfileRows }, { data: extraRosterRows }] = await Promise.all([
    extraProfiles.length > 0
      ? admin.from("profiles").select("id, display_name").in("id", [...new Set(extraProfiles)])
      : Promise.resolve({ data: [] }),
    extraRoster.length > 0
      ? supabase.from("roster_entries").select("id, name, zwift_id").in("id", [...new Set(extraRoster)])
      : Promise.resolve({ data: [] }),
  ]);
  for (const row of (extraProfileRows ?? []) as Array<{ id: string; display_name: string | null }>) {
    nameOf.set(row.id, row.display_name ?? "Onbekend");
  }
  for (const row of (extraRosterRows ?? []) as Array<{ id: string; name: string; zwift_id: string | null }>) {
    roster.set(row.id, row);
  }

  // Vermogen: ZwiftRacing (races, per Zwift-ID) en intervals.icu (alle ritten,
  // per profiel), per duur de hoogste. De laatste WTRL-plak per Zwift-ID.
  const profileIds = [...nameOf.keys()];
  const [{ data: zwiftRows }, { data: intervalsRows }, wtrlByZwiftId] = await Promise.all([
    profileIds.length > 0
      ? admin.from("profiles").select("id, zwift_id, weight_kg").in("id", profileIds)
      : Promise.resolve({ data: [] }),
    profileIds.length > 0
      ? admin
          .from("rider_power_profiles")
          .select(`profile_id, wkg_15s, wkg_1m, wkg_5m, wkg_20m${powerScope === "indoor" ? ", indoor_profile" : ""}`)
          .in("profile_id", profileIds)
      : Promise.resolve({ data: [] }),
    loadWtrlSummaries(supabase, scopeIds),
  ]);
  const numberOrNull = (value: number | string | null | undefined) => {
    const n = Number(value ?? NaN);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const intervalsOf = new Map(
    (
      (intervalsRows ?? []) as unknown as Array<{
        profile_id: string;
        wkg_15s: number | string | null;
        wkg_1m: number | string | null;
        wkg_5m: number | string | null;
        wkg_20m: number | string | null;
      }>
    )
      // Alles of indoor (2026-11-19): de racefit en het vermogen volgen de gekozen curve.
      .map((row) => withPowerScope(row, powerScope))
      .map((row) => [
      row.profile_id,
      {
        s15: numberOrNull(row.wkg_15s),
        m1: numberOrNull(row.wkg_1m),
        m5: numberOrNull(row.wkg_5m),
        m20: numberOrNull(row.wkg_20m),
      },
    ]),
  );
  const zwiftIdOf = new Map<string, string>();
  const weightOf = new Map<string, number>();
  for (const row of (zwiftRows ?? []) as Array<{
    id: string;
    zwift_id: string | number | null;
    weight_kg: number | string | null;
  }>) {
    if (row.zwift_id != null && String(row.zwift_id).trim()) zwiftIdOf.set(row.id, String(row.zwift_id).trim());
    if (row.weight_kg != null && Number.isFinite(Number(row.weight_kg))) weightOf.set(row.id, Number(row.weight_kg));
  }
  for (const entry of roster.values()) {
    if (entry.zwift_id?.trim()) zwiftIdOf.set(entry.id, entry.zwift_id.trim());
  }
  const zwiftIds = [...new Set(zwiftIdOf.values())].filter((value) => /^\d+$/.test(value));
  const { data: metricRows } =
    zwiftIds.length > 0
      ? await admin.from("zwift_rider_metrics").select("zwift_id, power_wkg, racing_score").in("zwift_id", zwiftIds.map(Number))
      : { data: [] };
  const metrics = (metricRows ?? []) as Array<{
    zwift_id: number | string;
    power_wkg: PowerWkg | null;
    racing_score: number | string | null;
  }>;
  const powerOf = new Map(metrics.map((row) => [String(row.zwift_id), row.power_wkg]));
  // De ZRS uit Zwift, dezelfde cache als de racebriefing (0260).
  const zrsOf = new Map(metrics.map((row) => [String(row.zwift_id), numberOrNull(row.racing_score)]));

  const category = categoryFromTeamName(team.name);
  const women = isWomenTeamName(team.name);
  const riderBase = [
    ...profileIds.map((profileId) => ({ key: profileId, name: nameOf.get(profileId) ?? "Onbekend", profileId })),
    ...[...roster.values()].map((entry) => ({ key: entry.id, name: entry.name, profileId: null })),
  ];
  const riders = riderBase.map((rider) => {
    const zwiftId = zwiftIdOf.get(rider.key);
    const best = bestPower(zwiftId ? powerOf.get(zwiftId) : null, intervalsOf.get(rider.key));
    const wtrl = zwiftId ? wtrlByZwiftId.get(zwiftId) : null;
    return rankRider(
      {
        ...rider,
        power: best?.power ?? null,
        powerSource: best?.source,
        wtrl: wtrl ? { zftpWkg: wtrl.zftpWkg, zmapWkg: wtrl.zmapWkg } : null,
        zrs: zwiftId ? (zrsOf.get(zwiftId) ?? null) : null,
      },
      category,
      women,
    );
  });

  // Beschikbaarheid op de raceweek; een ja op de race van een subteam telt als
  // beschikbaar voor die week (zoals op de teampagina).
  const availabilityMap: Record<string, RankingAvailabilityEntry> = {};
  for (const row of availability) {
    const key = `${row.event_id}:${row.profile_id ?? row.roster_entry_id}`;
    availabilityMap[key] = { status: row.status, byCaptain: row.set_by != null };
  }
  const loadedRaces = (raceRows ?? []) as IndelingRace[];
  const races = solo ? soloTeamRaces(team.id, weeks, loadedRaces) : loadedRaces;
  // Zonder subteams telt alleen een ja op de eigen race, niet die op een race van een ander team.
  const raceToWeek = new Map(
    races.filter((row) => !solo || row.team_id === team.id).map((row) => [row.id, row.parent_event_id]),
  );
  if (raceToWeek.size > 0) {
    const { data: raceYes } = await supabase
      .from("event_rsvps")
      .select("event_id, profile_id")
      .in("event_id", [...raceToWeek.keys()])
      .eq("status", "yes");
    for (const row of (raceYes ?? []) as Array<{ event_id: string; profile_id: string }>) {
      const weekId = raceToWeek.get(row.event_id);
      if (!weekId) continue;
      const key = `${weekId}:${row.profile_id}`;
      availabilityMap[key] = { status: "available", byCaptain: availabilityMap[key]?.byCaptain ?? false };
    }
  }

  // Racefit per raceweek: per parcours van de subteams de score van elke renner.
  // Zonder eigen route leent een subteam die van een race van een ander team in
  // dezelfde week en categorie (nog niet aan Zwift gekoppeld, 2026-11-16).
  const childIds = new Set(rankingTeams.map((row) => row.id));
  const childName = new Map(rankingTeams.map((row) => [row.id, row.name]));
  const otherTeamIds = [
    ...new Set(races.filter((race) => race.team_id && !childIds.has(race.team_id) && race.zwift_route_id != null).map((race) => race.team_id as string)),
  ];
  const { data: otherTeamRows } =
    otherTeamIds.length > 0
      ? await supabase.from("teams").select("id, name").in("id", otherTeamIds)
      : { data: [] };
  const otherTeamName = new Map(
    ((otherTeamRows ?? []) as Array<{ id: string; name: string }>).map((row) => [row.id, row.name]),
  );
  const racefitRiders = riders.map((rider) => ({
    key: rider.key,
    wkg: rider.power
      ? { s15: rider.power.s15 ?? null, m1: rider.power.m1, m5: rider.power.m5, m20: rider.power.m20 }
      : null,
    weightKg: weightOf.get(rider.key) ?? null,
  }));
  const racefit: Record<string, RankingRacefit> = {};
  for (const week of weeks) {
    const teamRaces: TeamRace[] = races
      .filter((race) => race.parent_event_id === week.id && race.team_id && childIds.has(race.team_id))
      .map((race) => ({
        teamId: race.team_id as string,
        // De titel telt alleen voor de tijdrit; ook die van de raceweek, want
        // een met de hand aangemaakte race (B3 in R2 W1) mist "Team Time Trial".
        title: `${race.title} ${week.title}`,
        zwiftRouteId: race.zwift_route_id == null ? null : Number(race.zwift_route_id),
        laps: race.laps,
        category: zrlCategoryFromTeamName(childName.get(race.team_id as string)),
      }));
    const borrow: BorrowRace[] = races
      .filter((race) => race.parent_event_id === week.id && race.team_id && otherTeamName.has(race.team_id))
      .map((race) => {
        const source = otherTeamName.get(race.team_id as string) as string;
        return {
          source,
          category: zrlCategoryFromTeamName(source),
          zwiftRouteId: race.zwift_route_id == null ? null : Number(race.zwift_route_id),
          laps: race.laps,
        };
      });
    const { courses, teamCourse, defaultCourse } = weekCourses(teamRaces, borrow);
    if (Object.keys(courses).length === 0) continue;
    racefit[week.id] = {
      courses: Object.fromEntries(
        Object.values(courses).map((course) => [
          course.key,
          {
            name: course.name,
            laps: course.laps,
            borrowedFrom: course.borrowedFrom,
            scores: racefitScores(racefitRiders, course),
          },
        ]),
      ),
      teamCourse,
      defaultCourse,
    };
  }

  const passes = (racepassRows ?? []) as RacepassRow[];
  const racepasses: Record<string, Record<string, string>> = {};
  for (const week of weeks) {
    const dateKey = amsterdamDateKey(new Date(week.start_at));
    for (const child of rankingTeams) {
      const url = racepassFor(passes, child.id, dateKey);
      if (url) (racepasses[week.id] ??= {})[child.id] = url;
    }
  }

  // Gereden dit seizoen: per renner per subteam (zie lib/teams/zrl-raced.ts).
  const rankingTeamIds = rankingTeams.map((row) => row.id);
  const [{ data: pastRaceRows }, { data: wtrlTeamRows }, { data: wtrlSeasonRows }] = await Promise.all([
    supabase
      .from("events")
      .select("id, team_id, title, start_at, zwift_event_id")
      .eq("type", "zrl")
      .in("team_id", rankingTeamIds)
      .lt("start_at", nowIso())
      .order("start_at", { ascending: false })
      .limit(200),
    supabase.from("wtrl_teams").select("trc_ref, name, team_id, season, imported_at").in("team_id", rankingTeamIds),
    supabase.from("zrl_wtrl_results").select("season").order("season", { ascending: false }).limit(1),
  ]);
  const pastRaces = (pastRaceRows ?? []) as Array<{
    id: string;
    team_id: string;
    title: string;
    start_at: string;
    zwift_event_id: number | string | null;
  }>;
  const season = (weeks[0] ? zrlSeasonOfTitle(weeks[0].title) : null) ?? (pastRaces[0] ? zrlSeasonOfTitle(pastRaces[0].title) : null);
  const seasonRaces = season ? pastRaces.filter((race) => zrlSeasonOfTitle(race.title) === season) : [];
  const seasonZwiftIds = [
    ...new Set(seasonRaces.flatMap((race) => (race.zwift_event_id != null ? [String(race.zwift_event_id)] : []))),
  ];
  const wtrlSeason = (wtrlSeasonRows ?? [])[0] as { season: number } | undefined;
  const wtrlTeams = (wtrlTeamRows ?? []) as Array<{
    trc_ref: string;
    name: string;
    team_id: string;
    season: string | null;
    imported_at: string;
  }>;
  // De WTRL-teams van dit seizoen; per ZWB-team de laatst ingelezen.
  const seasonWtrlTeam = new Map<string, (typeof wtrlTeams)[number]>();
  for (const row of wtrlTeams) {
    if (!season || row.season !== season) continue;
    const current = seasonWtrlTeam.get(row.team_id);
    if (!current || row.imported_at > current.imported_at) seasonWtrlTeam.set(row.team_id, row);
  }
  const seasonTrcRefs = [...seasonWtrlTeam.values()].map((row) => row.trc_ref);
  const [{ data: snapshotRows }, { data: wtrlResultRows }, { data: appearanceRows }] = await Promise.all([
    seasonZwiftIds.length > 0
      ? admin.from("zrl_race_snapshots").select("zwift_event_id, subgroups:data->subgroups").in("zwift_event_id", seasonZwiftIds)
      : Promise.resolve({ data: [] }),
    seasonRaces.length > 0 && wtrlSeason
      ? supabase.from("zrl_wtrl_results").select("race, imported_at, teams").eq("season", wtrlSeason.season)
      : Promise.resolve({ data: [] }),
    // Zonder 0377 een fout en dus geen rijen: dan alleen de eigen telling.
    seasonTrcRefs.length > 0
      ? supabase
          .from("wtrl_team_riders")
          .select("trc_ref, zwift_id, appearances_round, appearances_season")
          .in("trc_ref", seasonTrcRefs)
      : Promise.resolve({ data: [] }),
  ]);
  const official: RacedOfficial = new Map();
  for (const [teamId, row] of seasonWtrlTeam) {
    const riders = new Map<string, number>();
    for (const rider of (appearanceRows ?? []) as Array<{
      trc_ref: string;
      zwift_id: string;
      appearances_round: number | null;
      appearances_season: number | null;
    }>) {
      if (rider.trc_ref !== row.trc_ref || (rider.appearances_round == null && rider.appearances_season == null)) continue;
      riders.set(String(rider.zwift_id).trim(), (rider.appearances_round ?? 0) + (rider.appearances_season ?? 0));
    }
    if (riders.size > 0) official.set(teamId, { importedAt: row.imported_at, riders });
  }
  const snapshots = new Map(
    (
      (snapshotRows ?? []) as unknown as Array<{
        zwift_event_id: string;
        subgroups: Array<{ results?: Array<{ profileId?: number | string | null }> }> | null;
      }>
    ).map((row) => [
      String(row.zwift_event_id),
      (row.subgroups ?? []).flatMap((group) =>
        (group.results ?? []).flatMap((result) => (result.profileId != null ? [String(result.profileId)] : [])),
      ),
    ]),
  );
  const racedByZwiftId = racedPerTeam({
    races: seasonRaces.map((race) => ({
      eventId: race.id,
      teamId: race.team_id,
      title: race.title,
      startAt: race.start_at,
      zwiftEventId: race.zwift_event_id != null ? String(race.zwift_event_id) : null,
    })),
    snapshots,
    wtrl: ((wtrlResultRows ?? []) as Array<{ race: number; imported_at: string; teams: RacedWtrlRace["teams"] }>).map(
      (row) => ({ race: row.race, importedAt: row.imported_at, teams: row.teams ?? [] }),
    ),
    wtrlTeamOf: new Map(wtrlTeams.map((row) => [row.name, row.team_id])),
    official,
  });
  const raced: Record<string, Record<string, RacedCount>> = {};
  for (const rider of riders) {
    const zwiftId = zwiftIdOf.get(rider.key);
    const counts = zwiftId ? racedByZwiftId.get(zwiftId) : undefined;
    if (counts) raced[rider.key] = counts;
  }

  const rankingLineups: RankingLineup[] = lineups.map((row) => ({
    id: row.id,
    eventId: row.event_id,
    teamId: row.team_id,
    riderKey: (row.profile_id ?? row.roster_entry_id) as string,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackLink href={`/teams/${team.id}`} label={team.name} />
        <PowerScopeToggle scope={powerScope} />
      </div>
      <ZrlRankingTable
        teams={rankingTeams}
        riders={riders}
        events={weeks.map((week) => ({ id: week.id, title: week.title, startAt: week.start_at }))}
        availability={availabilityMap}
        lineups={rankingLineups}
        racefit={racefit}
        racepasses={racepasses}
        raced={raced}
        teamId={team.id}
        // Sinds 0352 ook bij een team zonder subteams, op zijn eigen races.
        canEditAvailability={canManageRoster || captainOf.size > 0}
        canAssign={canManageRoster || captainOf.size > 0}
        canAssignWeek={canManageRoster || captainOf.has(team.id)}
        showDev={!solo}
      />
    </div>
  );
}
