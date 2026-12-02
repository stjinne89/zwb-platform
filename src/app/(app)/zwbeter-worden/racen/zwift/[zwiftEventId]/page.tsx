import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getRequestUser } from "@/lib/auth/request";
import { calendarEventForZwift, loadZwiftLinkRace } from "@/lib/zrl-analysis/load";
import { PersonalRaceView } from "../../_components/personal-race";
import { loadDsRide } from "@/lib/ds/ride-store";
import { getClub } from "@/lib/club";
import { fillClubText } from "@/lib/club-texts";

type PageProps = { params: Promise<{ zwiftEventId: string }> };

export const dynamic = "force-dynamic";
// De eerste keer haalt de app de race bij Zwift: eerst event en uitslag, de
// segmenten pas als het lid meereed.
export const maxDuration = 30;

export async function generateMetadata(): Promise<Metadata> {
  return { title: fillClubText("{beter} racen", (await getClub()).texts) };
}

/** Een Zwift-race buiten de kalender, via een geplakte link. */
export default async function ZwiftRacePage({ params }: PageProps) {
  const { zwiftEventId } = await params;
  const user = await getRequestUser();
  if (!user) redirect("/login");
  // Staat de race in de kalender, dan hoort de analyse daar (ZRL met de ploeg).
  const calendarId = await calendarEventForZwift(zwiftEventId);
  if (calendarId) redirect(`/zwbeter-worden/racen/${calendarId}`);
  const supabase = await createClient();
  const outcome = await loadZwiftLinkRace(zwiftEventId, user, supabase);
  if (outcome.status === "not-found") notFound();
  const dsRide = outcome.status === "ok" ? await loadDsRide(supabase, user.id, outcome.zwiftEventId) : null;
  return <PersonalRaceView outcome={outcome} dsRide={dsRide} />;
}
