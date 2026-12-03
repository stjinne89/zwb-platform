"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getRequestUser } from "@/lib/auth/request";
import { zwiftEventIdFromInput } from "@/lib/zrl-analysis/activity";
import { calendarEventForZwift } from "@/lib/zrl-analysis/load";
import { checkOpponent, type OpponentCheckView } from "@/lib/meetcheck/opponent-server";
import { deleteDsRide, saveDsRide, type SaveDsRideResult } from "@/lib/ds/ride-store";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { amsterdamDayKey } from "@/lib/training/zwbeterworden";

export type OpenRaceState = { error: string | null };

/** Een geplakte Zwift-link openen: de race uit de kalender als die er is, anders de eigen analyse. */
export async function openZwiftRace(_prev: OpenRaceState, formData: FormData): Promise<OpenRaceState> {
  const user = await getRequestUser();
  if (!user) redirect("/login");
  const id = zwiftEventIdFromInput(String(formData.get("link") ?? ""));
  if (!id) return { error: "Dat is geen link naar een Zwift-event." };
  const calendarId = await calendarEventForZwift(id);
  redirect(calendarId ? `/zwbeter-worden/racen/${calendarId}` : `/zwbeter-worden/racen/zwift/${id}`);
}

export type OpponentCheckResult =
  | { ok: true; view: OpponentCheckView }
  | { ok: false; error: string };

/** Meetcheck fase 3 (0382): één tegenstander uit de eigen startgroep nakijken. */
export async function checkMeetcheckOpponent(eventId: string, zwiftId: number): Promise<OpponentCheckResult> {
  const user = await getRequestUser();
  if (!user) return { ok: false, error: "Niet ingelogd." };
  const id = Number(zwiftId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: "Kies een renner." };
  try {
    const view = await checkOpponent(String(eventId), user.id, id);
    if (!view) return { ok: false, error: "Deze renner kun je hier niet nakijken." };
    return { ok: true, view };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Nakijken lukte niet." };
  }
}

/** 0383: de eigen uitkomsten uit een opname van de Director Sportif bewaren; de browser rekende ze uit. */
export async function saveDsRideAction(zwiftEventId: string, summary: unknown): Promise<SaveDsRideResult> {
  const user = await getRequestUser();
  if (!user) return { ok: false, error: "Niet ingelogd." };
  const result = await saveDsRide(await createClient(), user.id, String(zwiftEventId), summary);
  if (result.ok) revalidatePath("/zwbeter-worden/racen", "layout");
  return result;
}

export async function deleteDsRideAction(zwiftEventId: string): Promise<SaveDsRideResult> {
  const user = await getRequestUser();
  if (!user) return { ok: false, error: "Niet ingelogd." };
  const result = await deleteDsRide(await createClient(), user.id, String(zwiftEventId));
  if (result.ok) revalidatePath("/zwbeter-worden/racen", "layout");
  return result;
}

/**
 * 0384: een race wel of niet als durability-test laten tellen. De dag komt uit
 * het event, niet uit de browser.
 */
export async function setRaceDurabilityTest(eventId: string, on: boolean): Promise<{ ok: boolean }> {
  const user = await getRequestUser();
  if (!user) return { ok: false };
  const id = String(eventId);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false };
  const supabase = await createClient();
  if (on) {
    const { data: event } = await createAdminClient().from("events").select("start_at").eq("id", id).maybeSingle();
    if (!event?.start_at || Date.parse(event.start_at as string) > Date.now()) return { ok: false };
    const day = amsterdamDayKey(new Date(event.start_at as string));
    const { error } = await supabase
      .from("durability_test_races")
      .upsert({ profile_id: user.id, event_id: id, day }, { onConflict: "profile_id,event_id", ignoreDuplicates: true });
    if (error) return { ok: false };
  } else {
    const { error } = await supabase.from("durability_test_races").delete().eq("profile_id", user.id).eq("event_id", id);
    if (error) return { ok: false };
  }
  revalidatePath(`/zwbeter-worden/racen/${id}`);
  revalidatePath("/stats/zwbriljant");
  return { ok: true };
}
