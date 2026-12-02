import { NextResponse, type NextRequest } from "next/server";
import { checkCronSecret } from "@/lib/cron/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { runMeetcheck } from "@/lib/meetcheck/server";

// Meetcheck (0381): rekent voor elk goedgekeurd lid uit of een meting opvalt,
// bewaart de signalen en zet bij een nieuw signaal een pop-up. Het antwoord
// bevat alleen aantallen. Bearer-token via MEETCHECK_SECRET; dagelijks op
// cron-job.org (docs/runbook.md).

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const auth = checkCronSecret(request, "MEETCHECK_SECRET");
  if (!auth.ok) return new NextResponse(auth.message, { status: 403 });

  try {
    const result = await runMeetcheck(createAdminClient());
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "meetcheck mislukt" },
      { status: 500 },
    );
  }
}
