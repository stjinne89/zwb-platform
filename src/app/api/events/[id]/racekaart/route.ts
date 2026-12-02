import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUserAccess } from "@/lib/auth/permissions";
import { loadDsRaceCard } from "@/lib/ds/load-card";
import { dsRaceCardFilename } from "@/lib/ds/race-card";
import { createClient } from "@/lib/supabase/server";

// Racekaart voor de Sauce-mod Director Sportif (src/lib/ds/race-card.ts). Voor
// ingelogde leden; het event wordt met hun eigen rechten gelezen. Een ZRL-race
// heeft de route van de eigen subgroep al op het event staan (zrl-route-sync).

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const access = await getCurrentUserAccess(supabase);
  if (!access.user) return new NextResponse("unauthorized", { status: 401 });

  const outcome = await loadDsRaceCard(supabase, id);
  if (outcome.status !== "ok") return new NextResponse(outcome.status === "not-found" ? "not found" : "no zwift route", { status: 404 });

  return new NextResponse(JSON.stringify(outcome.card, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${dsRaceCardFilename(outcome.routeName, outcome.startAt)}"`,
      "cache-control": "private, no-store",
    },
  });
}
