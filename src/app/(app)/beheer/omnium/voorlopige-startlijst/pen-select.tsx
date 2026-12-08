"use client";

import { useOptimistic, useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import { setProvisionalPen } from "./_actions";

/** Pen van een renner met de hand kiezen (0390/0391); "Auto" volgt profiel en categorie. */
export function PenSelect({
  seasonId,
  zwiftId,
  name,
  leagues,
  autoPen,
  override,
}: {
  seasonId: string;
  zwiftId: string;
  name: string;
  leagues: readonly string[];
  autoPen: string | null;
  override: string | null;
}) {
  const [value, setValue] = useOptimistic(override ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function change(next: string) {
    setError(null);
    startTransition(async () => {
      setValue(next);
      const res = await setProvisionalPen(seasonId, zwiftId, next || null);
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <select
      value={value}
      onChange={(event) => change(event.target.value)}
      disabled={pending}
      title={error ?? undefined}
      aria-label={`Pen van ${name}`}
      className={cn(
        "mr-1 h-6 rounded border bg-background px-0.5 align-middle text-xs",
        value && "border-primary font-medium",
        error && "border-destructive",
      )}
    >
      <option value="">Auto{autoPen ? ` (${autoPen})` : ""}</option>
      {leagues.map((league) => (
        <option key={league} value={league}>
          {league}
        </option>
      ))}
    </select>
  );
}
