import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { BackLink, PageHeader } from "@/components/app-ui";
import { MemberLink } from "@/components/member-link";
import { ModuleName } from "@/components/club-texts-provider";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRequestAccess } from "@/lib/auth/request";
import { CLUB_CHAMPIONSHIP_LEAGUES, seasonLeagues } from "@/lib/omnium/kinds";
import { loadDevelopment, seasonEntrants, wtrlValues } from "@/lib/omnium/development-data";
import { DEV_SOURCE_LABEL, type DevRow } from "@/lib/omnium/development";
import {
  provisionalStartlist,
  type ProvisionalMember,
  type ProvisionalRider,
} from "@/lib/omnium/provisional-startlist";
import { loadRiderMetrics, refreshRiderMetrics } from "@/lib/race-briefing/metrics";
import { bestPower, zValueSourceLabel, type LimitStatus, type ZValue } from "@/lib/teams/zrl-ranking";
import { wtrlCategory } from "@/lib/teams/wtrl-roster";
import { cn } from "@/lib/utils";
import { PenSelect } from "./pen-select";

// Voorlopige startlijst van het clubkampioenschap (2026-12-08): alle leden met
// een Zwift-ID over de pens, met wie voor Belofte in aanmerking komt. Opgezet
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

function wkg(value: number | null | undefined) {
  return value == null ? "-" : value.toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const DEV_TEXT: Record<LimitStatus, { mark: string; className: string; title: string }> = {
  ok: { mark: "✓", className: "text-emerald-600 dark:text-emerald-400", title: "Dev" },
  near: { mark: "~", className: "text-amber-700 dark:text-amber-400", title: "Krap" },
  over: { mark: "✗", className: "text-muted-foreground", title: "Geen Dev" },
};

function devTitle(rider: ProvisionalRider) {
  if (!rider.devStatus) return "Onbekend";
  const source = rider.devSource === "estimate" ? "geschat" : rider.devSource ? DEV_SOURCE_LABEL[rider.devSource] : "";
  return source ? `${DEV_TEXT[rider.devStatus].title} · ${source}` : DEV_TEXT[rider.devStatus].title;
}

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

  const zwiftIds = members.map((row) => row.zwift_id);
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
      ? admin.from("omnium_provisional_pens").select("profile_id, league").eq("season_id", season.id as string)
      : Promise.resolve({ data: [] }),
  ]);
  const overrideOf = new Map(
    ((overrideResult.data ?? []) as Array<{ profile_id: string; league: string }>).map((row) => [row.profile_id, row.league]),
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

  const input: ProvisionalMember[] = members.map((member) => {
    const metric = metrics.get(Number(member.zwift_id));
    const best = bestPower(metric?.power ?? null, intervalsOf.get(member.id));
    const wtrlRow = wtrl.get(member.zwift_id) ?? null;
    return {
      key: member.id,
      name: member.display_name ?? "Onbekend",
      profileId: member.id,
      power: best?.power ?? null,
      powerSource: best?.source,
      wtrl: wtrlRow,
      zrs: metric?.racingScore ?? null,
      zwiftId: member.zwift_id,
      sex: member.sex,
      zwiftCategory: metric?.zwiftCategory ?? null,
      wtrlCategory: wtrlRow
        ? wtrlCategory({ zftpW: wtrlRow.zftpW ?? null, zftpWkg: wtrlRow.zftpWkg, zmapWkg: wtrlRow.zmapWkg }, false)
        : null,
      override: overrideOf.get(member.id) ?? null,
      development: devOf.get(member.zwift_id) ?? null,
    };
  });
  const startlist = entrants.size ? new Map([...entrants].map(([id, entry]) => [id, entry.league])) : null;
  const blocks = provisionalStartlist(input, leagues, startlist);
  const inPens = blocks.filter((block) => block.pen);
  const total = inPens.reduce((sum, block) => sum + block.riders.length, 0);
  const editable = season != null && startlist == null;
  const devTotal = inPens.reduce((sum, block) => sum + block.riders.filter((r) => r.devStatus === "ok").length, 0);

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

        <table className="w-full text-xs tabular-nums sm:text-sm">
          <thead className="text-muted-foreground">
            <tr className="border-b">
              <th className="py-1 pr-2 text-left font-medium">Renner</th>
              <th className="px-[3px] py-1 text-center font-medium sm:px-2">Zwift</th>
              <th className="px-[3px] py-1 text-center font-medium sm:px-2">WTRL</th>
              <th className="px-[3px] py-1 text-right font-medium sm:px-2">ZRS</th>
              <th className="px-[3px] py-1 text-right font-medium sm:px-2">zFTP</th>
              <th className="px-[3px] py-1 text-right font-medium sm:px-2">zMAP</th>
              <th className="py-1 pl-1 text-center font-medium sm:pl-2">Dev</th>
            </tr>
          </thead>
          {blocks.map((block) => {
            const dev = block.riders.filter((rider) => rider.devStatus === "ok").length;
            return (
              <tbody key={block.name}>
                <tr className="border-t-2 border-foreground/40">
                  <th colSpan={7} className="py-1.5 text-left">
                    <span className="font-semibold">{block.pen ? `Pen ${block.name}` : block.name}</span>
                    <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">{block.riders.length}</span>
                    {block.pen && dev > 0 && (
                      <span className="ml-2 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {dev} Dev
                      </span>
                    )}
                  </th>
                </tr>
                {block.riders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-1 text-muted-foreground">
                      -
                    </td>
                  </tr>
                )}
                {block.riders.map((rider, index) => (
                  <tr key={rider.key} className={cn("border-b last:border-0", !block.pen && "text-muted-foreground")}>
                    <td className="w-full max-w-0 truncate py-1 pr-2">
                      {block.pen && (
                        <span className="mr-1 inline-block w-4 text-right text-muted-foreground sm:mr-1.5 sm:w-5">{index + 1}</span>
                      )}
                      {editable && season && rider.profileId && (
                        <PenSelect
                          seasonId={season.id as string}
                          profileId={rider.profileId}
                          name={rider.name}
                          leagues={leagues}
                          autoPen={rider.autoPen}
                          override={rider.override}
                        />
                      )}
                      <MemberLink id={rider.profileId} className="font-medium">
                        {rider.name}
                      </MemberLink>
                    </td>
                    <td className="px-[3px] py-1 text-center sm:px-2">{rider.zwiftCategory ?? "-"}</td>
                    <td
                      className={cn(
                        "px-[3px] py-1 text-center italic sm:px-2",
                        rider.wtrlCategory && rider.zwiftCategory && rider.wtrlCategory !== rider.zwiftCategory.replace("+", "")
                          ? "font-semibold text-amber-700 dark:text-amber-400"
                          : "text-muted-foreground",
                      )}
                    >
                      {rider.wtrlCategory ?? "-"}
                    </td>
                    <td className="px-[3px] py-1 text-right sm:px-2">{rider.zrs != null ? Math.round(rider.zrs) : "-"}</td>
                    <ZCell value={rider.zftp} />
                    <ZCell value={rider.zmap} />
                    <td className="py-1 pl-1 text-center sm:pl-2">
                      {rider.devStatus ? (
                        <span className={DEV_TEXT[rider.devStatus].className} title={devTitle(rider)}>
                          {DEV_TEXT[rider.devStatus].mark}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </section>
    </div>
  );
}

function ZCell({ value }: { value: ZValue | null }) {
  return (
    <td className="px-[3px] py-1 text-right sm:px-2">
      {value ? (
        <span className={cn(value.source === "wtrl" && "italic text-muted-foreground")} title={zValueSourceLabel(value)}>
          {wkg(value.value)}
        </span>
      ) : (
        "-"
      )}
    </td>
  );
}
