"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { drawTeams, parseManualZmap, potsFor, withManualZmap } from "@/lib/team-draw/draw";
import { canRunDraw, loadDrawCandidates, loadTeamDraw, loadZwiftSignups, type ZwiftSignups } from "@/lib/team-draw/load";

type Result = { ok: true } | { ok: false; error: string };

const MAX_RIDERS = 60;

async function guard(eventId: string): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const admin = createAdminClient();
  const { data: event } = await admin.from("events").select("id, created_by").eq("id", eventId).maybeSingle();
  if (!event) return { ok: false, error: "Event niet gevonden." };
  if (!(await canRunDraw(supabase, (event.created_by as string | null) ?? null))) {
    return { ok: false, error: "Geen rechten." };
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Niet ingelogd." };
  return { ok: true, userId: user.id };
}

function refresh(eventId: string) {
  revalidatePath(`/events/${eventId}`);
  revalidatePath(`/events/${eventId}/loting`);
}

export async function saveDrawSelection(
  eventId: string,
  input: { teamA: string; teamB: string; profileIds: string[]; manualZmap?: Record<string, number | string> },
): Promise<Result> {
  const allowed = await guard(eventId);
  if (!allowed.ok) return allowed;
  const teamA = input.teamA.trim().slice(0, 60);
  const teamB = input.teamB.trim().slice(0, 60);
  if (!teamA || !teamB) return { ok: false, error: "Geef beide teams een naam." };
  const ids = [...new Set(input.profileIds)].slice(0, MAX_RIDERS);

  const admin = createAdminClient();
  const existing = await loadTeamDraw(admin, eventId);
  if (existing?.drawnAt) return { ok: false, error: "De loting is al getrokken." };
  // zMAP en naam van de server, niet van het scherm; met de hand alleen waar geen bron er een had.
  const manual: Record<string, number> = {};
  for (const [profileId, value] of Object.entries(input.manualZmap ?? {})) {
    const zmap = parseManualZmap(value);
    if (zmap != null && ids.includes(profileId)) manual[profileId] = zmap;
  }
  const candidates = withManualZmap(await loadDrawCandidates(admin, ids), manual);
  const { error } = await admin.from("event_team_draws").upsert({
    event_id: eventId,
    team_a: teamA,
    team_b: teamB,
    riders: potsFor(candidates),
    drawn_at: null,
    drawn_by: null,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: error.message };
  refresh(eventId);
  return { ok: true };
}

/** De aanmeldingen in het Zwift-event; het scherm vinkt ze aan, opslaan blijft een eigen klik. */
export async function fetchZwiftSignups(eventId: string): Promise<({ ok: true } & ZwiftSignups) | { ok: false; error: string }> {
  const allowed = await guard(eventId);
  if (!allowed.ok) return allowed;
  const admin = createAdminClient();
  const { data: event } = await admin.from("events").select("zwift_event_id").eq("id", eventId).maybeSingle();
  const zwiftEventId = event?.zwift_event_id ? String(event.zwift_event_id) : null;
  if (!zwiftEventId) return { ok: false, error: "Geen Zwift-event gekoppeld." };
  try {
    return { ok: true, ...(await loadZwiftSignups(admin, zwiftEventId)) };
  } catch {
    return { ok: false, error: "Zwift gaf de aanmeldingen niet." };
  }
}

export async function startDraw(eventId: string): Promise<Result> {
  const allowed = await guard(eventId);
  if (!allowed.ok) return allowed;
  const admin = createAdminClient();
  const existing = await loadTeamDraw(admin, eventId);
  if (!existing) return { ok: false, error: "Kies eerst de renners." };
  if (existing.drawnAt) return { ok: true };
  if (existing.riders.length < 2) return { ok: false, error: "Kies minstens twee renners." };

  // zMAP opnieuw ophalen: tussen kiezen en loten kan de ladder een nieuwe meting hebben.
  const manual = Object.fromEntries(
    existing.riders.filter((rider) => rider.manual && rider.zmap != null).map((rider) => [rider.profileId, rider.zmap as number]),
  );
  const fresh = withManualZmap(await loadDrawCandidates(admin, existing.riders.map((rider) => rider.profileId)), manual);
  const missing = fresh.filter((rider) => rider.zmap == null).map((rider) => rider.name);
  if (missing.length) return { ok: false, error: `Geen zMAP: ${missing.join(", ")}.` };
  const riders = drawTeams(fresh, () => randomInt(0, 1_000_000) / 1_000_000);
  const { error } = await admin
    .from("event_team_draws")
    .update({ riders, drawn_at: new Date().toISOString(), drawn_by: allowed.userId, updated_at: new Date().toISOString() })
    .eq("event_id", eventId)
    .is("drawn_at", null);
  if (error) return { ok: false, error: error.message };
  refresh(eventId);
  return { ok: true };
}

export async function resetDraw(eventId: string): Promise<Result> {
  const allowed = await guard(eventId);
  if (!allowed.ok) return allowed;
  const admin = createAdminClient();
  const existing = await loadTeamDraw(admin, eventId);
  if (!existing) return { ok: true };
  const { error } = await admin
    .from("event_team_draws")
    .update({
      riders: existing.riders.map((rider) => ({ ...rider, team: null })),
      drawn_at: null,
      drawn_by: null,
      updated_at: new Date().toISOString(),
    })
    .eq("event_id", eventId);
  if (error) return { ok: false, error: error.message };
  refresh(eventId);
  return { ok: true };
}
