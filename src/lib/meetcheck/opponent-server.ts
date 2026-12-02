import "server-only";

// Meetcheck fase 3 (0382): wie een tegenstander mag nakijken, welke
// tegenstanders er te kiezen zijn, en het opvragen zelf. Alleen voor leden die
// de race reden en de captains van het ZWB-team in die race; alleen
// tegenstanders uit de eigen startgroep. Niets wordt bewaard.

import { createAdminClient } from "@/lib/supabase/admin";
import { getClub } from "@/lib/club";
import { loadZrlLive } from "@/lib/zrl-live/snapshot";
import { captainTeamIds } from "@/lib/zrl-analysis/load";
import {
  opponentCheck,
  opponentComplaintText,
  opponentLines,
  type OpponentRace,
  type OpponentRaceFact,
} from "@/lib/meetcheck/opponent";

export const OPPONENT_MODULE = "meetcheck_tegenstanders" as const;

export type OpponentOption = { zwiftId: number; name: string };

export type OpponentScope = {
  event: { id: string; title: string; day: string; zwiftEventId: string };
  opponents: OpponentOption[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const amsterdamDay = (value: string | number | Date) =>
  new Date(value).toLocaleDateString("en-CA", { timeZone: "Europe/Amsterdam" });

const num = (value: unknown): number | null => {
  const n = Number(value);
  return value != null && value !== "" && Number.isFinite(n) ? n : null;
};

/**
 * De tegenstanders die dit lid bij deze race mag nakijken, of null als het
 * niet mag: module uit, geen ZRL-race, of het lid reed niet mee en is geen
 * captain van het team.
 */
export async function loadOpponentScope(eventId: string, userId: string): Promise<OpponentScope | null> {
  if (!UUID.test(eventId)) return null;
  if (!(await getClub()).isEnabled(OPPONENT_MODULE)) return null;
  const admin = createAdminClient();
  const [{ data: eventRow }, { data: profile }, captainOf] = await Promise.all([
    admin.from("events").select("id, title, type, start_at, team_id, zwift_event_id").eq("id", eventId).maybeSingle(),
    admin.from("profiles").select("zwift_id").eq("id", userId).maybeSingle(),
    captainTeamIds(userId),
  ]);
  if (!eventRow || eventRow.type !== "zrl" || !eventRow.zwift_event_id) return null;
  if (Date.parse(eventRow.start_at as string) > Date.now()) return null;

  const live = await loadZrlLive(eventId);
  if (live.status !== "ok") return null;
  const view = live.view;
  const ownZwiftId = num(profile?.zwift_id);
  const rode = ownZwiftId !== null && view.ownRiders.includes(ownZwiftId);
  const captain = Boolean(eventRow.team_id) && captainOf.has(eventRow.team_id as string);
  if (!rode && !captain) return null;

  // Tegenstanders: de eigen startgroep, zonder eigen renners en zonder leden.
  const own = new Set(view.ownRiders);
  const candidates = view.entrants.filter((rider) => !own.has(rider.athleteId));
  const { data: members } = candidates.length
    ? await admin.from("profiles").select("zwift_id").in("zwift_id", candidates.map((rider) => String(rider.athleteId)))
    : { data: [] };
  const memberIds = new Set(((members ?? []) as Array<{ zwift_id: unknown }>).map((m) => num(m.zwift_id)));
  const opponents = candidates
    .filter((rider) => !memberIds.has(rider.athleteId))
    .map((rider) => ({ zwiftId: rider.athleteId, name: rider.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "nl"));

  return {
    event: {
      id: eventRow.id as string,
      title: eventRow.title as string,
      day: amsterdamDay(eventRow.start_at as string),
      zwiftEventId: String(eventRow.zwift_event_id),
    },
    opponents,
  };
}

export type OpponentCheckView =
  | { status: "none"; name: string }
  | {
      status: "signal";
      name: string;
      zwiftId: number;
      lines: string[];
      races: OpponentRaceFact[];
      complaint: string;
    };

/** Eén tegenstander nakijken. Null als het niet mag. */
export async function checkOpponent(eventId: string, userId: string, zwiftId: number): Promise<OpponentCheckView | null> {
  const scope = await loadOpponentScope(eventId, userId);
  const opponent = scope?.opponents.find((o) => o.zwiftId === zwiftId);
  if (!scope || !opponent) return null;

  const { data, error } = await createAdminClient().rpc("meetcheck_race_facts", { target_zwift_id: String(zwiftId) });
  if (error) throw new Error("De racegegevens zijn nu niet te lezen.");
  const races: OpponentRace[] = ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
    const at = new Date(String(row.raced_at)).toISOString();
    return {
      zwiftEventId: String(row.zwift_event_id),
      eventName: (row.event_name as string | null) ?? null,
      eventType: String(row.event_type ?? "?"),
      at,
      day: amsterdamDay(at),
      weightKg: num(row.weight_kg),
      cp20Watts: num(row.cp20_watts),
      powerType: (row.power_type as string | null) ?? null,
    };
  });

  const check = opponentCheck(races, amsterdamDay(new Date()));
  if (check.status === "none") return { status: "none", name: opponent.name };
  return {
    status: "signal",
    name: opponent.name,
    zwiftId,
    lines: opponentLines(check),
    races: check.races,
    complaint: opponentComplaintText(
      check,
      { name: opponent.name, zwiftId },
      { title: scope.event.title, day: scope.event.day, zwiftEventId: scope.event.zwiftEventId },
    ),
  };
}
