// Meetcheck (0381): de signalen van een lid. Op Mijn statistieken voor het lid
// zelf, met afsluiten; op het trainersscherm alleen lezen, met de toelichting
// als het lid die gaf. Zonder signalen niets. De uitleg staat op /hulp.

import Link from "next/link";
import { Gauge } from "lucide-react";
import { MeetcheckClose } from "@/components/meetcheck/meetcheck-close";
import { meetcheckLine } from "@/lib/meetcheck/text";
import type { MeetcheckSignalRow } from "@/lib/meetcheck/server";

export function MeetcheckCard({ signals, own }: { signals: MeetcheckSignalRow[]; own: boolean }) {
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
            <p>{meetcheckLine(signal, own)}</p>
            {signal.closedAt ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {signal.closeReason === "opgelost" ? "Opgelost" : `Toelichting: ${signal.note ?? ""}`}
              </p>
            ) : own ? (
              <MeetcheckClose id={signal.id} />
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
