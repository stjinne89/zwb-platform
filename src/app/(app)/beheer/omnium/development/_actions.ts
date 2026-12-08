"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOmniumAccess } from "@/lib/omnium/access";
import { seasonOfSeason } from "@/lib/omnium/season-of";
import { correctDevelopment, refreshDevelopment, unfreezeDevelopment } from "@/lib/omnium/development-data";
import { parseWkg, ZWIFT_CATEGORIES } from "@/lib/omnium/development";

export async function manageDevelopment(form: FormData) {
  try {
    const { admin, userId } = await requireOmniumAccess();
    const seasonId = z.uuid().parse(form.get("season_id"));
    const season = await seasonOfSeason(admin, seasonId);
    if (season?.kind !== "clubkampioenschap") throw new Error("Development hoort bij het clubkampioenschap.");
    const command = form.get("command");
    let message = "Opgeslagen.";
    if (command === "refresh" || command === "freeze") {
      const result = await refreshDevelopment(admin, seasonId, userId, { freeze: command === "freeze" });
      message = [
        `${result.riders} renners${command === "freeze" ? " vastgezet" : " bijgewerkt"}, ${result.unknown} onbekend.`,
        ...result.warnings,
      ].join(" ");
    } else if (command === "unfreeze") {
      await unfreezeDevelopment(admin, seasonId, userId);
    } else if (command === "correct") {
      const zwiftId = z.string().regex(/^\d{1,20}$/).parse(form.get("zwift_id"));
      const league = z.string().max(20).parse(form.get("league"));
      if (!season.leagues.includes(league)) throw new Error("Kies een pen van dit seizoen.");
      const category = String(form.get("zwift_category") ?? "");
      if (category && !(ZWIFT_CATEGORIES as readonly string[]).includes(category)) throw new Error("Ongeldige categorie.");
      await correctDevelopment(admin, seasonId, userId, {
        zwiftId,
        league,
        zftpWkg: parseWkg(form.get("zftp_wkg"), 15),
        zmapWkg: parseWkg(form.get("zmap_wkg"), 25),
        zwiftCategory: category || null,
      });
    } else throw new Error("Onbekende actie.");
    revalidatePath("/beheer/omnium/development");
    revalidatePath("/beheer/omnium/prijzen");
    revalidatePath("/clubkampioenschap");
    return { ok: true as const, message };
  } catch (e) {
    return { ok: false as const, error: e instanceof z.ZodError ? "Controleer de ingevulde velden." : e instanceof Error ? e.message : "Opslaan mislukt." };
  }
}
