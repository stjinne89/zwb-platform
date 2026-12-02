"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { closeMeetcheckSignal } from "@/components/meetcheck/actions";
import { MEETCHECK_NOTE_MAX } from "@/lib/meetcheck/text";

/** Opgelost, of afsluiten met een toelichting. */
export function MeetcheckClose({ id }: { id: string }) {
  const [explaining, setExplaining] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const close = (reason: "opgelost" | "toelichting") =>
    startTransition(async () => {
      setError(null);
      const result = await closeMeetcheckSignal(id, reason, reason === "toelichting" ? note : undefined);
      if (!result.ok) setError(result.error);
    });

  return (
    <div className="mt-2 space-y-2">
      {explaining ? (
        <>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={MEETCHECK_NOTE_MAX}
            rows={2}
            aria-label="Toelichting"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={pending || !note.trim()} onClick={() => close("toelichting")}>
              Opslaan
            </Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => setExplaining(false)}>
              Annuleren
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={pending} onClick={() => close("opgelost")}>
            Opgelost
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => setExplaining(true)}>
            Toelichting
          </Button>
        </div>
      )}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
