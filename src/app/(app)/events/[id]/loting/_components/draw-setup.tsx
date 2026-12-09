"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseManualZmap, potsFor, withManualZmap, type DrawCandidate } from "@/lib/team-draw/draw";
import { cn } from "@/lib/utils";
import { fetchZwiftSignups, saveDrawSelection, startDraw } from "../_actions";

const fmt = (zmap: number | null) => (zmap == null ? "–" : zmap.toFixed(2));

export function DrawSetup({
  eventId,
  teamA,
  teamB,
  candidates,
  selected,
  manualZmap,
}: {
  eventId: string;
  teamA: string;
  teamB: string;
  candidates: DrawCandidate[];
  selected: string[];
  manualZmap: Record<string, number>;
}) {
  const router = useRouter();
  const [nameA, setNameA] = useState(teamA);
  const [nameB, setNameB] = useState(teamB);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(selected));
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(manualZmap).map(([id, zmap]) => [id, String(zmap)])),
  );
  const [pending, startTransition] = useTransition();

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? candidates.filter((c) => c.name.toLowerCase().includes(q)) : candidates;
  }, [candidates, query]);
  const manual = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [id, value] of Object.entries(manualInput)) {
      const zmap = parseManualZmap(value);
      if (zmap != null) out[id] = zmap;
    }
    return out;
  }, [manualInput]);
  const pots = useMemo(
    () => potsFor(withManualZmap(candidates.filter((c) => picked.has(c.profileId)), manual)),
    [candidates, picked, manual],
  );
  const missing = pots.filter((rider) => rider.zmap == null).map((rider) => rider.name);
  const needsInput = useMemo(() => new Set(candidates.filter((c) => c.zmap == null).map((c) => c.profileId)), [candidates]);

  const toggle = (id: string) => {
    setSaved(false);
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = () =>
    saveDrawSelection(eventId, { teamA: nameA, teamB: nameB, profileIds: [...picked], manualZmap: manual });

  const onSave = () =>
    startTransition(async () => {
      setError(null);
      const result = await save();
      if (!result.ok) setError(result.error);
      else setSaved(true);
    });

  const onSignups = () =>
    startTransition(async () => {
      setError(null);
      setNotice(null);
      const result = await fetchZwiftSignups(eventId);
      if (!result.ok) return setError(result.error);
      const known = new Set(candidates.map((c) => c.profileId));
      const ids = result.profileIds.filter((id) => known.has(id));
      const added = ids.filter((id) => !picked.has(id)).length;
      setPicked((current) => new Set([...current, ...ids]));
      if (added > 0) setSaved(false);
      setNotice(
        [
          `${result.profileIds.length + result.unknown.length} aangemeld, ${added} nieuw`,
          result.unknown.length ? `zonder profiel: ${result.unknown.join(", ")}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      );
    });

  const onDraw = () =>
    startTransition(async () => {
      setError(null);
      const stored = await save();
      if (!stored.ok) return setError(stored.error);
      const drawn = await startDraw(eventId);
      if (!drawn.ok) return setError(drawn.error);
      router.replace(`/events/${eventId}/loting?show=1`);
      router.refresh();
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-sm">
            <span className="font-medium">Team 1</span>
            <input
              value={nameA}
              maxLength={60}
              onChange={(e) => (setNameA(e.target.value), setSaved(false))}
              className="h-10 w-full rounded-md border bg-background px-3"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Team 2</span>
            <input
              value={nameB}
              maxLength={60}
              onChange={(e) => (setNameB(e.target.value), setSaved(false))}
              className="h-10 w-full rounded-md border bg-background px-3"
            />
          </label>
        </div>
        <Button type="button" variant="outline" onClick={onSignups} disabled={pending} className="w-full">
          <Download />
          Aanmeldingen van Zwift
        </Button>
        {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Zoek een lid"
          aria-label="Zoek een lid"
          className="h-10 w-full rounded-md border bg-background px-3 text-sm"
        />
        <ul className="max-h-[28rem] divide-y overflow-y-auto rounded-md border bg-card">
          {visible.map((candidate) => {
            const on = picked.has(candidate.profileId);
            return (
              <li key={candidate.profileId}>
                <label
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm",
                    on && "bg-primary/10 font-medium",
                  )}
                >
                  <input type="checkbox" checked={on} onChange={() => toggle(candidate.profileId)} className="size-4" />
                  <span className="min-w-0 flex-1 truncate">{candidate.name}</span>
                  {candidate.roster && <span className="shrink-0 text-xs text-muted-foreground">geen account</span>}
                  <span className="tabular-nums text-muted-foreground">{fmt(candidate.zmap)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Potten</h2>
          <span className="text-sm text-muted-foreground">{picked.size} renners</span>
        </div>
        {pots.length === 0 ? (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Nog geen renners gekozen.</p>
        ) : (
          <ol className="space-y-2">
            {Array.from({ length: Math.ceil(pots.length / 2) }, (_, i) => pots.slice(i * 2, i * 2 + 2)).map((pair) => (
              <li key={pair[0].pot} className="flex items-center gap-3 rounded-md border bg-card px-3 py-2 text-sm">
                <span className="w-12 shrink-0 text-xs font-semibold uppercase text-muted-foreground">Pot {pair[0].pot}</span>
                <span className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                  {pair.map((rider) => (
                    <span key={rider.profileId} className="flex min-w-0 items-center justify-between gap-2">
                      <span className="truncate">{rider.name}</span>
                      {needsInput.has(rider.profileId) ? (
                        <input
                          inputMode="decimal"
                          value={manualInput[rider.profileId] ?? ""}
                          onChange={(e) => {
                            setSaved(false);
                            setManualInput((current) => ({ ...current, [rider.profileId]: e.target.value }));
                          }}
                          placeholder="zMAP"
                          aria-label={`zMAP van ${rider.name}`}
                          className={cn(
                            "h-7 w-16 rounded-md border bg-background px-2 text-right tabular-nums",
                            rider.zmap == null && "border-destructive",
                          )}
                        />
                      ) : (
                        <span className="tabular-nums text-muted-foreground">{fmt(rider.zmap)}</span>
                      )}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        )}
        {missing.length > 0 && <p className="text-sm text-destructive">Geen zMAP: {missing.join(", ")}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={onSave} disabled={pending}>
            {saved ? "Opgeslagen" : "Opslaan"}
          </Button>
          <Button type="button" onClick={onDraw} disabled={pending || picked.size < 2 || missing.length > 0}>
            <Shuffle />
            Loting starten
          </Button>
        </div>
      </section>
    </div>
  );
}
