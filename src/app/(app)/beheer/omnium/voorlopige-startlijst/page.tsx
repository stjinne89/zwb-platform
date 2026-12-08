import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { BackLink, PageHeader } from "@/components/app-ui";
import { ModuleName } from "@/components/club-texts-provider";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRequestAccess } from "@/lib/auth/request";
import { CLUB_CHAMPIONSHIP_LEAGUES, seasonLeagues } from "@/lib/omnium/kinds";
import { loadDevelopment, seasonEntrants, wtrlValues } from "@/lib/omnium/development-data";
import type { DevRow } from "@/lib/omnium/development";
import { provisionalStartlist, type ProvisionalMember } from "@/lib/omnium/provisional-startlist";
import { loadRiderMetrics, refreshRiderMetrics } from "@/lib/race-briefing/metrics";
import { bestPower } from "@/lib/teams/zrl-ranking";
import { wtrlCategory } from "@/lib/teams/wtrl-roster";
import { StartlistTable } from "./startlist-table";

// Voorlopige startlijst van het clubkampioenschap (2026-12-08): alle leden met
// een Zwift-ID en de rosternamen zonder account over de pens, met wie voor Belofte in aanmerking komt. Opgezet
// als de ZRL-teamindeling. Categorie, ZRS en vermogen uit de cache
// zwift_rider_metrics; wat ontbreekt of ouder is dan een dag haalt de pagina na
// het antwoord op (zoals de Club Ladder). WTRL: de categorie volgens de
// WTRL-tabel uit de laatste plak. Beheer kan de pen met de hand kiezen (0390).

export const dynamic = "force-dynamic";

const METRICS_REFRESH_BUDGET_MS = 20_000;

const numberOrNull = (value: number | string | null | undefined) => {
  const n = Number(value ?? NaN);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export default async function VoorlopigeStartlijstPage({ searchParams }: { searchParams: Promise<{ seizoen?: string }> }) {
  const access = await getRequestAccess();
  if (!access.user) redirect("/login");
  if (!access.has("omnium.manage")) redirect("/dashboard");

  const admin = createAdminClient();
  const { seizoen } = await searchParams;
  const { data: seasonRows } = await admin
    .from("omnium_seasons")
    .select("id, slug, name, is_current, kind, leagues")
    .eq("kind", "clubkampioenschap")
    .order("slug", { ascending: false });
  const seasons = seasonRows ?? [];
  const season = seasons.find((row) => row.slug === seizoen) ?? seasons.find((row) => row.is_current) ?? seasons[0] ?? null;
  const leagues = season ? seasonLeagues(season) : CLUB_CHAMPIONSHIP_LEAGUES;

  const { data: profileRows } = await admin
    .from("profiles")
    .select("id, display_name, zwift_id, sex, is_test")
    .eq("is_approved", true)
    .not("zwift_id", "is", null);
  type ProfileRow = { id: string; display_name: string | null; zwift_id: string | null; sex: string | null; is_test: boolean | null };
  const members = ((profileRows ?? []) as ProfileRow[])
    .filter((row) => !row.is_test)
    .map((row) => ({ ...row, zwift_id: row.zwift_id?.trim() ?? "" }))
    .filter((row) => /^\d+$/.test(row.zwift_id));

  // Rosternamen zonder account doen ook mee (eigenaar: "Ook rosternamen"), één
  // keer per Zwift-ID en niet als die Zwift-ID al bij een lid hoort.
  const { data: rosterRows } = await admin
    .from("roster_entries")
    .select("id, name, zwift_id")
    .is("claimed_by", null)
    .not("zwift_id", "is", null)
    .order("name");
  const memberIds = new Set(members.map((row) => row.zwift_id));
  const roster = new Map<string, { id: string; name: string; zwift_id: string }>();
  for (const row of (rosterRows ?? []) as Array<{ id: string; name: string; zwift_id: string | null }>) {
    const zwiftId = row.zwift_id?.trim() ?? "";
    if (!/^\d+$/.test(zwiftId) || memberIds.has(zwiftId) || roster.has(zwiftId)) continue;
    roster.set(zwiftId, { id: row.id, name: row.name, zwift_id: zwiftId });
  }

  const zwiftIds = [...members.map((row) => row.zwift_id), ...roster.keys()];
  const numericIds = zwiftIds.map(Number);
  const [metrics, intervalsResult, wtrl, development, entrants, overrideResult] = await Promise.all([
    loadRiderMetrics(numericIds),
    members.length
      ? admin
          .from("rider_power_profiles")
          .select("profile_id, wkg_1m, wkg_5m, wkg_20m")
          .in("profile_id", members.map((row) => row.id))
      : Promise.resolve({ data: [] }),
    wtrlValues(admin, zwiftIds),
    season ? loadDevelopment(admin, season.id as string) : Promise.resolve([] as DevRow[]),
    season ? seasonEntrants(admin, season.id as string) : Promise.resolve(new Map<string, { league: string | null }>()),
    season
      ? admin.from("omnium_provisional_pens").select("zwift_id, league").eq("season_id", season.id as string)
      : Promise.resolve({ data: [] }),
  ]);
  const overrideOf = new Map(
    ((overrideResult.data ?? []) as Array<{ zwift_id: string; league: string }>).map((row) => [row.zwift_id, row.league]),
  );
  after(() => refreshRiderMetrics(numericIds, metrics, { budgetMs: METRICS_REFRESH_BUDGET_MS }));

  const intervalsOf = new Map(
    ((intervalsResult.data ?? []) as Array<{
      profile_id: string;
      wkg_1m: number | string | null;
      wkg_5m: number | string | null;
      wkg_20m: number | string | null;
    }>).map((row) => [
      row.profile_id,
      { m1: numberOrNull(row.wkg_1m), m5: numberOrNull(row.wkg_5m), m20: numberOrNull(row.wkg_20m) },
    ]),
  );
  const devOf = new Map(development.map((row) => [row.zwiftId, row]));

  const rider = (base: { key: string; name: string; profileId: string | null; zwiftId: string; sex: string | null }): ProvisionalMember => {
    const metric = metrics.get(Number(base.zwiftId));
    const best = bestPower(metric?.power ?? null, base.profileId ? intervalsOf.get(base.profileId) : null);
    const wtrlRow = wtrl.get(base.zwiftId) ?? null;
    return {
      ...base,
      power: best?.power ?? null,
      powerSource: best?.source,
      wtrl: wtrlRow,
      zrs: metric?.racingScore ?? null,
      zwiftCategory: metric?.zwiftCategory ?? null,
      wtrlCategory: wtrlRow
        ? wtrlCategory({ zftpW: wtrlRow.zftpW ?? null, zftpWkg: wtrlRow.zftpWkg, zmapWkg: wtrlRow.zmapWkg }, false)
        : null,
      override: overrideOf.get(base.zwiftId) ?? null,
      development: devOf.get(base.zwiftId) ?? null,
    };
  };
  const input: ProvisionalMember[] = [
    ...members.map((member) =>
      rider({ key: member.id, name: member.display_name ?? "Onbekend", profileId: member.id, zwiftId: member.zwift_id, sex: member.sex }),
    ),
    // Rosternamen: geen profiel, dus geen geslacht en geen intervals.icu.
    ...[...roster.values()].map((entry) =>
      rider({ key: entry.id, name: entry.name, profileId: null, zwiftId: entry.zwift_id, sex: null }),
    ),
  ];
  const startlist = entrants.size ? new Map([...entrants].map(([id, entry]) => [id, entry.league])) : null;
  const blocks = provisionalStartlist(input, leagues, startlist);
  const inPens = blocks.filter((block) => block.pen);
  const total = inPens.reduce((sum, block) => sum + block.riders.length, 0);
  const editable = season != null && startlist == null;
  const devTotal = inPens.reduce((sum, block) => sum + block.riders.filter((r) => r.dev === true).length, 0);

  return (
    <div className="space-y-6">
      <BackLink href="/beheer/omnium" label="Omnium" />
      <PageHeader eyebrow={<ModuleName module="clubkampioenschap" />} title="Voorlopige startlijst" />

      {seasons.length > 1 && (
        <nav className="flex flex-wrap gap-2">
          {seasons.map((row) => (
            <Link
              key={row.id as string}
              href={`/beheer/omnium/voorlopige-startlijst?seizoen=${row.slug as string}`}
              className={row.id === season?.id ? "rounded border border-primary px-3 py-1.5 text-sm" : "rounded border px-3 py-1.5 text-sm text-muted-foreground"}
            >
              {row.name as string}
            </Link>
          ))}
        </nav>
      )}

      <section className="space-y-3 rounded-lg border bg-card p-4">
        <header className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-xl font-semibold">{startlist ? "Startlijst" : "Alle leden"}</h2>
          <p className="text-sm tabular-nums text-muted-foreground">
            {total} renners · {devTotal} Dev
          </p>
        </header>
        <ul className="flex flex-wrap gap-2 text-sm">
          {inPens.map((block) => (
            <li key={block.name} className="rounded-md border px-2.5 py-1 tabular-nums">
              <span className="font-medium">{block.name}</span> {block.riders.length}
            </li>
          ))}
        </ul>

        <StartlistTable blocks={blocks} editable={editable} seasonId={(season?.id as string | undefined) ?? null} leagues={leagues} />
      </section>
    </div>
  );
}
