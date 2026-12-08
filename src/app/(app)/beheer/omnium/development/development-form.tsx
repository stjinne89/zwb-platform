"use client";
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { manageDevelopment } from "./_actions";

export function DevelopmentForm({ children, label, variant, className }: { children: ReactNode; label: string; variant?: "outline"; className?: string }) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className={className ?? "space-y-2"}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        start(async () => {
          const r = await manageDevelopment(data);
          setMessage(r.ok ? r.message : r.error);
          if (r.ok) router.refresh();
        });
      }}
    >
      <fieldset disabled={pending} className="contents">
        {children}
        <Button type="submit" size="sm" variant={variant}>{pending ? "Bezig…" : label}</Button>
      </fieldset>
      {message && <p role="status" className="text-sm">{message}</p>}
    </form>
  );
}
