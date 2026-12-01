"use client";

// Rennerkiezer plus tabbalk. Staat in de layout, die niet opnieuw rendert bij
// navigatie — daarom leest dit component de gekozen renner zelf uit de query.

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Check, ChevronDown, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { TRAINER_SECTIONS } from "../../../_components/nav-config";
import { SectionNav } from "../../_components/section-nav";
import type { TrainerRider } from "../_data";

/**
 * De beoordelen-badge telt álle toegewezen leden, niet alleen de gekozen renner:
 * uit de doorlichting van 2026-08-20 bleek dat er 55 bevestigde beoordelingen
 * lagen met twee reacties, en de meest waarschijnlijke reden is dat een trainer
 * elk lid apart moest aanklikken om te ontdekken dat er iets wachtte.
 */
const REVIEW_HREF = "/zwbeter-worden/trainer/beoordelen";
/** Vergelijken gaat net als beoordelen over alle leden, zonder rennerfilter. */
const COMPARE_HREF = "/zwbeter-worden/trainer/vergelijken";
/** De doelen-badge telt de gekozen renner; de kiezer toont het per renner. */
const GOALS_HREF = "/zwbeter-worden/trainer/doelen";

export function TrainerNav({ riders }: { riders: TrainerRider[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);

  // Zelfde terugvalregel als resolveAthleteId op de server: een onbekende renner
  // in de URL valt terug op de eerste.
  const requested = searchParams.get("athlete");
  const selected = riders.find((rider) => rider.id === requested) ?? riders[0];
  const totalPending = riders.reduce((sum, rider) => sum + rider.pendingReviews, 0);
  // Concept dat ligt of ritten die niet binnenkomen: zonder ingreep van de
  // trainer verandert er niets, dus de kiezer verraadt het ook dichtgeklapt.
  const needsAttention = riders.filter(
    (rider) => rider.staleDrafts > 0 || rider.unreadableRides > 0,
  ).length;
  if (!selected) return null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card p-2">
        <div
          className="relative"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
          }}
        >
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className="tg-link tg-zwbeter flex min-h-11 items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-semibold transition hover:bg-accent"
          >
            {selected.name}
            {needsAttention > 0 ? (
              <span
                className="size-2 rounded-full bg-destructive"
                aria-label={
                  needsAttention === 1 ? "1 renner vraagt aandacht" : `${needsAttention} renners vragen aandacht`
                }
              />
            ) : null}
            <ChevronDown
              className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")}
            />
          </button>

          {open ? (
            <div className="absolute left-0 top-full z-20 mt-1 max-h-96 w-80 overflow-y-auto rounded-lg border bg-popover text-popover-foreground shadow-lg">
              <ul className="divide-y">
                {riders.map((rider) => (
                  <li key={rider.id}>
                    <Link
                      href={`${pathname}?athlete=${rider.id}`}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "block p-3 transition hover:bg-muted/50",
                        rider.id === selected.id && "bg-primary/10",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="flex min-w-0 items-center gap-1.5 truncate font-medium">
                          {rider.id === selected.id ? (
                            <Check className="size-3.5 shrink-0 text-primary" />
                          ) : null}
                          {rider.name}
                        </p>
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          {rider.zrlCategory ?? "-"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        FTP {rider.ftpLabel} - {rider.distanceLabel} - CTL {rider.ctlLabel} - Form{" "}
                        {rider.tsbLabel}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-xs font-medium",
                            rider.advicePill,
                          )}
                        >
                          {rider.adviceLabel}
                        </span>
                        {rider.pendingReviews > 0 ? (
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                            {rider.pendingReviews} te beoordelen
                          </span>
                        ) : null}
                        {rider.goalsAwaitingPlan > 0 ? (
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                            {rider.goalsAwaitingPlan === 1
                              ? "1 doel zonder schema"
                              : `${rider.goalsAwaitingPlan} doelen zonder schema`}
                          </span>
                        ) : null}
                        {rider.staleDrafts > 0 ? (
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                            {rider.staleDrafts === 1
                              ? "Concept wacht"
                              : `${rider.staleDrafts} concepten wachten`}
                          </span>
                        ) : null}
                        {rider.unreadableRides > 0 ? (
                          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                            Ritten onleesbaar
                          </span>
                        ) : null}
                        {rider.openChatMessages > 0 ? (
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                            {rider.openChatMessages} in de chat
                          </span>
                        ) : null}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <p className="text-sm text-muted-foreground">
          FTP {selected.ftpLabel} -{" "}
          {selected.zrlCategory ? `ZRL ${selected.zrlCategory}` : "Geen ZRL-categorie"} - CTL{" "}
          {selected.ctlLabel} - Form {selected.tsbLabel}
        </p>
        <span
          className={cn("rounded-full px-2 py-0.5 text-xs font-medium", selected.advicePill)}
        >
          {selected.adviceLabel}
        </span>
        {selected.staleDrafts > 0 ? (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
            {selected.staleDrafts === 1 ? "Concept wacht" : `${selected.staleDrafts} concepten wachten`}
          </span>
        ) : null}
        {selected.unreadableRides > 0 ? (
          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
            Ritten onleesbaar
          </span>
        ) : null}
        <Link
          href={`/leden/${selected.id}`}
          className="ml-auto inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          Profiel <ExternalLink className="size-3" />
        </Link>
      </div>

      <SectionNav
        exactHref="/zwbeter-worden/trainer"
        items={TRAINER_SECTIONS.map((section) => {
          const isReview = section.href === REVIEW_HREF;
          return {
            href: section.href,
            label: section.label,
            // De wachtrij gaat over alle leden; een rennerfilter zou hem juist
            // weer versmallen tot wat de trainer al niet zag.
            query: isReview || section.href === COMPARE_HREF ? undefined : `athlete=${selected.id}`,
            badge: isReview
              ? totalPending
              : section.href === GOALS_HREF
                ? selected.goalsAwaitingPlan
                : undefined,
          };
        })}
      />
    </div>
  );
}
