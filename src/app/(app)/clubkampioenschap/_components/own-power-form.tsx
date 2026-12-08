"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { reportOwnPower } from "../_actions";

const field = "w-24 rounded-md border bg-background px-2 py-1.5 text-sm";

export function OwnPowerForm({ seasonId, zftp, zmap }: { seasonId: string; zftp: number | null; zmap: number | null }) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        start(async () => {
          const r = await reportOwnPower(data);
          setMessage(r.ok ? "Opgeslagen." : r.error);
          if (r.ok) router.refresh();
        });
      }}
    >
      <input type="hidden" name="season_id" value={seasonId} />
      <label className="space-y-1 text-sm">
        <span className="block text-muted-foreground">zFTP (W/kg)</span>
        <input name="zftp_wkg" inputMode="decimal" required defaultValue={zftp?.toFixed(2) ?? ""} className={field} />
      </label>
      <label className="space-y-1 text-sm">
        <span className="block text-muted-foreground">zMAP (W/kg)</span>
        <input name="zmap_wkg" inputMode="decimal" required defaultValue={zmap?.toFixed(2) ?? ""} className={field} />
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Bezig…" : "Opslaan"}</Button>
      {message && <p role="status" className="w-full text-sm">{message}</p>}
    </form>
  );
}
