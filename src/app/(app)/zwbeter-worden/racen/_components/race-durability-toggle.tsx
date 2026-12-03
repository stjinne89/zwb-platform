"use client";

import { useState, useTransition } from "react";
import { setRaceDurabilityTest } from "../_actions";

export function DurabilityTestToggle({ eventId, ticked }: { eventId: string; ticked: boolean }) {
  const [on, setOn] = useState(ticked);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-1">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className="size-4"
          checked={on}
          disabled={pending}
          onChange={(event) => {
            const next = event.target.checked;
            setOn(next);
            setFailed(false);
            startTransition(async () => {
              const result = await setRaceDurabilityTest(eventId, next).catch(() => ({ ok: false }));
              if (!result.ok) {
                setOn(!next);
                setFailed(true);
              }
            });
          }}
        />
        Telt als durability-test
      </label>
      {failed && <p className="text-xs text-destructive">Opslaan lukte niet.</p>}
    </div>
  );
}
