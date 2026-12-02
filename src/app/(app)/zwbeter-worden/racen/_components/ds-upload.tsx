"use client";

// Een opname van de Director Sportif (ds-capture-….ndjson.gz) inlezen: de
// browser rekent hem door, alleen de eigen uitkomsten gaan naar de server.

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { analyse as analyseDraft, readCapture } from "@/lib/ds/capture-draft.mjs";
import { analyseRace } from "@/lib/ds/capture-race.mjs";
import type { DsCardItem } from "@/lib/ds/race-card";
import { summariseCapture } from "@/lib/ds/ride-summary";
import { deleteDsRideAction, saveDsRideAction } from "../_actions";

/** Groter dan dit (uitgepakt) is geen opname van één race. */
const MAX_TEXT = 200 * 1024 * 1024;

async function readText(file: File): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const gzip = head[0] === 0x1f && head[1] === 0x8b;
  if (!gzip) return file.text();
  const stream = file.stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

/** De racekaart van het kalenderevent (sprints en KOM's); zonder kaart valt dat deel weg. */
async function loadCard(eventId: string | null): Promise<DsCardItem[] | null> {
  if (!eventId) return null;
  try {
    const response = await fetch(`/api/events/${eventId}/racekaart`, { cache: "no-store" });
    if (!response.ok) return null;
    const card = (await response.json()) as { items?: DsCardItem[] };
    return Array.isArray(card.items) ? card.items : null;
  } catch {
    return null;
  }
}

export function DsUpload({ zwiftEventId, eventId, replace }: { zwiftEventId: string; eventId: string | null; replace?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();

  async function onFile(file: File) {
    setError(null);
    setBusy(true);
    try {
      const text = await readText(file);
      if (text.length > MAX_TEXT) throw new Error("Dit bestand is te groot.");
      let capture;
      try {
        capture = readCapture(text);
      } catch {
        throw new Error("Dit is geen opname van de Director Sportif.");
      }
      const card = await loadCard(eventId);
      const summary = summariseCapture(analyseRace(capture, card ? { items: card } : null), analyseDraft(capture));
      if (!summary) throw new Error("In deze opname staan geen eigen gegevens van een race.");
      const result = await saveDsRideAction(zwiftEventId, summary);
      if (!result.ok) throw new Error(result.error);
      startTransition(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inlezen lukte niet.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  function onDelete() {
    setError(null);
    startTransition(async () => {
      const result = await deleteDsRideAction(zwiftEventId);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  const working = busy || pending;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={input}
        type="file"
        accept=".gz,.ndjson,application/gzip"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void onFile(file);
        }}
      />
      <Button type="button" variant={replace ? "outline" : "default"} size="sm" disabled={working} onClick={() => input.current?.click()}>
        <Upload aria-hidden />
        {busy ? "Inlezen…" : replace ? "Andere opname" : "Opname uploaden"}
      </Button>
      {replace && (
        <Button type="button" variant="ghost" size="sm" disabled={working} onClick={onDelete}>
          <Trash2 aria-hidden />
          Weghalen
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
