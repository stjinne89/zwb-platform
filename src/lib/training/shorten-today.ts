// "Pas vandaag aan" met alleen minder tijd: de training van vandaag inkorten
// zoals "Duur aanpassen" dat doet, zonder AI.
//
// Tot december 2026 ging elke aanpassing naar de AI, ook als het lid alleen
// minder tijd had. Die woog dan opnieuw alle herstelsignalen en koos bij twijfel
// voor rustige duur: een sweet spot van 120 minuten werd bij 90 minuten
// "Rustige duur 90 min", ook toen het lid "fris" koos. Wie alleen de tijd
// aanpast, vraagt geen nieuw oordeel over zijn herstel; dat doet "Moe".

import type { createAdminClient } from "@/lib/supabase/admin";
import { pushWorkoutToIntervals } from "@/lib/training/publish";
import {
  FLEXIBLE_INTENSITIES,
  normalizeWorkoutBlocks,
  resizeBlocks,
  retitleForDuration,
  type WorkoutBlock,
  type WorkoutIntensity,
} from "@/lib/training/workouts";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Zo ver mogen inrijden, uitrijden en het herstel tussen de intervallen
 * krimpen. resizeBlocks() schaalt alle meegevende blokken met dezelfde factor;
 * daaronder wordt het herstel tussen de series zo kort dat het een andere
 * training is, en kiest de AI liever een kortere vorm.
 */
export const MIN_FLEXIBLE_SHARE = 0.5;

/** De grenzen van member_duration_minutes (0297), net als bij Duur aanpassen. */
const MIN_MEMBER_MINUTES = 15;
const MAX_MEMBER_MINUTES = 480;

/**
 * De blokken op de nieuwe, kortere duur, of null als de kern er niet meer in
 * past. Een training zonder kern (rustige duur, herstel) past altijd.
 */
export function shortenKeepingCore(
  blocks: WorkoutBlock[],
  targetMinutes: number,
): WorkoutBlock[] | null {
  const target = Math.round(targetMinutes);
  const total = blocks.reduce((sum, block) => sum + block.durationMinutes, 0);
  if (blocks.length === 0 || total <= 0 || target <= 0 || target >= total) return null;

  const flexible = blocks.filter((block) => FLEXIBLE_INTENSITIES.has(block.intensity));
  const flexibleTotal = flexible.reduce((sum, block) => sum + block.durationMinutes, 0);
  const coreTotal = total - flexibleTotal;
  if (coreTotal > 0) {
    if (flexibleTotal <= 0) return null;
    const room = target - coreTotal;
    if (room < flexible.length || room < flexibleTotal * MIN_FLEXIBLE_SHARE) return null;
  }
  return resizeBlocks(blocks, target);
}

/**
 * Een geplande training op een andere duur zetten en de keuze vastleggen in
 * member_duration_minutes (0297), zodat een herziening de duur overneemt.
 * Gedeeld met "Duur aanpassen".
 */
export async function writeWorkoutDuration(
  admin: Admin,
  workout: { id: string; title: string | null; intervals_event_id: string | null },
  minutes: number,
  blocks: WorkoutBlock[],
): Promise<void> {
  const { error } = await admin
    .from("training_workouts")
    .update({
      title: retitleForDuration(String(workout.title ?? ""), minutes),
      duration_minutes: minutes,
      structure_json: blocks,
      member_duration_minutes: minutes,
      publish_status: "pending",
      publish_error: null,
    })
    .eq("id", workout.id);
  if (error) throw new Error(error.message);

  if (workout.intervals_event_id) {
    await pushWorkoutToIntervals(admin, workout.id).catch(() => null);
  }
}

export type ShortenTodayOutcome =
  /** De training is ingekort; de intervallen staan er nog. */
  | { kind: "shortened"; minutes: number }
  /** De training past al in de beschikbare tijd. */
  | { kind: "fits" }
  /** Niet zonder AI te doen: geen of meer trainingen, of de kern past niet. */
  | { kind: "ai" };

/**
 * De ene geplande schematraining van vandaag inkorten tot `availableMinutes`. Vaste
 * afspraken (eigen rit, clubevent, test) en een dag met meer dan één training
 * laten we aan de AI, net als een kern die niet meer past.
 */
export async function shortenTodayWorkout(
  admin: Admin,
  profileId: string,
  today: string,
  availableMinutes: number,
): Promise<ShortenTodayOutcome> {
  const minutes = Math.round(availableMinutes);
  const { data: rows, error } = await admin
    .from("training_workouts")
    .select("id, title, origin, test_type, duration_minutes, intensity, structure_json, intervals_event_id")
    .eq("profile_id", profileId)
    .eq("status", "planned")
    .is("superseded_at", null)
    .gte("scheduled_at", `${today}T00:00:00`)
    .lte("scheduled_at", `${today}T23:59:59`);
  if (error) throw new Error(error.message);

  const planned = (rows ?? []).filter(
    (row) => !row.test_type && row.origin !== "member" && row.origin !== "event",
  );
  if (planned.length !== 1 || planned.length !== (rows ?? []).length) return { kind: "ai" };

  const workout = planned[0];
  if (workout.intensity === "rest" || Number(workout.duration_minutes ?? 0) <= 0) return { kind: "ai" };
  if (minutes >= Number(workout.duration_minutes)) return { kind: "fits" };
  if (minutes < MIN_MEMBER_MINUTES || minutes > MAX_MEMBER_MINUTES) return { kind: "ai" };

  const blocks = shortenKeepingCore(
    normalizeWorkoutBlocks(workout.structure_json, workout.intensity as WorkoutIntensity),
    minutes,
  );
  if (!blocks) return { kind: "ai" };

  await writeWorkoutDuration(
    admin,
    {
      id: workout.id as string,
      title: (workout.title as string | null) ?? null,
      intervals_event_id: (workout.intervals_event_id as string | null) ?? null,
    },
    minutes,
    blocks,
  );
  return { kind: "shortened", minutes };
}
