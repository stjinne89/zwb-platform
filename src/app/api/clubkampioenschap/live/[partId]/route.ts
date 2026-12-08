import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadChampionshipLive } from "@/lib/omnium/championship-live";
import { seasonOfPart } from "@/lib/omnium/season-of";
import { getCurrentUserAccess } from "@/lib/auth/permissions";

// Live stand van een onderdeel van het clubkampioenschap (0389), alleen voor
// goedgekeurde leden. Dezelfde Zwift-data en cache (15 s) als de ZRL-live.

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET(_req: Request, { params }: { params: Promise<{ partId: string }> }) {
  const { partId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(partId)) return NextResponse.json({ error: "Niet gevonden" }, { status: 404, headers: NO_STORE });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401, headers: NO_STORE });
  const { data: profile } = await supabase.from("profiles").select("is_approved").eq("id", auth.user.id).maybeSingle();
  if (!profile?.is_approved) return NextResponse.json({ error: "Niet gevonden" }, { status: 404, headers: NO_STORE });

  const admin = createAdminClient();
  try {
    const season = await seasonOfPart(admin, partId);
    if (season?.kind !== "clubkampioenschap") return NextResponse.json({ error: "Niet gevonden" }, { status: 404, headers: NO_STORE });
    // Een concepteditie alleen voor beheer, net als op de ledenpagina.
    const { data: part } = await admin
      .from("omnium_edition_events")
      .select("omnium_editions!inner(published_at)")
      .eq("id", partId)
      .maybeSingle();
    const edition = (part as { omnium_editions: { published_at: string | null } | Array<{ published_at: string | null }> } | null)?.omnium_editions;
    const published = !!(Array.isArray(edition) ? edition[0] : edition)?.published_at;
    if (!published && !(await getCurrentUserAccess(supabase)).has("omnium.manage")) {
      return NextResponse.json({ error: "Niet gevonden" }, { status: 404, headers: NO_STORE });
    }
    const live = await loadChampionshipLive(admin, partId);
    if (live.status !== "ok") return NextResponse.json(live, { headers: NO_STORE });
    const zwiftIds = live.pens.flatMap((pen) => pen.rows.map((row) => row.zwiftId));
    const { data: profiles } = zwiftIds.length
      ? await admin.from("profiles").select("id, zwift_id").in("zwift_id", zwiftIds)
      : { data: [] };
    const profileOf = new Map(((profiles ?? []) as Array<{ id: string; zwift_id: string }>).map((p) => [p.zwift_id.trim(), p.id]));
    return NextResponse.json(
      {
        ...live,
        pens: live.pens.map((pen) => ({
          ...pen,
          rows: pen.rows.map((row) => ({ ...row, profileId: profileOf.get(row.zwiftId) ?? null })),
        })),
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Ophalen mislukt." }, { status: 502, headers: NO_STORE });
  }
}
