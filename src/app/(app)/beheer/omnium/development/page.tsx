import Link from "next/link";
import { redirect } from "next/navigation";
import { BackLink, EmptyState, PageHeader } from "@/components/app-ui";
import { MemberLink } from "@/components/member-link";
import { ModuleName } from "@/components/club-texts-provider";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRequestAccess } from "@/lib/auth/request";
import { seasonLeagues } from "@/lib/omnium/kinds";
import { loadDevelopment } from "@/lib/omnium/development-data";
import { DEV_SOURCE_LABEL, WOMEN_PEN, ZWIFT_CATEGORIES, type DevRow } from "@/lib/omnium/development";
import { DevelopmentForm } from "./development-form";

export const dynamic = "force-dynamic";

const field = "w-20 rounded-md border bg-background px-2 py-1 text-sm";

function verdict(row: DevRow) {
  if (row.development === null) return "Onbekend";
  return row.development ? "Dev" : "Geen Dev";
}

const wkg = (value: number | null) => (value == null ? "" : value.toFixed(2));

export default async function OmniumDevelopmentPage({ searchParams }: { searchParams: Promise<{ seizoen?: string }> }) {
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

  if (!season) {
    return (
      <div className="space-y-6">
        <BackLink href="/beheer/omnium" label="Omnium" />
        <PageHeader eyebrow={<ModuleName module="clubkampioenschap" />} title="Development" />
        <EmptyState>Maak eerst een seizoen van de soort Clubkampioenschap aan.</EmptyState>
      </div>
    );
  }

  const rows = await loadDevelopment(admin, season.id as string);
  const zwiftIds = rows.map((row) => row.zwiftId);
  const [ridersResult, profilesResult] = zwiftIds.length
    ? await Promise.all([
        admin.from("omnium_riders").select("zwift_id, display_name").in("zwift_id", zwiftIds),
        admin.from("profiles").select("id, zwift_id").in("zwift_id", zwiftIds),
      ])
    : [{ data: [] }, { data: [] }];
  const nameOf = new Map(((ridersResult.data ?? []) as Array<{ zwift_id: string; display_name: string }>).map((r) => [r.zwift_id, r.display_name]));
  const profileOf = new Map(((profilesResult.data ?? []) as Array<{ id: string; zwift_id: string }>).map((p) => [p.zwift_id, p.id]));
  const frozenAt = rows.find((row) => row.frozenAt)?.frozenAt ?? null;
  const leagues = seasonLeagues(season);
  const pens = [...leagues, null].map((league) => ({
    league,
    rows: rows
      .filter((row) => row.league === league)
      .sort((a, b) => (nameOf.get(a.zwiftId) ?? a.zwiftId).localeCompare(nameOf.get(b.zwiftId) ?? b.zwiftId, "nl")),
  })).filter((pen) => pen.rows.length);
  const seasonId = season.id as string;

  return (
    <div className="space-y-8">
      <BackLink href="/beheer/omnium" label="Omnium" />
      <PageHeader eyebrow={<ModuleName module="clubkampioenschap" />} title="Development" />

      {seasons.length > 1 && (
        <nav className="flex flex-wrap gap-2">
          {seasons.map((row) => (
            <Link
              key={row.id as string}
              href={`/beheer/omnium/development?seizoen=${row.slug as string}`}
              className={row.id === season.id ? "rounded border border-primary px-3 py-1.5 text-sm" : "rounded border px-3 py-1.5 text-sm text-muted-foreground"}
            >
              {row.name as string}
            </Link>
          ))}
        </nav>
      )}

      <section className="flex flex-wrap items-start gap-3 rounded-lg border bg-card p-4">
        <p className="w-full text-sm">
          {frozenAt
            ? `Vastgezet op ${new Date(frozenAt).toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam", dateStyle: "long", timeStyle: "short" })}.`
            : "Nog niet vastgezet."}
        </p>
        {frozenAt ? (
          <DevelopmentForm label="Vrijgeven" variant="outline">
            <input type="hidden" name="season_id" value={seasonId} />
            <input type="hidden" name="command" value="unfreeze" />
          </DevelopmentForm>
        ) : (
          <>
            <DevelopmentForm label="Bijwerken" variant="outline">
              <input type="hidden" name="season_id" value={seasonId} />
              <input type="hidden" name="command" value="refresh" />
            </DevelopmentForm>
            <DevelopmentForm label="Vastzetten">
              <input type="hidden" name="season_id" value={seasonId} />
              <input type="hidden" name="command" value="freeze" />
            </DevelopmentForm>
          </>
        )}
      </section>

      {pens.length === 0 && <EmptyState>Nog niets opgehaald.</EmptyState>}
      {pens.map((pen) => (
        <section key={pen.league ?? "geen"} className="space-y-2">
          <h2 className="font-semibold">{pen.league ?? "Niet ingeschreven"}</h2>
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="p-2">Renner</th>
                  <th className="p-2">Oordeel</th>
                  <th className="p-2">Bron</th>
                  <th className="p-2">Correctie</th>
                </tr>
              </thead>
              <tbody>
                {pen.rows.map((row) => (
                  <tr key={row.zwiftId} className="border-t align-top">
                    <td className="p-2">
                      <MemberLink id={profileOf.get(row.zwiftId)}>{nameOf.get(row.zwiftId) ?? row.zwiftId}</MemberLink>
                      {row.selfZftpWkg != null && (
                        <span className="block text-xs text-muted-foreground">
                          Eigen opgave: {wkg(row.selfZftpWkg)} / {wkg(row.selfZmapWkg)}
                        </span>
                      )}
                    </td>
                    <td className="p-2">{verdict(row)}</td>
                    <td className="p-2">{row.source ? DEV_SOURCE_LABEL[row.source] : "—"}</td>
                    <td className="p-2">
                      <DevelopmentForm label="Opslaan" variant="outline" className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="season_id" value={seasonId} />
                        <input type="hidden" name="command" value="correct" />
                        <input type="hidden" name="zwift_id" value={row.zwiftId} />
                        <select name="league" defaultValue={row.league ?? ""} className={field} aria-label="Pen" required>
                          <option value="" disabled>Pen</option>
                          {leagues.map((league) => <option key={league}>{league}</option>)}
                        </select>
                        {row.league === WOMEN_PEN ? (
                          <select name="zwift_category" defaultValue={row.zwiftCategory ?? ""} className={field} aria-label="Zwift-categorie">
                            <option value="">Cat.</option>
                            {ZWIFT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                          </select>
                        ) : (
                          <>
                            <input name="zftp_wkg" inputMode="decimal" defaultValue={wkg(row.zftpWkg)} placeholder="zFTP" aria-label="zFTP W/kg" className={field} />
                            <input name="zmap_wkg" inputMode="decimal" defaultValue={wkg(row.zmapWkg)} placeholder="zMAP" aria-label="zMAP W/kg" className={field} />
                          </>
                        )}
                      </DevelopmentForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
