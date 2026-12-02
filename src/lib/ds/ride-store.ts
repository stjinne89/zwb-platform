import "server-only";

// Bewaren en lezen van de eigen uitkomsten uit een DS-opname (0383
// `race_ds_rides`). Met de client van het lid zelf: RLS laat alleen de eigen
// rij toe. Zonder 0383 geeft lezen null en valt het blok weg.

import type { SupabaseClient } from "@supabase/supabase-js";
import { captureMatchesRace, parseDsRideSummary, type DsRideSummary } from "@/lib/ds/ride-summary";
import { loadZwiftRaceData } from "@/lib/zrl-live/snapshot";

export async function loadDsRide(supabase: SupabaseClient, userId: string, zwiftEventId: string): Promise<DsRideSummary | null> {
  if (!/^\d+$/.test(zwiftEventId)) return null;
  const { data, error } = await supabase
    .from("race_ds_rides")
    .select("summary")
    .eq("profile_id", userId)
    .eq("zwift_event_id", zwiftEventId)
    .maybeSingle();
  if (error || !data) return null;
  return parseDsRideSummary(data.summary);
}

export type SaveDsRideResult = { ok: true } | { ok: false; error: string };

export async function saveDsRide(
  supabase: SupabaseClient,
  userId: string,
  zwiftEventId: string,
  value: unknown,
): Promise<SaveDsRideResult> {
  if (!/^\d+$/.test(zwiftEventId)) return { ok: false, error: "Onbekende race." };
  const summary = parseDsRideSummary(value);
  if (!summary) return { ok: false, error: "Deze opname kan de app niet lezen." };

  const { data: profile } = await supabase.from("profiles").select("zwift_id").eq("id", userId).maybeSingle();
  const zwiftId = Number(profile?.zwift_id) || null;
  if (!zwiftId) return { ok: false, error: "Zet eerst je Zwift-ID in je profiel." };
  const race = await loadZwiftRaceData(zwiftEventId, { requireRider: zwiftId });
  if (!race) return { ok: false, error: "Je staat niet in de uitslag van deze race." };
  const own = race.subgroups.find((s) => s.results.some((r) => r.profileId === zwiftId)) ?? null;
  const subgroupIds = own ? [String(own.id)] : race.subgroups.map((s) => String(s.id));
  const startAt = own?.startAt ?? Math.min(...race.subgroups.map((s) => s.startAt));
  if (!captureMatchesRace(summary, { subgroupIds, startAt })) return { ok: false, error: "Deze opname is van een andere race." };

  const { error } = await supabase.from("race_ds_rides").upsert(
    {
      profile_id: userId,
      zwift_event_id: zwiftEventId,
      raced_at: new Date(summary.startedAt).toISOString(),
      summary,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "profile_id,zwift_event_id" },
  );
  if (error) return { ok: false, error: "Bewaren lukte niet." };
  return { ok: true };
}

export async function deleteDsRide(supabase: SupabaseClient, userId: string, zwiftEventId: string): Promise<SaveDsRideResult> {
  if (!/^\d+$/.test(zwiftEventId)) return { ok: false, error: "Onbekende race." };
  const { error } = await supabase.from("race_ds_rides").delete().eq("profile_id", userId).eq("zwift_event_id", zwiftEventId);
  return error ? { ok: false, error: "Weghalen lukte niet." } : { ok: true };
}
