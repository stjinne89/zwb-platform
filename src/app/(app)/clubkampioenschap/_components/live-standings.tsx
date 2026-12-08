"use client";

import { useEffect, useState } from "react";
import { MemberLink } from "@/components/member-link";

// Live stand tijdens het clubkampioenschap (0389): elke 15 s, dezelfde cache
// als de ZRL-live. Alleen in het venster rond een onderdeel.

type LiveRow = {
  zwiftId: string;
  name: string;
  profileId: string | null;
  sprints: number[];
  finishPosition: number | null;
  finishPoints: number;
  points: number;
  finished: boolean;
};
type Live =
  | { status: "waiting" | "no-zwift-event" | "unmapped"; part: { id: string; title: string } }
  | {
      status: "ok";
      part: { id: string; title: string; discipline: "scratch" | "crit" };
      fetchedAt: number;
      sprints: Array<{ index: number; name: string; lap: number }>;
      pens: Array<{ league: string; rows: LiveRow[] }>;
      noRoute: boolean;
    };

export type LivePart = { id: string; startsAt: string; durationMinutes: number | null };

const LEAD_MS = 15 * 60 * 1000;
const TAIL_MS = 45 * 60 * 1000;
const POLL_MS = 15 * 1000;

function currentPart(parts: LivePart[], now: number): LivePart | null {
  return (
    parts.find((part) => {
      const start = Date.parse(part.startsAt);
      const end = start + (part.durationMinutes ?? 60) * 60 * 1000 + TAIL_MS;
      return now >= start - LEAD_MS && now <= end;
    }) ?? null
  );
}

const TIME = new Intl.DateTimeFormat("nl-NL", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Amsterdam" });

export function LiveStandings({ parts, leagues }: { parts: LivePart[]; leagues: readonly string[] }) {
  const [now, setNow] = useState<number | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, POLL_MS);
    return () => clearInterval(timer);
  }, []);

  const part = now === null ? null : currentPart(parts, now);
  const partId = part?.id ?? null;

  useEffect(() => {
    if (!partId) return;
    let stopped = false;
    const load = async () => {
      try {
        const response = await fetch(`/api/clubkampioenschap/live/${partId}`, { cache: "no-store" });
        const body = await response.json();
        if (stopped) return;
        if (!response.ok) setError(body.error ?? "Live stand niet beschikbaar.");
        else {
          setLive(body as Live);
          setError("");
        }
      } catch {
        if (!stopped) setError("Live stand niet beschikbaar.");
      }
    };
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [partId]);

  if (!partId) return null;
  const view = live && live.part.id === partId ? live : null;

  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Live{view ? ` · ${view.part.title}` : ""}</h2>
        {view?.status === "ok" && (
          <span className="text-xs text-muted-foreground tabular-nums">{TIME.format(new Date(view.fetchedAt))}</span>
        )}
      </div>
      {error && <p className="text-sm text-muted-foreground">{error}</p>}
      {!view && !error && <p className="text-sm text-muted-foreground">Laden…</p>}
      {view && view.status !== "ok" && <p className="text-sm text-muted-foreground">Nog geen live stand.</p>}
      {view?.status === "ok" && (
        <>
          {view.noRoute && <p className="text-sm text-muted-foreground">Route onbekend: alleen de finish.</p>}
          <div className="grid gap-4 lg:grid-cols-2">
            {[...view.pens]
              .sort((a, b) => leagues.indexOf(a.league) - leagues.indexOf(b.league))
              .map((pen) => (
                <div key={pen.league} className="overflow-hidden rounded-lg border bg-card">
                  <h3 className="border-b px-4 py-3 font-semibold">Pen {pen.league}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="px-3 py-1.5">#</th>
                          <th className="px-3 py-1.5">Renner</th>
                          {view.part.discipline === "crit" &&
                            view.sprints.map((sprint, i) => (
                              <th key={sprint.index} className="px-2 py-1.5 text-right" title={sprint.name}>
                                S{i + 1}
                              </th>
                            ))}
                          <th className="px-3 py-1.5 text-right">Finish</th>
                          <th className="px-3 py-1.5 text-right">Punten</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {pen.rows.map((row, i) => (
                          <tr key={row.zwiftId}>
                            <td className="px-3 py-1.5 tabular-nums text-muted-foreground">{i + 1}</td>
                            <td className="px-3 py-1.5">
                              <MemberLink id={row.profileId}>{row.name}</MemberLink>
                            </td>
                            {view.part.discipline === "crit" &&
                              view.sprints.map((sprint, k) => (
                                <td key={sprint.index} className="px-2 py-1.5 text-right tabular-nums">
                                  {row.sprints[k] || ""}
                                </td>
                              ))}
                            <td className="px-3 py-1.5 text-right tabular-nums">{row.finished ? row.finishPosition : ""}</td>
                            <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{row.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
          </div>
        </>
      )}
    </section>
  );
}
