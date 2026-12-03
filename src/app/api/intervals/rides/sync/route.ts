import { NextResponse, type NextRequest } from "next/server";
import { checkCronSecret } from "@/lib/cron/auth";
import {
  loadIntervalsRideConnections,
  sendDueVisitReminders,
  syncIntervalsRidesForProfile,
  type RideSyncResult,
} from "@/lib/intervals/ride-sync";
import { sendStravaStubNotices } from "@/lib/intervals/stub-notices";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshDuePowerProfiles, type PowerRefreshResult } from "@/lib/teams/power-refresh";

// Haalt ritten op bij intervals.icu voor leden zonder Strava-koppeling
// (migratie 0198, lib/intervals/ride-sync.ts). Per run hooguit `limit` leden, wie
// het langst niet aan de beurt was eerst. Idempotent.
//
// Met de tijd die over is ook de powerprofielen van alle gekoppelde leden die aan
// de beurt zijn (lib/teams/power-refresh.ts, sinds 2026-11-23).
//
// Daarna de pop-up voor wie alleen Strava-stubs binnenkrijgt
// (lib/intervals/stub-notices.ts, sinds 2026-12-03).
//
// Bearer-token via INTERVALS_RIDES_SYNC_SECRET. Draait elk uur op cron-job.org,
// niet als Netlify scheduled function (zie docs/runbook.md sectie 8).

export const maxDuration = 30;

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;
/** Na deze tijd begint de run aan geen nieuw lid meer. */
const BUDGET_MS = 8_000;
/** Tot hier begint de run aan een nieuw powerprofiel; één kost hooguit 15 s. */
const POWER_UNTIL_MS = 15_000;

export async function POST(request: NextRequest) {
  const auth = checkCronSecret(request, "INTERVALS_RIDES_SYNC_SECRET");
  if (!auth.ok) return new NextResponse(auth.message, { status: 403 });

  const limitParam = Number(request.nextUrl.searchParams.get("limit"));
  const limit =
    Number.isFinite(limitParam) && limitParam > 0
      ? Math.min(Math.floor(limitParam), MAX_LIMIT)
      : DEFAULT_LIMIT;

  let admin;
  try {
    admin = createAdminClient();
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "admin client onbeschikbaar" },
      { status: 500 },
    );
  }

  let connections;
  try {
    connections = await loadIntervalsRideConnections(admin);
  } catch (err) {
    const message = err instanceof Error ? err.message : "koppelingen lezen faalde";
    const noMigration = /rides_backfilled_at|last_ride_sync_error/.test(message);
    return NextResponse.json(
      { ok: false, error: noMigration ? "migratie 0198 ontbreekt" : message },
      { status: 500 },
    );
  }

  const started = Date.now();
  const results: RideSyncResult[] = [];
  for (const connection of connections.slice(0, limit)) {
    if (Date.now() - started > BUDGET_MS) break;
    results.push(await syncIntervalsRidesForProfile(admin, connection));
  }

  const reminded = await sendDueVisitReminders(admin, connections).catch(() => 0);
  const stubNotices = await sendStravaStubNotices(
    admin,
    connections.map((row) => row.profile_id),
  ).catch(() => null);

  // Een fout hier raakt de ritten niet; hij staat alleen in het antwoord.
  let powerProfiles: PowerRefreshResult | { error: string };
  try {
    powerProfiles = await refreshDuePowerProfiles(admin, started + POWER_UNTIL_MS);
  } catch (err) {
    powerProfiles = { error: err instanceof Error ? err.message : "powerprofielen verversen faalde" };
  }

  return NextResponse.json({
    ok: results.every((row) => !row.error),
    members: connections.length,
    reminded,
    stubNotices,
    powerProfiles,
    processed: results.length,
    stored: results.reduce((sum, row) => sum + row.stored, 0),
    removed: results.reduce((sum, row) => sum + row.removed, 0),
    duplicates: results.reduce((sum, row) => sum + row.duplicates, 0),
    errors: results.filter((row) => row.error).length,
    // Geen profiel-id's in het antwoord: dat staat in de job-historie van de
    // cron-dienst.
    results: results.map((row) => ({
      fetched: row.fetched,
      stored: row.stored,
      duplicates: row.duplicates,
      removed: row.removed,
      tracks: row.tracks,
      error: row.error,
    })),
  });
}

export const GET = POST;
