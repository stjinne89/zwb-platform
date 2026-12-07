import Link from "next/link";
import { Fragment } from "react";
import { cn } from "@/lib/utils";

/** Vanaf hoeveel dagen oud een bron als verouderd geldt. */
const STALE_DAYS = 3;

export type FreshnessSource = {
  label: string;
  /** Moment waarop deze bron voor het laatst iets opleverde. */
  at: string | Date | null;
  /** De bron levert alleen een kalenderdag, geen werkelijk tijdstip. */
  dateOnly?: boolean;
  /** Waar het lid het ophalen zelf kan starten; gelinkt zodra de bron verouderd is. */
  href?: string;
};

function toDate(value: string | Date | null, dateOnly = false): Date | null {
  if (!value) return null;
  const date =
    typeof value === "string" && dateOnly && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T12:00:00Z`)
      : value instanceof Date
        ? value
        : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function amsterdamDayNumber(date: Date) {
  const [year, month, day] = date
    .toLocaleDateString("en-CA", { timeZone: "Europe/Amsterdam" })
    .split("-")
    .map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

export function freshnessDaysAgo(date: Date, now: Date = new Date()) {
  return amsterdamDayNumber(now) - amsterdamDayNumber(date);
}

export function formatFreshnessMoment(
  date: Date,
  dateOnly = false,
  now: Date = new Date(),
) {
  const days = freshnessDaysAgo(date, now);
  if (days <= 0) {
    if (dateOnly) return "vandaag";
    return `vandaag ${date.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}`;
  }
  if (days === 1) return "gisteren";
  const stamp = date.toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
  return `${stamp} (${days} dagen geleden)`;
}

/**
 * Eén klein regeltje met per bron wanneer er voor het laatst data binnenkwam.
 * Zonder dit leest een leeg paneel als "kapot", terwijl de bron simpelweg al
 * dagen niets meer levert. Een verouderde bron kleurt rood en linkt naar de
 * plek waar je het ophalen zelf start.
 */
export function FreshnessLine({
  sources,
  className,
}: {
  sources: FreshnessSource[];
  className?: string;
}) {
  if (sources.length === 0) return null;
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      Laatst bijgewerkt:{" "}
      {sources.map((source, index) => {
        const date = toDate(source.at, source.dateOnly);
        const stale = date ? freshnessDaysAgo(date) >= STALE_DAYS : true;
        const text = `${source.label} ${date ? formatFreshnessMoment(date, source.dateOnly) : "nog niets"}`;
        return (
          <Fragment key={source.label}>
            {index > 0 && " · "}
            {stale && source.href ? (
              <Link
                href={source.href}
                className="font-medium text-destructive underline underline-offset-2"
              >
                {text}
              </Link>
            ) : (
              <span className={cn("tabular-nums", stale && "font-medium text-destructive")}>
                {text}
              </span>
            )}
          </Fragment>
        );
      })}
    </p>
  );
}
