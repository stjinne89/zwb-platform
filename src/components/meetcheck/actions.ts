"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/auth/session-user";
import { cleanMeetcheckNote } from "@/lib/meetcheck/text";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CloseMeetcheckResult = { ok: true } | { ok: false; error: string };

/**
 * Het lid sluit een eigen signaal af (0381): "opgelost", of met een korte
 * toelichting. Met de admin-client, want leden mogen de tabel niet zelf
 * wijzigen; daarom alleen een open rij van dit lid.
 */
export async function closeMeetcheckSignal(
  id: string,
  reason: "opgelost" | "toelichting",
  note?: string,
): Promise<CloseMeetcheckResult> {
  const user = await getSessionUser(await createClient());
  if (!user) return { ok: false, error: "Niet ingelogd." };
  if (!UUID.test(String(id))) return { ok: false, error: "Onbekend signaal." };
  if (reason !== "opgelost" && reason !== "toelichting") return { ok: false, error: "Onbekende keuze." };
  const clean = reason === "toelichting" ? cleanMeetcheckNote(note) : null;
  if (reason === "toelichting" && !clean) return { ok: false, error: "Schrijf een toelichting van hooguit 280 tekens." };

  const { data, error } = await createAdminClient()
    .from("meetcheck_signals")
    .update({ closed_at: new Date().toISOString(), close_reason: reason, note: clean })
    .eq("id", id)
    .eq("profile_id", user.id)
    .is("closed_at", null)
    .select("id");
  if (error) return { ok: false, error: "Opslaan lukte niet." };
  if ((data ?? []).length === 0) return { ok: false, error: "Dit signaal is al afgesloten." };
  revalidatePath("/stats/ik");
  return { ok: true };
}
