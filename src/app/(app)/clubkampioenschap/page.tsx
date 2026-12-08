import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { beloftePerPen, WOMEN_PEN } from "@/lib/omnium/development";
import { frozenDevelopment, loadDevelopment } from "@/lib/omnium/development-data";
import { OwnPowerForm } from "./_components/own-power-form";
import { LiveStandings } from "./_components/live-standings";
import { getRequestAccess } from "@/lib/auth/request";
import { moduleName } from "@/lib/club";
import { EmptyState, PageHeader, SectionHeader } from "@/components/app-ui";
import { MemberLink } from "@/components/member-link";
import { seasonLeagues } from "@/lib/omnium/kinds";
import {
  championshipPens,
  pickEdition,
  type ChampionshipEntrant,
  type ChampionshipPart,
  type ChampionshipResult,
  type ChampionshipStanding,
  type PenView,
} from "@/lib/omnium/championship";
import type { Discipline, ResultStatus } from "@/lib/omnium/scoring";

export const dynamic = "force-dynamic";

type RiderJoin = { display_name: string; zwift_id: string | null } | Array<{ display_name: string; zwift_id: string | null }> | null;

type PartRow = {
  id: string;
  discipline: Discipline;
  title: string;
  starts_at: string;
  duration_minutes: number | null;
  route_name: string | null;
  world: string | null;
  distance_km: number | string | null;
  laps: number | null;
  sprint_count: number | null;
  results_state: string;
};

const TIME = new Intl.DateTimeFormat("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
const DATE = new Intl.DateTimeFormat("nl-NL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Amsterdam",
});

const STATUS_LABEL: Record<ResultStatus, string> = { finished: "", dnf: "DNF", dns: "DNS", dsq: "DSQ" };

function rider(join: RiderJoin) {
  const row = Array.isArray(join) ? join[0] : join;
  return { name: row?.display_name ?? "Onbekend", zwiftId: row?.zwift_id ?? null };
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function partFacts(part: PartRow): string {
  const facts = [
    TIME.format(new Date(part.starts_at)),
    part.route_name ? (part.world ? `${part.route_name} (${part.world})` : part.route_name) : null,
    part.distance_km != null ? `${num(part.distance_km).toLocaleString("nl-NL")} km` : null,
    part.laps ? `${part.laps} ${part.laps === 1 ? "ronde" : "ronden"}` : null,
    part.discipline === "crit" && part.sprint_count ? `${part.sprint_count} tussensprints` : null,
  ];
  return facts.filter(Boolean).join(" · ");
}

export default async function ClubkampioenschapPage() {
  const supabase = await createClient();
  const access = await getRequestAccess();
  if (!access.user) redirect("/login");
  const title = await moduleName("clubkampioenschap");

  const { data: season } = await supabase
    .from("omnium_seasons")
    .select("id, name, kind, leagues, rules_md")
    .eq("kind", "clubkampioenschap")
    .order("is_current", { ascending: false })
    .order("slug", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: editionRows } = season
    ? await supabase
        .from("omnium_editions")
        .select("id, title, subtitle, starts_at, published_at")
        .eq("season_id", season.id)
        .order("starts_at")
    : { data: null };
  const edition = pickEdition(
    (editionRows ?? []).map((row) => ({ ...row, startsAt: row.starts_at as string })),
  );

  if (!season || !edition) {
    return (
      <div className="space-y-6">
        <PageHeader title={title} />
        <EmptyState>Er staat nog geen {title.toLowerCase()} gepland.</EmptyState>
      </div>
    );
  }

  const { data: partData } = await supabase
    .from("omnium_edition_events")
    .select("id, discipline, title, starts_at, duration_minutes, route_name, world, distance_km, laps, sprint_count, results_state")
    .eq("edition_id", edition.id)
    .neq("discipline", "recon")
    .order("order_index");
  const partRows = (partData ?? []) as unknown as PartRow[];
  const partIds = partRows.length ? partRows.map((part) => part.id) : ["00000000-0000-0000-0000-000000000000"];

  const [entrantsResult, resultsResult, standingsResult] = await Promise.all([
    supabase
      .from("omnium_entrants")
      .select("edition_event_id, rider_id, league, omnium_riders(display_name, zwift_id)")
      .in("edition_event_id", partIds),
    supabase
      .from("omnium_results")
      .select("edition_event_id, rider_id, league, status, position, points, time_text, omnium_riders(display_name, zwift_id)")
      .eq("edition_id", edition.id),
    supabase
      .from("omnium_edition_standings")
      .select(
        "rider_id, league, prologue_points, scratch_points, sprint_points, crit_points, total_points, rank, rank_shared, is_provisional, omnium_riders(display_name, zwift_id)",
      )
      .eq("edition_id", edition.id),
  ]);

  const parts: ChampionshipPart[] = partRows.map((part) => ({ id: part.id, discipline: part.discipline, title: part.title }));
  const entrants: ChampionshipEntrant[] = (entrantsResult.data ?? []).map((row) => ({
    partId: row.edition_event_id as string,
    riderId: row.rider_id as string,
    league: (row.league as string | null) ?? null,
    ...rider(row.omnium_riders as RiderJoin),
  }));
  const results: ChampionshipResult[] = (resultsResult.data ?? []).map((row) => ({
    partId: row.edition_event_id as string,
    riderId: row.rider_id as string,
    league: row.league as string,
    status: row.status as ResultStatus,
    position: (row.position as number | null) ?? null,
    points: num(row.points),
    timeText: (row.time_text as string | null) ?? null,
    ...rider(row.omnium_riders as RiderJoin),
  }));
  const standings: ChampionshipStanding[] = (standingsResult.data ?? []).map((row) => ({
    riderId: row.rider_id as string,
    league: row.league as string,
    rank: row.rank as number,
    rankShared: Boolean(row.rank_shared),
    provisional: Boolean(row.is_provisional),
    points: {
      prologue: num(row.prologue_points),
      scratch: num(row.scratch_points),
      sprint: num(row.sprint_points),
      crit: num(row.crit_points),
    },
    total: num(row.total_points),
    ...rider(row.omnium_riders as RiderJoin),
  }));

  // Elke naam linkt naar het ledenprofiel, via het Zwift-ID.
  const zwiftIds = [
    ...new Set([...entrants, ...results, ...standings].map((row) => row.zwiftId).filter((id): id is string => !!id)),
  ];
  const { data: profileRows } = zwiftIds.length
    ? await supabase.from("profiles").select("id, zwift_id").in("zwift_id", zwiftIds)
    : { data: null };
  const profileByZwift = new Map(
    ((profileRows ?? []) as Array<{ id: string; zwift_id: string | null }>)
      .filter((row) => row.zwift_id)
      .map((row) => [row.zwift_id!.trim(), row.id]),
  );
  const profileOf = (zwiftId: string | null) => (zwiftId ? profileByZwift.get(zwiftId) ?? null : null);

  const pens = championshipPens({ leagues: seasonLeagues(season), parts, entrants, results, standings });

  // Development (0389): leden zien alleen het vastgezette oordeel, niet de
  // wattages; die leest de server met de service-role.
  const admin = createAdminClient();
  const [developmentRows, development, ownProfile] = await Promise.all([
    loadDevelopment(admin, season.id as string),
    frozenDevelopment(admin, season.id as string),
    supabase.from("profiles").select("zwift_id").eq("id", access.user.id).maybeSingle(),
  ]);
  const developmentFrozen = developmentRows.some((row) => row.frozenAt);
  const isDev = (zwiftId: string | null) => (zwiftId ? development.has(zwiftId) : false);
  const belofte = beloftePerPen(standings, (zwiftId) => development.has(zwiftId));
  const ownZwiftId = (ownProfile.data?.zwift_id as string | null)?.trim() ?? null;
  const ownRow = ownZwiftId ? developmentRows.find((row) => row.zwiftId === ownZwiftId) ?? null : null;
  const ownLeague = ownRow?.league ?? entrants.find((row) => row.zwiftId === ownZwiftId)?.league ?? null;
  const canReport = !!ownZwiftId && !developmentFrozen && ownLeague !== WOMEN_PEN;
  const provisional = standings.some((row) => row.provisional) || partRows.some((part) => part.results_state !== "final");
  const hasStandings = standings.length > 0;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={season.name as string}
        title={edition.title as string}
        description={DATE.format(new Date(edition.startsAt))}
        actions={
          season.rules_md ? (
            <Link href="#reglement" className="text-sm font-medium underline">
              Reglement
            </Link>
          ) : undefined
        }
      />

      {!edition.published_at && <EmptyState>Concept: alleen zichtbaar voor beheer.</EmptyState>}

      <section>
        <SectionHeader title="Programma" />
        <ol className="grid gap-3 sm:grid-cols-2">
          {partRows.map((part) => (
            <li key={part.id} className="rounded-lg border bg-card p-4">
              <p className="font-semibold">{part.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{partFacts(part)}</p>
            </li>
          ))}
        </ol>
      </section>

      <LiveStandings
        parts={partRows
          .filter((part) => part.discipline === "scratch" || part.discipline === "crit")
          .map((part) => ({ id: part.id, startsAt: part.starts_at, durationMinutes: part.duration_minutes }))}
        leagues={seasonLeagues(season)}
      />

      <section>
        <SectionHeader title={hasStandings ? (provisional ? "Tussenstand" : "Eindstand") : "Startlijst"} />
        {pens.length === 0 ? (
          <EmptyState>Nog geen inschrijvingen.</EmptyState>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {pens.map((pen) => (
              <PenCard
                key={pen.league}
                pen={pen}
                parts={parts}
                showStandings={hasStandings}
                profileOf={profileOf}
                isDev={isDev}
                belofteId={belofte.get(pen.league)?.riderId ?? null}
              />
            ))}
          </div>
        )}
      </section>

      {results.length > 0 && (
        <section>
          <SectionHeader title="Uitslag per onderdeel" />
          <div className="space-y-3">
            {pens.map((pen) => (
              <details key={pen.league} className="rounded-lg border bg-card">
                <summary className="cursor-pointer px-4 py-3 font-semibold">Pen {pen.league}</summary>
                <div className="grid gap-4 border-t p-4 md:grid-cols-2">
                  {pen.results.map(({ part, rows }) => (
                    <div key={part.id}>
                      <h3 className="mb-2 text-sm font-semibold">{part.title}</h3>
                      {rows.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Nog geen uitslag.</p>
                      ) : (
                        <table className="w-full text-sm">
                          <tbody className="divide-y">
                            {rows.map((row) => (
                              <tr key={row.riderId}>
                                <td className="w-10 py-1.5 tabular-nums text-muted-foreground">
                                  {row.status === "finished" ? row.position : STATUS_LABEL[row.status]}
                                </td>
                                <td className="py-1.5">
                                  <MemberLink id={profileOf(row.zwiftId)}>{row.name}</MemberLink>
                                </td>
                                <td className="py-1.5 text-right tabular-nums text-muted-foreground">{row.timeText}</td>
                                <td className="w-12 py-1.5 text-right font-medium tabular-nums">{row.points}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>
      )}

      {canReport && (
        <section>
          <SectionHeader title="Jouw zFTP en zMAP" />
          <div className="rounded-lg border bg-card p-4">
            <OwnPowerForm seasonId={season.id as string} zftp={ownRow?.selfZftpWkg ?? null} zmap={ownRow?.selfZmapWkg ?? null} />
          </div>
        </section>
      )}

      {season.rules_md && (
        <section id="reglement">
          <SectionHeader title="Reglement" />
          <div className="whitespace-pre-line rounded-lg border bg-card p-4 text-sm">{season.rules_md as string}</div>
        </section>
      )}
    </div>
  );
}

function PenCard({
  pen,
  parts,
  showStandings,
  profileOf,
  isDev,
  belofteId,
}: {
  pen: PenView;
  parts: ChampionshipPart[];
  showStandings: boolean;
  profileOf: (zwiftId: string | null) => string | null;
  isDev: (zwiftId: string | null) => boolean;
  belofteId: string | null;
}) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="flex items-baseline justify-between border-b px-4 py-3">
        <h3 className="font-semibold">Pen {pen.league}</h3>
        <span className="text-xs text-muted-foreground tabular-nums">
          {showStandings ? pen.standings.length : pen.startlist.length} renners
        </span>
      </div>
      {showStandings ? (
        pen.standings.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">Nog geen uitslag.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-1.5">#</th>
                  <th className="px-3 py-1.5">Renner</th>
                  {parts.map((part) => (
                    <th key={part.id} className="px-3 py-1.5 text-right">
                      {part.title}
                    </th>
                  ))}
                  <th className="px-3 py-1.5 text-right">Totaal</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pen.standings.map((row) => (
                  <tr key={row.riderId}>
                    <td className="px-3 py-1.5 tabular-nums text-muted-foreground">
                      {row.rank}
                      {row.rankShared && "="}
                    </td>
                    <td className="px-3 py-1.5">
                      <MemberLink id={profileOf(row.zwiftId)}>{row.name}</MemberLink>
                      {row.riderId === belofteId ? (
                        <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">Belofte</span>
                      ) : (
                        isDev(row.zwiftId) && <span className="ml-2 text-xs text-muted-foreground">Dev</span>
                      )}
                    </td>
                    {parts.map((part) => (
                      <td key={part.id} className="px-3 py-1.5 text-right tabular-nums">
                        {row.points[part.discipline] ?? 0}
                      </td>
                    ))}
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : pen.startlist.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">Nog geen inschrijvingen.</p>
      ) : (
        <ul className="divide-y text-sm">
          {pen.startlist.map((entrant) => (
            <li key={entrant.riderId} className="px-4 py-1.5">
              <MemberLink id={profileOf(entrant.zwiftId)}>{entrant.name}</MemberLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
