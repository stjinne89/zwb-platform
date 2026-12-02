"use client";

// Meetcheck fase 3 (0382): één tegenstander uit de eigen startgroep nakijken.
// De lijst toont iedereen, zonder markering: wie iets opvalt, blijkt pas na het
// opvragen. Feiten zonder oordeel, met links naar ZwiftPower en de klachttekst.

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { checkMeetcheckOpponent, type OpponentCheckResult } from "../_actions";
import type { OpponentOption } from "@/lib/meetcheck/opponent-server";
import { zwiftPowerEventUrl, zwiftPowerProfileUrl } from "@/lib/meetcheck/opponent";
import { meetcheckDate } from "@/lib/meetcheck/text";
import { cn } from "@/lib/utils";

const wkg = (value: number | null) => (value == null ? "—" : `${value.toFixed(2).replace(".", ",")}`);
const weightPct = (value: number | null) =>
  value == null ? "—" : `${value > 0 ? "+" : value < 0 ? "−" : ""}${String(Math.abs(value)).replace(".", ",")} %`;

export function OpponentCheck({ eventId, opponents }: { eventId: string; opponents: OpponentOption[] }) {
  const [selected, setSelected] = useState("");
  const [result, setResult] = useState<OpponentCheckResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  if (opponents.length === 0) return null;

  const check = () => {
    const id = Number(selected);
    if (!id) return;
    setCopied(false);
    startTransition(async () => setResult(await checkMeetcheckOpponent(eventId, id)));
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const view = result?.ok ? result.view : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="meetcheck-opponent" className="sr-only">
          Tegenstander
        </label>
        <select
          id="meetcheck-opponent"
          value={selected}
          onChange={(event) => {
            setSelected(event.target.value);
            setResult(null);
          }}
          className="min-w-[200px] flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">Kies een renner</option>
          {opponents.map((o) => (
            <option key={o.zwiftId} value={o.zwiftId}>
              {o.name}
            </option>
          ))}
        </select>
        <Button type="button" onClick={check} disabled={!selected || pending}>
          {pending ? "Nakijken…" : "Nakijken"}
        </Button>
      </div>

      {result && !result.ok && (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      )}

      {view?.status === "none" && <p className="text-sm text-muted-foreground">Niets opvallends bij {view.name}.</p>}

      {view?.status === "signal" && (
        <div className="space-y-3 rounded-md border bg-card p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{view.name}</h3>
            <a href={zwiftPowerProfileUrl(view.zwiftId)} target="_blank" rel="noreferrer" className="text-xs underline">
              ZwiftPower
            </a>
          </div>
          <ul className="list-disc space-y-1 pl-5">
            {view.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm tabular-nums">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-2 py-1 font-medium">Race</th>
                  <th className="px-2 py-1 text-right font-medium">20 min W/kg</th>
                  <th className="px-2 py-1 text-right font-medium">Gewicht</th>
                  <th className="px-2 py-1 font-medium" />
                </tr>
              </thead>
              <tbody>
                {view.races.map((race) => (
                  <tr key={`${race.zwiftEventId}-${race.day}`} className={cn("border-b last:border-0", race.marked && "bg-amber-500/10")}>
                    <td className="px-2 py-1">
                      {meetcheckDate(race.day)}
                      {race.eventName && <span className="ml-1 text-muted-foreground">{race.eventName}</span>}
                      {race.estimated && <span className="ml-1 text-xs text-muted-foreground">geschat vermogen</span>}
                    </td>
                    <td className="px-2 py-1 text-right">{wkg(race.cp20Wkg)}</td>
                    <td className="px-2 py-1 text-right">{weightPct(race.weightPct)}</td>
                    <td className="px-2 py-1 text-right">
                      <a href={zwiftPowerEventUrl(race.zwiftEventId)} target="_blank" rel="noreferrer" className="text-xs underline">
                        ZwiftPower
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => copy(view.complaint)}>
              {copied ? "Gekopieerd" : "Klachttekst kopiëren"}
            </Button>
            <Link href="/hulp/training#meetcheck-tegenstander" className="text-xs underline">
              Waar indienen
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
