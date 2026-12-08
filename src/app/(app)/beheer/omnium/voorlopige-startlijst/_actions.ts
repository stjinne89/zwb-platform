"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOmniumAccess } from "@/lib/omnium/access";
import { seasonOfSeason } from "@/lib/omnium/season-of";

/** Een lid met de hand in een pen zetten (0390); leeg: terug naar automatisch. */
export async function setProvisionalPen(seasonId: string, profileId: string, league: string | null) {
  try {
    const { admin, userId } = await requireOmniumAccess();
    const season = await seasonOfSeason(admin, z.uuid().parse(seasonId));
    if (season?.kind !== "clubkampioenschap") throw new Error("Hoort bij het clubkampioenschap.");
    const profile = z.uuid().parse(profileId);
    if (league === null) {
      const { error } = await admin
        .from("omnium_provisional_pens")
        .delete()
        .eq("season_id", season.seasonId)
        .eq("profile_id", profile);
      if (error) throw new Error(error.message);
    } else {
      if (!season.leagues.includes(league)) throw new Error("Kies een pen van dit seizoen.");
      const { error } = await admin.from("omnium_provisional_pens").upsert({
        season_id: season.seasonId,
        profile_id: profile,
        league,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    }
    revalidatePath("/beheer/omnium/voorlopige-startlijst");
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: e instanceof z.ZodError ? "Ongeldige keuze." : e instanceof Error ? e.message : "Opslaan mislukt." };
  }
}
