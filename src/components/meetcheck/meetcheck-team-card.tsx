// Meetcheck fase 2 (0382): voor de captain op de teampagina de signalen
// racevermogen van leden van het team, met de toelichting van het lid. Wat
// zichtbaar is, beslist de RLS (pas 7 dagen na het lid). Zonder signalen niets.

import Link from "next/link";
import { Gauge } from "lucide-react";
import { MemberLink } from "@/components/member-link";
import { meetcheckLine } from "@/lib/meetcheck/text";
import type { MeetcheckTeamSignal } from "@/lib/meetcheck/server";

export function MeetcheckTeamCard({
  signals,
  names,
}: {
  signals: MeetcheckTeamSignal[];
  names: Record<string, string>;
}) {
  if (signals.length === 0) return null;
  return (
    <section id="meetcheck" className="scroll-mt-20 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Gauge className="size-4 text-amber-600" />
          Meetcheck
        </h2>
        <Link href="/hulp/training#meetcheck" className="text-xs underline">
          Uitleg
        </Link>
      </div>
      <ul className="mt-2 space-y-3">
        {signals.map((signal) => (
          <li key={signal.id}>
            <MemberLink id={signal.profileId} className="font-medium">
              {names[signal.profileId] ?? "Lid"}
            </MemberLink>
            <p>{meetcheckLine(signal, false)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {signal.closedAt
                ? signal.closeReason === "opgelost"
                  ? "Opgelost"
                  : `Toelichting: ${signal.note ?? ""}`
                : "Nog open"}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
