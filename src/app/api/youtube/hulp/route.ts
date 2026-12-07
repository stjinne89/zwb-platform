import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { helperPlan, recordHelperReport } from "@/lib/youtube-live/helper";

// Terugmelding van de stream-hulp (livestreams, fase 3, 0340): de stand van OBS,
// bij het starten, bij elke verandering en elke tien minuten. Zonder sessie;
// de handtekening met het geheim uit de koppelcode is het bewijs. Het antwoord
// bevat de streams waarvoor de hulp OBS vanzelf start (0386).

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const admin = createAdminClient();
  const profileId = await recordHelperReport(admin, body).catch(() => null);
  // Geen onderscheid tussen onbekend kanaal en foute handtekening.
  if (!profileId) return NextResponse.json({ ok: false }, { status: 403 });
  const plan = await helperPlan(admin, profileId).catch(() => []);
  return NextResponse.json({ ok: true, plan });
}
