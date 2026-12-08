"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { MemberLink } from "@/components/member-link";
import {
  DEFAULT_SPLIT_SORT,
  formatGap,
  formatSplit,
  nextSplitSort,
  sortSplitRows,
  type ClubSplitRow,
  type SplitSort,
  type SplitSortKey,
} from "@/lib/zrl-live/club-splits-view";
import type { ClubSplitView } from "@/lib/zrl-live/club-splits-load";
import { cn } from "@/lib/utils";

/** Onderlinge tijden van een raceweek: per route één tabel, elke kolom sorteerbaar. */
export function ClubSplits({ tables, meId }: { tables: ClubSplitView[]; meId: string | null }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Onderlinge tijden</h2>
      {tables.map((table) => (
        <ClubSplitTable key={table.key} table={table} meId={meId} />
      ))}
    </section>
  );
}

function ClubSplitTable({ table, meId }: { table: ClubSplitView; meId: string | null }) {
  const [sort, setSort] = useState<SplitSort>(DEFAULT_SPLIT_SORT);
  const rows = useMemo(() => sortSplitRows(table.rows, sort), [table.rows, sort]);
  // Plek op eindtijd blijft staan, ook als op een andere kolom gesorteerd is.
  const position = useMemo(() => new Map(table.rows.map((row, index) => [row.zwiftId, index + 1])), [table.rows]);
  const best = useMemo(
    () => [
      ...table.columns.map((_, index) => minOf(table.rows.map((row) => row.splits[index]))),
      minOf(table.rows.map((row) => row.finish)),
    ],
    [table],
  );

  const header = (key: SplitSortKey, label: string, align: "left" | "right", className?: string) => {
    const active = sort.key === key;
    return (
      <th
        key={String(key)}
        scope="col"
        className={cn("px-2 py-1.5 font-medium", align === "left" ? "text-left" : "text-right", className)}
        aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          onClick={() => setSort((current) => nextSplitSort(current, key))}
          className={cn(
            "inline-flex min-h-8 items-center gap-0.5 rounded hover:text-foreground",
            align === "right" && "flex-row-reverse",
            active && "text-foreground",
          )}
        >
          {label}
          {active && (sort.direction === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
        </button>
      </th>
    );
  };

  const time = (value: number | null, fastest: number | null, strong = false) =>
    value == null ? (
      <span className="text-muted-foreground">–</span>
    ) : (
      <>
        <span className={cn("block", strong && "font-semibold")}>{formatSplit(value)}</span>
        {fastest != null && value - fastest >= 0.05 && (
          <span className="block text-[11px] text-muted-foreground">{formatGap(value - fastest)}</span>
        )}
      </>
    );

  return (
    <div className="space-y-1.5">
      <h3 className="text-sm font-medium">{table.title}</h3>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-xs tabular-nums">
          <thead className="text-muted-foreground">
            <tr className="border-b">
              {header("position", "#", "right", "w-8")}
              {header("name", "Renner", "left")}
              {header("team", "Team", "left")}
              {table.columns.map((column, index) => header(index, column.name, "right", "whitespace-nowrap"))}
              {header("finish", "Finish", "right")}
            </tr>
          </thead>
          <tbody>
            {rows.map((row: ClubSplitRow) => (
              <tr
                key={row.zwiftId}
                className={cn("border-b align-top last:border-0", row.profileId === meId && "bg-primary/15")}
              >
                <td className="px-2 py-1.5 text-right text-muted-foreground">{position.get(row.zwiftId)}</td>
                <td className={cn("max-w-44 truncate px-2 py-1.5", row.profileId === meId && "font-semibold")}>
                  <MemberLink id={row.profileId}>{row.name}</MemberLink>
                </td>
                <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{row.team ?? "–"}</td>
                {row.splits.map((split, index) => (
                  <td key={index} className="px-2 py-1.5 text-right">
                    {time(split, best[index])}
                  </td>
                ))}
                <td className="px-2 py-1.5 text-right">{time(row.finish, best[table.columns.length], true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function minOf(values: Array<number | null>): number | null {
  const present = values.filter((value): value is number => value != null);
  return present.length > 0 ? Math.min(...present) : null;
}
