"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { MemberLink } from "@/components/member-link";
import { DEV_SOURCE_LABEL } from "@/lib/omnium/development";
import {
  sortStartlist,
  type ProvisionalBlock,
  type ProvisionalRider,
  type StartlistSortKey,
} from "@/lib/omnium/provisional-startlist";
import { zValueSourceLabel, type ZValue } from "@/lib/teams/zrl-ranking";
import { cn } from "@/lib/utils";
import { PenSelect } from "./pen-select";

// De tabel van de voorlopige startlijst, sorteerbaar per kolom binnen elke pen
// (eigenaar, 2026-12-08: "ik wil kunnen sorteren op kolom"). Nog eens tikken
// draait de volgorde om.

const COLUMNS: Array<{ key: StartlistSortKey; label: string; align: "left" | "center" | "right" }> = [
  { key: "name", label: "Renner", align: "left" },
  { key: "zwift", label: "Zwift", align: "center" },
  { key: "wtrl", label: "WTRL", align: "center" },
  { key: "zrs", label: "ZRS", align: "right" },
  { key: "zftp", label: "zFTP", align: "right" },
  { key: "zmap", label: "zMAP", align: "right" },
  { key: "dev", label: "Dev", align: "center" },
];

function wkg(value: number | null | undefined) {
  return value == null ? "-" : value.toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function devTitle(rider: ProvisionalRider) {
  if (rider.dev == null) return "Onbekend";
  const verdict = rider.dev ? "Dev" : "Geen Dev";
  const source = rider.devSource === "estimate" ? "geschat" : rider.devSource ? DEV_SOURCE_LABEL[rider.devSource] : "";
  return source ? `${verdict} · ${source}` : verdict;
}

export function StartlistTable({
  blocks,
  editable,
  seasonId,
  leagues,
}: {
  blocks: ProvisionalBlock[];
  /** Keuzevakje voor de pen: vóór de inschrijving, met een seizoen. */
  editable: boolean;
  seasonId: string | null;
  leagues: readonly string[];
}) {
  const [sort, setSort] = useState<{ key: StartlistSortKey; reverse: boolean }>({ key: "zftp", reverse: false });

  function choose(key: StartlistSortKey) {
    setSort((current) => ({ key, reverse: current.key === key ? !current.reverse : false }));
  }

  return (
    <table className="w-full text-xs tabular-nums sm:text-sm">
      <thead className="text-muted-foreground">
        <tr className="border-b">
          {COLUMNS.map((column) => {
            const active = sort.key === column.key;
            const Arrow = sort.reverse ? ArrowUp : ArrowDown;
            return (
              <th
                key={column.key}
                className={cn(
                  "py-1 font-medium",
                  column.key === "name" ? "pr-2 text-left" : column.key === "dev" ? "pl-1 text-center sm:pl-2" : "px-[3px] sm:px-2",
                  column.align === "center" && "text-center",
                  column.align === "right" && "text-right",
                )}
                aria-sort={active ? (sort.reverse ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() => choose(column.key)}
                  className={cn(
                    "inline-flex min-h-8 items-center gap-0.5 rounded hover:text-foreground",
                    column.align === "right" && "flex-row-reverse",
                    active && "text-foreground",
                  )}
                >
                  {column.label}
                  {active && <Arrow className="size-3" />}
                </button>
              </th>
            );
          })}
        </tr>
      </thead>
      {blocks.map((block) => {
        const riders = sortStartlist(block.riders, sort.key, sort.reverse);
        const dev = riders.filter((rider) => rider.dev === true).length;
        return (
          <tbody key={block.name}>
            <tr className="border-t-2 border-foreground/40">
              <th colSpan={COLUMNS.length} className="py-1.5 text-left">
                <span className="font-semibold">{block.pen ? `Pen ${block.name}` : block.name}</span>
                <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">{riders.length}</span>
                {block.pen && dev > 0 && (
                  <span className="ml-2 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {dev} Dev
                  </span>
                )}
              </th>
            </tr>
            {riders.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="py-1 text-muted-foreground">
                  -
                </td>
              </tr>
            )}
            {riders.map((rider, index) => (
              <tr key={rider.key} className={cn("border-b last:border-0", !block.pen && "text-muted-foreground")}>
                <td className="w-full max-w-0 truncate py-1 pr-2">
                  {block.pen && (
                    <span className="mr-1 inline-block w-4 text-right text-muted-foreground sm:mr-1.5 sm:w-5">{index + 1}</span>
                  )}
                  {editable && seasonId && (
                    <PenSelect
                      seasonId={seasonId}
                      zwiftId={rider.zwiftId}
                      name={rider.name}
                      leagues={leagues}
                      autoPen={rider.autoPen}
                      override={rider.override}
                    />
                  )}
                  <MemberLink id={rider.profileId} className="font-medium">
                    {rider.name}
                  </MemberLink>
                  {!rider.profileId && <span className="ml-1 hidden text-muted-foreground sm:inline">· geen account</span>}
                </td>
                <td className="px-[3px] py-1 text-center sm:px-2">{rider.zwiftCategory ?? "-"}</td>
                <td
                  className={cn(
                    "px-[3px] py-1 text-center italic sm:px-2",
                    rider.wtrlCategory && rider.zwiftCategory && rider.wtrlCategory !== rider.zwiftCategory.replace("+", "")
                      ? "font-semibold text-amber-700 dark:text-amber-400"
                      : "text-muted-foreground",
                  )}
                >
                  {rider.wtrlCategory ?? "-"}
                </td>
                <td className="px-[3px] py-1 text-right sm:px-2">{rider.zrs != null ? Math.round(rider.zrs) : "-"}</td>
                <ZCell value={rider.zftp} />
                <ZCell value={rider.zmap} />
                <td className="py-1 pl-1 text-center sm:pl-2">
                  {rider.dev == null ? (
                    <span className="text-muted-foreground">-</span>
                  ) : (
                    <span
                      className={rider.dev ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}
                      title={devTitle(rider)}
                    >
                      {rider.dev ? "✓" : "✗"}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        );
      })}
    </table>
  );
}

function ZCell({ value }: { value: ZValue | null }) {
  return (
    <td className="px-[3px] py-1 text-right sm:px-2">
      {value ? (
        <span className={cn(value.source === "wtrl" && "italic text-muted-foreground")} title={zValueSourceLabel(value)}>
          {wkg(value.value)}
        </span>
      ) : (
        "-"
      )}
    </td>
  );
}
