// Het detail onder de trainerkalender: een training die geweest is laat dezelfde
// cijfers zien als de beoordeling, het bewerkformulier klapt dan in.

import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { WorkoutMetricsSnapshot } from "@/lib/training/completion";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath() {} }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
  usePathname: () => "/zwbeter-worden/trainer/schema",
  useSearchParams: () => new URLSearchParams(),
  redirect() {},
  notFound() {},
}));
vi.mock("@/app/(app)/zwbeter-worden/_actions", () => ({
  replaceWorkoutFromTemplate: async () => {},
  saveTrainerFeedback: async () => {},
  updateWorkout: async () => {},
}));

const { WorkoutEditor } = await import(
  "@/app/(app)/zwbeter-worden/trainer/_components/calendar-editor"
);
type Props = Parameters<typeof WorkoutEditor>[0];

const metrics: WorkoutMetricsSnapshot = {
  tss: 71,
  intensityFactor: 0.82,
  normalizedWatts: 238,
  averageWatts: 221,
  averageHr: 148,
  maxHr: 171,
  averageCadence: 88,
  movingMinutes: 63,
  hasPowerMeter: true,
  plannedMinutes: 60,
  plannedLoad: 74,
  plannedTitle: "Sweetspot 3x10",
  plannedIntensity: "threshold",
  targetSummary: "88-93% FTP",
  targetType: "power",
  ctlBefore: 52.1,
  ctlAfter: 52.9,
  readinessScore: null,
  readinessLevel: null,
  readinessTitle: null,
  loadPct: 96,
  verdict: "volgens_plan",
};

const workout = (outcome: Props["workout"]["outcome"]): Props["workout"] => ({
  id: "w1",
  dateKey: "2026-11-30",
  time: "09:00",
  title: "Sweetspot 3x10",
  description: "Rustig opbouwen",
  durationMinutes: 60,
  intensity: "threshold",
  targetType: "power",
  blocks: [
    { label: "Warming-up", durationMinutes: 15, target: "55-65% FTP", notes: "", intensity: "endurance" },
    { label: "Sweetspot", durationMinutes: 30, target: "88-93% FTP", notes: "", intensity: "threshold" },
    { label: "Cooling-down", durationMinutes: 15, target: "50% FTP", notes: "", intensity: "recovery" },
  ],
  skipped: false,
  outcome,
  publishStatus: "published",
});

const report: Props["report"] = {
  workoutId: "w1",
  rpe: 6,
  feel: "goed",
  report: "Ging lekker",
  trainerFeedback: null,
  metrics,
};

const render = (props: Props) => renderToStaticMarkup(createElement(WorkoutEditor, props));

describe("WorkoutEditor in de trainerkalender", () => {
  it("toont bij een gereden training de cijfers en klapt het formulier in", () => {
    const html = render({ workout: workout("gereden"), templates: [], report, ftpWatts: 260 });
    expect(html).toContain("Naleving");
    expect(html).toContain("Gem. HR");
    expect(html).toContain("Meer details");
    expect(html).toContain("Rustig opbouwen");
    expect(html).toContain("Het lid meldde");
    // Het bewerkformulier zit in het ingeklapte blok, na de cijfers.
    const fold = html.indexOf("Training aanpassen");
    expect(fold).toBeGreaterThan(html.indexOf("Naleving"));
    expect(html.indexOf('name="duration_minutes"')).toBeGreaterThan(fold);
    expect(html).toMatch(/<details[^>]*>\s*<summary[^>]*>Training aanpassen/);
  });

  it("laat een geplande training ongewijzigd: formulier open, geen cijfers", () => {
    const html = render({ workout: workout("gepland"), templates: [], ftpWatts: 260 });
    expect(html).not.toContain("Training aanpassen");
    expect(html).not.toContain("Naleving");
    expect(html).toContain('name="duration_minutes"');
  });

  it("toont bij een gemiste training geen cijferpaneel, wel het ingeklapte formulier", () => {
    const html = render({ workout: workout("gemist"), templates: [], ftpWatts: 260 });
    expect(html).not.toContain("Naleving");
    expect(html).toContain("Training aanpassen");
  });
});
