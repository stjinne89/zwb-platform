// Sorteren en opmaken van de onderlinge tijden (club-splits.ts), los van de
// routetabel, zodat de tabel in de browser die niet hoeft mee te laden.

export type ClubSplitRow = {
  zwiftId: string;
  profileId: string;
  name: string;
  team: string | null;
  /** Seconden vanaf de eigen start, per kolom; null als de passage ontbreekt. */
  splits: Array<number | null>;
  finish: number;
};

export type SplitSortKey = "position" | "name" | "team" | "finish" | number;
export type SplitSort = { key: SplitSortKey; direction: "asc" | "desc" };

export const DEFAULT_SPLIT_SORT: SplitSort = { key: "finish", direction: "asc" };

/** Zelfde kolom: omdraaien; andere kolom: oplopend (snelste of A eerst). */
export function nextSplitSort(current: SplitSort, key: SplitSortKey): SplitSort {
  if (current.key === key) return { key, direction: current.direction === "asc" ? "desc" : "asc" };
  return { key, direction: "asc" };
}

/** Sorteert de rijen; een ontbrekende waarde staat altijd onderaan. */
export function sortSplitRows(rows: readonly ClubSplitRow[], sort: SplitSort): ClubSplitRow[] {
  const value = (row: ClubSplitRow): number | string | null => {
    if (sort.key === "name") return row.name;
    if (sort.key === "team") return row.team;
    if (sort.key === "finish" || sort.key === "position") return row.finish;
    return row.splits[sort.key] ?? null;
  };
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    if (left == null || right == null) {
      if (left == null && right == null) return a.finish - b.finish;
      return left == null ? 1 : -1;
    }
    const diff =
      typeof left === "string" || typeof right === "string"
        ? String(left).localeCompare(String(right), "nl")
        : left - right;
    return diff * sign || a.finish - b.finish;
  });
}

/** 44:54.3, of 1:02:05.0 vanaf een uur. */
export function formatSplit(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const hours = Math.floor(tenths / 36000);
  const minutes = Math.floor((tenths % 36000) / 600);
  const rest = ((tenths % 600) / 10).toFixed(1).padStart(4, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/** +18.8 of +1:09.2. */
export function formatGap(seconds: number): string {
  return seconds < 59.95 ? `+${seconds.toFixed(1)}` : `+${formatSplit(seconds)}`;
}
