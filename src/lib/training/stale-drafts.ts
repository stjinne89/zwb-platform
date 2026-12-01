// Conceptschema's die blijven liggen.
//
// Een schema op `draft` staat niet in intervals.icu en wordt niet bijgestuurd;
// het lid traint dan zonder schema op de fietscomputer. Doorlichting 2026-12:
// twee schema's stonden zes weken als concept, en "doelen zonder schema" zag ze
// niet, omdat er wel een schema aan het doel hangt.

import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

/** Na zoveel dagen als concept vraagt een schema om aandacht. */
export const STALE_DRAFT_DAYS = 3;

export type DraftCandidate = {
  profile_id: string;
  status: string;
  parent_plan_id: string | null;
  end_date: string | null;
  created_at: string;
};

/** Pure kern: per renner het aantal concepten dat te lang ligt. */
export function pickStaleDrafts(
  plans: DraftCandidate[],
  todayKey: string,
  now: Date,
  days = STALE_DRAFT_DAYS,
): Map<string, number> {
  const cutoff = now.getTime() - days * 86_400_000;
  const result = new Map<string, number>();
  for (const plan of plans) {
    if (plan.status !== "draft" || plan.parent_plan_id) continue;
    if (plan.end_date && plan.end_date.slice(0, 10) < todayKey) continue;
    const created = Date.parse(plan.created_at);
    if (!Number.isFinite(created) || created > cutoff) continue;
    result.set(plan.profile_id, (result.get(plan.profile_id) ?? 0) + 1);
  }
  return result;
}

export async function staleDraftPlans(
  admin: Admin,
  profileIds: string[],
  now = new Date(),
): Promise<Map<string, number>> {
  if (profileIds.length === 0) return new Map();
  const todayKey = now.toLocaleDateString("en-CA", { timeZone: "Europe/Amsterdam" });
  const { data, error } = await admin
    .from("training_plans")
    .select("profile_id, status, parent_plan_id, end_date, created_at")
    .in("profile_id", profileIds)
    .eq("status", "draft")
    .is("parent_plan_id", null);
  if (error) throw error;
  return pickStaleDrafts((data ?? []) as DraftCandidate[], todayKey, now);
}
