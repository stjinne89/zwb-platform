import "server-only";

// Development bij het clubkampioenschap (0389): verzamelen, vastzetten, eigen
// opgave en correcties. Alles via de service-role: de tabel heeft alleen een
// leespolicy voor beheer, en leden mogen de wattages van anderen niet zien.

import type { createAdminClient } from "@/lib/supabase/admin";
import { fetchZwiftCategories } from "@/lib/events/zwift-club";
import { resolveDevelopment, WOMEN_PEN, type DevRow, type DevSource, type WtrlValues } from "./development";

type Admin = ReturnType<typeof createAdminClient>;

type DbRow = {
  zwift_id: string;
  league: string | null;
  zftp_wkg: number | string | null;
  zmap_wkg: number | string | null;
  zwift_category: string | null;
  source: string | null;
  self_zftp_wkg: number | string | null;
  self_zmap_wkg: number | string | null;
  development: boolean | null;
  frozen_at: string | null;
};

const COLUMNS =
  "zwift_id, league, zftp_wkg, zmap_wkg, zwift_category, source, self_zftp_wkg, self_zmap_wkg, development, frozen_at";

const num = (value: number | string | null) => (value == null ? null : Number(value));

function fromDb(row: DbRow): DevRow {
  return {
    zwiftId: row.zwift_id,
    league: row.league,
    zftpWkg: num(row.zftp_wkg),
    zmapWkg: num(row.zmap_wkg),
    zwiftCategory: row.zwift_category,
    source: (row.source as DevSource | null) ?? null,
    selfZftpWkg: num(row.self_zftp_wkg),
    selfZmapWkg: num(row.self_zmap_wkg),
    development: row.development,
    frozenAt: row.frozen_at,
  };
}

function toDb(seasonId: string, row: DevRow, userId: string | null) {
  return {
    season_id: seasonId,
    zwift_id: row.zwiftId,
    league: row.league,
    zftp_wkg: row.zftpWkg,
    zmap_wkg: row.zmapWkg,
    zwift_category: row.zwiftCategory,
    source: row.source,
    self_zftp_wkg: row.selfZftpWkg,
    self_zmap_wkg: row.selfZmapWkg,
    development: row.development,
    frozen_at: row.frozenAt,
    updated_at: new Date().toISOString(),
    updated_by: userId,
  };
}

export async function loadDevelopment(admin: Admin, seasonId: string): Promise<DevRow[]> {
  const { data, error } = await admin.from("omnium_development").select(COLUMNS).eq("season_id", seasonId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as DbRow[]).map(fromDb);
}

/** De ingeschreven leden van het seizoen met hun pen; een latere editie wint. */
export async function seasonEntrants(admin: Admin, seasonId: string): Promise<Map<string, { league: string | null; name: string }>> {
  const { data: parts, error: partsError } = await admin
    .from("omnium_edition_events")
    .select("id, omnium_editions!inner(season_id)")
    .eq("omnium_editions.season_id", seasonId);
  if (partsError) throw new Error(partsError.message);
  const partIds = ((parts ?? []) as Array<{ id: string }>).map((part) => part.id);
  if (!partIds.length) return new Map();
  const { data, error } = await admin
    .from("omnium_entrants")
    .select("league, omnium_riders!inner(zwift_id, display_name), omnium_edition_events!inner(starts_at)")
    .in("edition_event_id", partIds);
  if (error) throw new Error(error.message);
  type Row = {
    league: string | null;
    omnium_riders: { zwift_id: string | null; display_name: string } | Array<{ zwift_id: string | null; display_name: string }>;
    omnium_edition_events: { starts_at: string } | Array<{ starts_at: string }>;
  };
  const one = <T,>(value: T | T[]) => (Array.isArray(value) ? value[0] : value);
  const rows = ((data ?? []) as Row[])
    .map((row) => ({ league: row.league, rider: one(row.omnium_riders), startsAt: one(row.omnium_edition_events)?.starts_at ?? "" }))
    .filter((row) => row.rider?.zwift_id)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const out = new Map<string, { league: string | null; name: string }>();
  for (const row of rows) out.set(row.rider.zwift_id!, { league: row.league, name: row.rider.display_name });
  return out;
}

/** Meest recente WTRL-import per Zwift-ID, alleen met zFTP én zMAP. */
export async function wtrlValues(admin: Admin, zwiftIds: string[]): Promise<Map<string, WtrlValues>> {
  const out = new Map<string, WtrlValues>();
  if (!zwiftIds.length) return out;
  const { data, error } = await admin
    .from("wtrl_team_riders")
    .select("zwift_id, zftp_wkg, zmap_wkg, zftp_w, wtrl_teams!inner(imported_at)")
    .in("zwift_id", zwiftIds);
  if (error) throw new Error(error.message);
  type Row = { zwift_id: string; zftp_wkg: number | string | null; zmap_wkg: number | string | null; zftp_w: number | string | null; wtrl_teams: { imported_at: string } | Array<{ imported_at: string }> };
  const latest = new Map<string, string>();
  for (const row of (data ?? []) as Row[]) {
    if (row.zftp_wkg == null || row.zmap_wkg == null) continue;
    const team = Array.isArray(row.wtrl_teams) ? row.wtrl_teams[0] : row.wtrl_teams;
    const at = team?.imported_at ?? "";
    if ((latest.get(row.zwift_id) ?? "") > at) continue;
    latest.set(row.zwift_id, at);
    out.set(row.zwift_id, { zftpWkg: num(row.zftp_wkg), zmapWkg: num(row.zmap_wkg), zftpW: num(row.zftp_w) });
  }
  return out;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Alle ingeschreven leden bijwerken uit WTRL, eigen opgave en (damespen) Zwift.
 * Met `freeze` liggen de oordelen daarna vast; een vastgezet seizoen werkt
 * dit niet meer bij.
 */
export async function refreshDevelopment(
  admin: Admin,
  seasonId: string,
  userId: string,
  options: { freeze: boolean },
): Promise<{ riders: number; unknown: number; warnings: string[] }> {
  const existing = new Map((await loadDevelopment(admin, seasonId)).map((row) => [row.zwiftId, row]));
  if ([...existing.values()].some((row) => row.frozenAt)) throw new Error("Development staat al vast. Geef het eerst vrij.");
  const entrants = await seasonEntrants(admin, seasonId);
  if (!entrants.size) throw new Error("Haal eerst de startlijst op.");
  const wtrl = await wtrlValues(admin, [...entrants.keys()]);

  const warnings: string[] = [];
  const rows: DevRow[] = [];
  for (const [zwiftId, entrant] of entrants) {
    const current = existing.get(zwiftId) ?? null;
    let category: string | null = null;
    if (entrant.league === WOMEN_PEN && current?.source !== "board") {
      // Zwift: 2 verzoeken per seconde voor het hele account.
      await pause(600);
      try {
        category = (await fetchZwiftCategories(zwiftId)).categoryWomen;
      } catch {
        warnings.push(`Zwift-categorie van ${entrant.name} niet opgehaald.`);
      }
    }
    rows.push(resolveDevelopment({ zwiftId, league: entrant.league, existing: current, wtrl: wtrl.get(zwiftId) ?? null, zwiftCategory: category }));
  }
  const frozenAt = options.freeze ? new Date().toISOString() : null;
  const { error } = await admin
    .from("omnium_development")
    .upsert(rows.map((row) => toDb(seasonId, { ...row, frozenAt }, userId)), { onConflict: "season_id,zwift_id" });
  if (error) throw new Error(error.message);
  return { riders: rows.length, unknown: rows.filter((row) => row.development === null).length, warnings };
}

export async function unfreezeDevelopment(admin: Admin, seasonId: string, userId: string) {
  const { error } = await admin
    .from("omnium_development")
    .update({ frozen_at: null, updated_at: new Date().toISOString(), updated_by: userId })
    .eq("season_id", seasonId);
  if (error) throw new Error(error.message);
}

/** Correctie door beheer: telt boven elke bron, ook na het vastzetten. */
export async function correctDevelopment(
  admin: Admin,
  seasonId: string,
  userId: string,
  input: { zwiftId: string; league: string | null; zftpWkg: number | null; zmapWkg: number | null; zwiftCategory: string | null },
) {
  const current = (await loadDevelopment(admin, seasonId)).find((row) => row.zwiftId === input.zwiftId) ?? null;
  const row = resolveDevelopment({
    zwiftId: input.zwiftId,
    league: input.league,
    existing: {
      ...(current ?? { selfZftpWkg: null, selfZmapWkg: null, frozenAt: null, development: null }),
      zwiftId: input.zwiftId,
      league: input.league,
      zftpWkg: input.zftpWkg,
      zmapWkg: input.zmapWkg,
      zwiftCategory: input.zwiftCategory,
      source: "board",
    },
    wtrl: null,
    zwiftCategory: null,
  });
  const { error } = await admin
    .from("omnium_development")
    .upsert(toDb(seasonId, row, userId), { onConflict: "season_id,zwift_id" });
  if (error) throw new Error(error.message);
}

/** Eigen opgave van een lid, alleen zolang development niet vastligt. */
export async function saveSelfReport(
  admin: Admin,
  seasonId: string,
  zwiftId: string,
  userId: string,
  values: { zftpWkg: number; zmapWkg: number },
) {
  const rows = await loadDevelopment(admin, seasonId);
  if (rows.some((row) => row.frozenAt)) throw new Error("De waarden staan al vast.");
  const current = rows.find((row) => row.zwiftId === zwiftId) ?? null;
  const base: DevRow = current ?? {
    zwiftId, league: null, zftpWkg: null, zmapWkg: null, zwiftCategory: null, source: null,
    selfZftpWkg: null, selfZmapWkg: null, development: null, frozenAt: null,
  };
  const withSelf = { ...base, selfZftpWkg: values.zftpWkg, selfZmapWkg: values.zmapWkg };
  // Het oordeel volgt bij "Bijwerken" of "Vastzetten"; WTRL gaat dan voor.
  const row = current?.source === "board" || current?.source === "wtrl" || base.league === WOMEN_PEN
    ? withSelf
    : resolveDevelopment({ zwiftId, league: base.league, existing: withSelf, wtrl: null, zwiftCategory: null });
  const { error } = await admin
    .from("omnium_development")
    .upsert({ ...toDb(seasonId, row, userId), self_reported_at: new Date().toISOString() }, { onConflict: "season_id,zwift_id" });
  if (error) throw new Error(error.message);
}

/** Wie development is, vastgezet: voor de stand en de ledenpagina. */
export async function frozenDevelopment(admin: Admin, seasonId: string): Promise<Set<string>> {
  const { data, error } = await admin
    .from("omnium_development")
    .select("zwift_id")
    .eq("season_id", seasonId)
    .eq("development", true)
    .not("frozen_at", "is", null);
  if (error) throw new Error(error.message);
  return new Set(((data ?? []) as Array<{ zwift_id: string }>).map((row) => row.zwift_id));
}
