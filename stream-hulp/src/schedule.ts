// OBS vanzelf starten op de geplande tijd (0386). Puur, voor de tests.
//
// De hulp krijgt de planning bij elke terugmelding van de app. Een minuut voor
// de start vraagt hij die nog eens op: is de stream weg of de schakelaar uit,
// dan valt hij uit de planning en start OBS niet. Op de geplande tijd start
// hij; meer dan een minuut te laat (pc in slaap, hulp net aan) niet meer.

import type { PlannedStart } from "./protocol.ts";

export const START_LATE_MS = 60_000;
export const RECHECK_BEFORE_MS = 60_000;

export type ScheduleStep =
  | { kind: "recheck"; item: PlannedStart }
  | { kind: "start"; item: PlannedStart }
  | { kind: "missed"; item: PlannedStart };

export type ScheduleMemory = { done: Set<string>; rechecked: Set<string> };

export function newScheduleMemory(): ScheduleMemory {
  return { done: new Set(), rechecked: new Set() };
}

/** Wat er nu moet gebeuren. Houdt in `memory` bij wat al gedaan is: elke stap één keer. */
export function dueSteps(plan: PlannedStart[], now: number, memory: ScheduleMemory): ScheduleStep[] {
  const steps: ScheduleStep[] = [];
  for (const item of plan) {
    if (memory.done.has(item.id)) continue;
    if (now >= item.startAt) {
      memory.done.add(item.id);
      steps.push({ kind: now - item.startAt > START_LATE_MS ? "missed" : "start", item });
    } else if (item.startAt - now <= RECHECK_BEFORE_MS && !memory.rechecked.has(item.id)) {
      memory.rechecked.add(item.id);
      steps.push({ kind: "recheck", item });
    }
  }
  return steps;
}

/** Wat er in de planning bij kwam en wat eruit viel, voor het venster. */
export function planChanges(
  before: PlannedStart[],
  after: PlannedStart[],
): { added: PlannedStart[]; removed: PlannedStart[] } {
  const key = (item: PlannedStart) => `${item.id}@${item.startAt}`;
  const was = new Set(before.map(key));
  const is = new Set(after.map(key));
  return {
    added: after.filter((item) => !was.has(key(item))),
    removed: before.filter((item) => !is.has(key(item))),
  };
}
