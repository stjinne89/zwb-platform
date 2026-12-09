import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BackLink, EmptyState } from "@/components/app-ui";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/auth/session-user";
import { teamNamesFromTitle } from "@/lib/team-draw/draw";
import { canRunDraw, loadDrawAvatars, loadDrawCandidates, loadDrawPower, loadTeamDraw } from "@/lib/team-draw/load";
import { DrawSetup } from "./_components/draw-setup";
import { DrawShow } from "./_components/draw-show";

// Teamloting voor een onderlinge ladderwedstrijd (0387). Wie mag loten kiest de
// renners en start de loting; daarna ziet iedereen de show en de teams.
export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ show?: string }> };

export const metadata: Metadata = { title: "Loting" };

export default async function DrawPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { show } = await searchParams;
  const supabase = await createClient();
  const user = await getSessionUser(supabase);
  if (!user) redirect("/login");

  const admin = createAdminClient();
  const { data: event } = await admin.from("events").select("id, title, created_by").eq("id", id).maybeSingle();
  if (!event) notFound();

  const [draw, canDraw] = await Promise.all([
    loadTeamDraw(admin, id),
    canRunDraw(supabase, (event.created_by as string | null) ?? null),
  ]);
  const title = event.title as string;
  const names = draw ? { a: draw.teamA, b: draw.teamB } : teamNamesFromTitle(title);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <BackLink href={`/events/${id}`} label="Race" />
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Loting · {title}</h1>
      </div>
      {draw?.drawnAt ? (
        <DrawShow
          eventId={id}
          teamA={draw.teamA}
          teamB={draw.teamB}
          riders={draw.riders}
          avatars={await loadDrawAvatars(admin, draw.riders.filter((rider) => !rider.roster).map((rider) => rider.profileId))}
          power={await loadDrawPower(admin, draw.riders)}
          startHidden={show === "1"}
          canReset={canDraw}
        />
      ) : canDraw ? (
        <DrawSetup
          eventId={id}
          teamA={names.a}
          teamB={names.b}
          candidates={await loadDrawCandidates(admin)}
          selected={(draw?.riders ?? []).map((rider) => rider.profileId)}
          manualZmap={Object.fromEntries(
            (draw?.riders ?? []).filter((rider) => rider.manual && rider.zmap != null).map((rider) => [rider.profileId, rider.zmap as number]),
          )}
        />
      ) : (
        <EmptyState>Nog niet geloot.</EmptyState>
      )}
    </div>
  );
}
