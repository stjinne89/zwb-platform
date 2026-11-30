import "server-only";

import { revalidatePath } from "next/cache";
import type { createAdminClient } from "@/lib/supabase/admin";
import { syncEventWorkout } from "@/lib/training/events";
import { requestReplan } from "@/lib/training/replan";

// Opstelling → "ja" op de race van het team en de race in het schema. Gedeeld
// door de opstellingsacties op de teampagina en de ZRL-import (/beheer/zrl).

type Admin = ReturnType<typeof createAdminClient>;

/**
 * De race van dit team bij deze opstelling. De opstelling staat op de raceweek
 * (paraplu, migr. 0179) of op de race zelf (team zonder subteams).
 */
async function raceForLineup(admin: Admin, eventId: string, teamId: string) {
  const { data: event } = await admin
    .from("events")
    .select("id, team_id, parent_event_id")
    .eq("id", eventId)
    .maybeSingle();
  if (!event) return null;
  if (event.team_id === teamId) return event.id as string;
  const { data: race } = await admin
    .from("events")
    .select("id")
    .eq("parent_event_id", (event.parent_event_id ?? event.id) as string)
    .eq("team_id", teamId)
    .order("start_at")
    .limit(1)
    .maybeSingle();
  return (race?.id as string | undefined) ?? null;
}

/**
 * Opgesteld is een "ja" op de race van dat team, ook als de renner eerder nee
 * zei (keuze van de eigenaar, 2026-09-22). Weggehaald: de "ja" op die race
 * vervalt. (Sinds migr. 0184 is een tweede team een extra regel, geen
 * verplaatsing; oldTeamId komt dan alleen nog van het weghalen.) Net als bij een eigen ja gaat de race in of uit het
 * trainingsschema. Een renner zonder account heeft geen RSVP; die slaat dit over.
 */
export async function syncLineupRsvp(
  admin: Admin,
  profileId: string,
  eventId: string,
  newTeamId: string | null,
  oldTeamId: string | null,
  reason = "Opstelling voor een ZRL-race gewijzigd.",
) {
  try {
    const newRace = newTeamId ? await raceForLineup(admin, eventId, newTeamId) : null;
    const oldRace =
      oldTeamId && oldTeamId !== newTeamId ? await raceForLineup(admin, eventId, oldTeamId) : null;
    let changed = false;

    if (newRace) {
      await admin.from("event_rsvps").upsert(
        {
          event_id: newRace,
          profile_id: profileId,
          status: "yes",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "event_id,profile_id" },
      );
      const result = await syncEventWorkout(admin, profileId, newRace, "yes");
      changed ||= result.inserted;
      revalidatePath(`/events/${newRace}`);
    }
    if (oldRace && oldRace !== newRace) {
      await admin.from("event_rsvps").delete().eq("event_id", oldRace).eq("profile_id", profileId);
      const result = await syncEventWorkout(admin, profileId, oldRace, "no");
      changed ||= result.removed;
      revalidatePath(`/events/${oldRace}`);
    }

    if (changed) {
      await requestReplan(admin, profileId, reason);
    }
    revalidatePath("/kalender");
    revalidatePath("/zwbeter-worden", "layout");
  } catch {
    // De opstelling zelf is opgeslagen; het schema haalt een volgende sync in.
  }
}

/**
 * Een opstelling kan er eerder staan dan de race: de captain deelt in op de
 * raceweek, de race van het subteam komt pas met de import (2026-11-30, ZRL A1
 * en A2). Dan kreeg niemand een "ja" of een blok in het schema. Dit haalt dat
 * in voor de renners die op de raceweek van een nieuwe race bij dat team staan
 * opgesteld. Alleen voor nieuwe races: wie na het opstellen zelf nee zei op een
 * bestaande race, krijgt bij een tweede import geen ja terug.
 */
export async function syncExistingLineups(
  admin: Admin,
  races: Array<{ parentEventId: string; teamId: string }>,
): Promise<number> {
  if (races.length === 0) return 0;
  const wanted = new Set(races.map((race) => `${race.parentEventId}|${race.teamId}`));
  const { data: lineups, error } = await admin
    .from("team_event_lineups")
    .select("event_id, team_id, profile_id")
    .in("event_id", [...new Set(races.map((race) => race.parentEventId))])
    .in("team_id", [...new Set(races.map((race) => race.teamId))])
    .not("profile_id", "is", null);
  if (error) return 0;
  let synced = 0;
  for (const row of lineups ?? []) {
    if (!wanted.has(`${row.event_id}|${row.team_id}`)) continue;
    await syncLineupRsvp(
      admin,
      row.profile_id as string,
      row.event_id as string,
      row.team_id as string,
      null,
      "Opgesteld voor een ZRL-race.",
    );
    synced += 1;
  }
  return synced;
}
