import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MemberLink } from "@/components/member-link";
import { teamSummary, type DrawTeam, type TeamDraw } from "@/lib/team-draw/draw";

const fmt = (zmap: number | null) => (zmap == null ? "–" : zmap.toFixed(2));

/** De geloot teams van een onderlinge wedstrijd (0387), op de racepagina. */
export function DrawTeamsCard({ eventId, draw }: { eventId: string; draw: TeamDraw }) {
  const teams: Array<{ key: DrawTeam; name: string; bar: string }> = [
    { key: "a", name: draw.teamA, bar: "#1f6068" },
    { key: "b", name: draw.teamB, bar: "#b8873d" },
  ];
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Teams</h2>
        <Link
          href={`/events/${eventId}/loting`}
          className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-primary"
        >
          Loting
          <ArrowRight className="size-4" />
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {teams.map((team) => {
          const summary = teamSummary(draw.riders, team.key);
          return (
            <div key={team.key} className="rounded-lg border bg-card" style={{ boxShadow: `inset 0 3px 0 ${team.bar}` }}>
              <h3 className="flex items-baseline justify-between gap-2 border-b px-3 pb-2 pt-3 text-sm font-semibold">
                <span className="truncate">{team.name}</span>
                <span className="text-xs font-normal tabular-nums text-muted-foreground">zMAP {fmt(summary.zmapMean)}</span>
              </h3>
              <ul className="divide-y">
                {summary.riders.map((rider) => (
                  <li key={rider.profileId} className="flex justify-between gap-2 px-3 py-2 text-sm">
                    <MemberLink id={rider.roster ? null : rider.profileId} className="truncate">
                      {rider.name}
                    </MemberLink>
                    <span className="tabular-nums text-muted-foreground">{fmt(rider.zmap)}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
