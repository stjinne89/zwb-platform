import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";
import { seasonKind, seasonLeagues, type SeasonKind } from "./kinds";
import { OMNIUM_LEAGUES } from "./scales";

type Admin = ReturnType<typeof createAdminClient>;

export type SeasonShape = {
  seasonId: string;
  kind: SeasonKind;
  leagues: readonly string[];
};

type SeasonRow = { id: string; kind: unknown; leagues: unknown };

function shape(row: SeasonRow | null | undefined): SeasonShape | null {
  if (!row) return null;
  return { seasonId: row.id, kind: seasonKind(row.kind), leagues: seasonLeagues(row) };
}

export async function seasonOfSeason(admin: Admin, seasonId: string): Promise<SeasonShape | null> {
  const { data, error } = await admin.from("omnium_seasons").select("id, kind, leagues").eq("id", seasonId).maybeSingle();
  if (error) throw new Error(error.message);
  return shape(data as SeasonRow | null);
}

export async function seasonOfEdition(admin: Admin, editionId: string): Promise<SeasonShape | null> {
  const { data, error } = await admin
    .from("omnium_editions")
    .select("omnium_seasons!inner(id, kind, leagues)")
    .eq("id", editionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const season = (data as { omnium_seasons: SeasonRow | SeasonRow[] } | null)?.omnium_seasons;
  return shape(Array.isArray(season) ? season[0] : season);
}

export async function seasonOfPart(admin: Admin, partId: string): Promise<SeasonShape | null> {
  const { data, error } = await admin
    .from("omnium_edition_events")
    .select("edition_id")
    .eq("id", partId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? seasonOfEdition(admin, data.edition_id as string) : null;
}

/** Hoe de Zwift-subgroepen bij dit seizoen op een league komen. */
export function subgroupOptions(season: SeasonShape | null): { leagues: readonly string[]; guess: boolean } {
  if (!season) return { leagues: OMNIUM_LEAGUES, guess: true };
  return { leagues: season.leagues, guess: season.kind === "omnium" };
}
