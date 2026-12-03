// De pop-up "Je ritten via Strava komen niet binnen" (STRAVA_STUB_NOTICE), nu
// vanzelf.
//
// Op 2026-11-19 ging hij eenmalig naar de leden van toen (0343). Wie daarna
// overstapte, zoals Karen op 2026-12-02, kreeg niets: de sync slaagde, alleen
// kwam er niets bruikbaars binnen. De uurlijkse ritten-cron roept dit nu aan
// voor iedereen van wie de ritten via intervals.icu komen. De herkenning is die
// van de trainerslijst (unreadable-rides.ts).

import { fillClub } from "@/lib/club";
import { STRAVA_STUB_NOTICE, stravaStubNoticeBody } from "@/lib/integrations/notices";
import { INTERVALS_RIDE_ID_CEILING } from "@/lib/intervals/ride-id";
import type { createAdminClient } from "@/lib/supabase/admin";
import {
  UNREADABLE_LOOKBACK_DAYS,
  unreadableRideProfiles,
} from "@/lib/training/unreadable-rides";

type Admin = ReturnType<typeof createAdminClient>;

/** Hooguit één keer per zoveel dagen, ook als het lid hem al zag. */
export const STUB_NOTICE_REPEAT_DAYS = 30;

/** Puur: wie krijgt de pop-up, en met welke tekst. */
export function pickStubNotices(
  unreadable: ReadonlyMap<string, number>,
  recentlyNoticed: ReadonlySet<string>,
  withReadableRides: ReadonlySet<string>,
): Array<{ profileId: string; share: "all" | "part" }> {
  return [...unreadable.keys()]
    .filter((profileId) => !recentlyNoticed.has(profileId))
    .map((profileId) => ({
      profileId,
      share: withReadableRides.has(profileId) ? ("part" as const) : ("all" as const),
    }));
}

export async function sendStravaStubNotices(
  admin: Admin,
  profileIds: string[],
  now = new Date(),
): Promise<number> {
  const unreadable = await unreadableRideProfiles(admin, profileIds, now);
  if (unreadable.size === 0) return 0;
  const ids = [...unreadable.keys()];

  const repeatFrom = new Date(now.getTime() - STUB_NOTICE_REPEAT_DAYS * 86400_000).toISOString();
  const lookbackFrom = new Date(now.getTime() - UNREADABLE_LOOKBACK_DAYS * 86400_000).toISOString();
  const [notices, rides] = await Promise.all([
    admin
      .from("integration_notices")
      .select("profile_id")
      .eq("integration", STRAVA_STUB_NOTICE)
      .in("profile_id", ids)
      .gte("created_at", repeatFrom),
    admin
      .from("strava_activities")
      .select("profile_id")
      .in("profile_id", ids)
      .lte("id", INTERVALS_RIDE_ID_CEILING)
      .gte("start_date", lookbackFrom),
  ]);
  // Zonder zicht op eerdere meldingen liever geen dan elk uur een nieuwe.
  if (notices.error) throw new Error(notices.error.message);
  if (rides.error) throw new Error(rides.error.message);

  const picked = pickStubNotices(
    unreadable,
    new Set(((notices.data ?? []) as Array<{ profile_id: string }>).map((row) => row.profile_id)),
    new Set(((rides.data ?? []) as Array<{ profile_id: string }>).map((row) => row.profile_id)),
  );
  if (picked.length === 0) return 0;

  const bodies = {
    all: await fillClub(stravaStubNoticeBody("all")),
    part: await fillClub(stravaStubNoticeBody("part")),
  };
  const { error } = await admin.from("integration_notices").insert(
    picked.map((row) => ({
      profile_id: row.profileId,
      integration: STRAVA_STUB_NOTICE,
      body: bodies[row.share],
    })),
  );
  if (error) throw new Error(error.message);
  return picked.length;
}
