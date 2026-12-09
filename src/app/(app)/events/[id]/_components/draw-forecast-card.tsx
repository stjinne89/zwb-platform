import { MemberLink } from "@/components/member-link";
import type { DrawTeam } from "@/lib/team-draw/draw";
import type { PreshowForecast } from "@/lib/youtube-live/preshow";

// Verwachte uitslag van een onderlinge wedstrijd (0387), op de racepagina.
// Vóór de loting alleen de volgorde van de selectie; daarna per renner zijn
// team en in de kop de stand, zodat te zien is of de loting eerlijk uitpakt.

const BAR: Record<DrawTeam, string> = { a: "#1f6068", b: "#b8873d" };

export function DrawForecastCard({
  forecast,
  teamA,
  teamB,
  drawn,
  noProfile = [],
}: {
  forecast: PreshowForecast;
  teamA: string;
  teamB: string;
  drawn: boolean;
  /** Sleutels van rosterregels zonder account: naam zonder profiellink. */
  noProfile?: string[];
}) {
  const name: Record<DrawTeam, string> = { a: teamA, b: teamB };
  return (
    <section className="space-y-3">
      <h2 className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        Verwachte uitslag
        {drawn && (
          <span
            className="inline-flex items-center gap-1.5 tabular-nums normal-case tracking-normal text-foreground"
            aria-label={`${teamA} ${forecast.points.a}, ${teamB} ${forecast.points.b}`}
          >
            <span aria-hidden className="inline-block size-2" style={{ background: BAR.a }} />
            {forecast.points.a}–{forecast.points.b}
            <span aria-hidden className="inline-block size-2" style={{ background: BAR.b }} />
          </span>
        )}
      </h2>
      <ol className="divide-y rounded-lg border bg-card">
        {forecast.rows.map((row) => (
          <li
            key={row.key}
            className="flex items-center gap-3 px-3 py-2 text-sm"
            style={row.team ? { boxShadow: `inset 3px 0 0 ${BAR[row.team]}` } : undefined}
          >
            <span className="w-5 text-right tabular-nums text-muted-foreground">{row.place}</span>
            <MemberLink id={noProfile.includes(row.key) ? null : row.key} className="min-w-0 flex-1 truncate">
              {row.name}
            </MemberLink>
            {row.team && <span className="hidden truncate text-muted-foreground sm:inline">{name[row.team]}</span>}
            <span className="w-6 text-right font-medium tabular-nums">{row.points > 0 ? row.points : "–"}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
