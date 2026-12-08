"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { seasonOfSeason } from "@/lib/omnium/season-of";
import { parseWkg } from "@/lib/omnium/development";
import { saveSelfReport } from "@/lib/omnium/development-data";

/** Eigen zFTP en zMAP voor de Belofte (0389); alleen je eigen Zwift-ID. */
export async function reportOwnPower(form: FormData) {
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false as const, error: "Niet ingelogd." };
    const { data: profile } = await supabase
      .from("profiles")
      .select("zwift_id, is_approved")
      .eq("id", auth.user.id)
      .maybeSingle();
    const zwiftId = (profile?.zwift_id as string | null)?.trim() ?? "";
    if (!profile?.is_approved || !/^\d{1,20}$/.test(zwiftId)) return { ok: false as const, error: "Zet eerst je Zwift-ID in je profiel." };
    const seasonId = z.uuid().parse(form.get("season_id"));
    const admin = createAdminClient();
    const season = await seasonOfSeason(admin, seasonId);
    if (season?.kind !== "clubkampioenschap") return { ok: false as const, error: "Seizoen niet gevonden." };
    const zftpWkg = parseWkg(form.get("zftp_wkg"), 15);
    const zmapWkg = parseWkg(form.get("zmap_wkg"), 25);
    if (zftpWkg == null || zmapWkg == null) return { ok: false as const, error: "Vul zFTP en zMAP in W/kg in." };
    await saveSelfReport(admin, seasonId, zwiftId, auth.user.id, { zftpWkg, zmapWkg });
    revalidatePath("/clubkampioenschap");
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: e instanceof z.ZodError ? "Controleer de ingevulde velden." : e instanceof Error ? e.message : "Opslaan mislukt." };
  }
}
