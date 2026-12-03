// Een race als durability-test (0384): wat hij zou opleveren en het vinkje.
// Alleen zichtbaar als de race 20 minuten na het werk heeft, of al aangevinkt is.

import { SectionHeader } from "@/components/app-ui";
import { createAdminClient } from "@/lib/supabase/admin";
import { raceDurabilityTest } from "@/lib/briljant/server";
import { DurabilityTestToggle } from "./race-durability-toggle";

const shortDay = new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "long", timeZone: "UTC" });
const oneDecimal = (value: number) => value.toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export async function RaceDurabilityTest({ profileId, eventId, startAt }: { profileId: string; eventId: string; startAt: number }) {
  const test = await raceDurabilityTest(createAdminClient(), profileId, eventId, startAt).catch(() => null);
  if (!test || (!test.reading && !test.ticked)) return null;
  const { reading } = test;
  const showToggle = test.ticked || !test.newerTestDay;
  return (
    <section className="space-y-3">
      <SectionHeader title="Durability-test" />
      <div className="space-y-2 rounded-lg border bg-card p-3 text-sm">
        {reading && (
          <p className="tabular-nums">
            {Math.round(reading.fatiguedWatts)} W na {Math.round(reading.afterKj)} kJ · {oneDecimal(reading.decline)}% per 10 kJ/kg
          </p>
        )}
        {test.newerTestDay && (
          <p className="text-muted-foreground">Je test van {shortDay.format(new Date(`${test.newerTestDay}T00:00:00Z`))} is nieuwer en telt.</p>
        )}
        {showToggle && <DurabilityTestToggle eventId={eventId} ticked={test.ticked} />}
      </div>
    </section>
  );
}
