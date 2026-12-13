/** Sorting, filtering and paging for the app's tables. Display only: no statistics here. */

export type Cell = string | number | boolean | null;
export type SortDirection = "ascending" | "descending";

const collator = new Intl.Collator("en", { numeric: true });

/** Numbers by value; text in natural order, so "GT9" comes before "GT10". */
export function compareCells(a: Cell, b: Cell): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return collator.compare(String(a), String(b));
}

/** A sorted copy. Rows with equal values keep their order; missing values go last either way. */
export function sortRows<T>(
  rows: readonly T[],
  value: (row: T) => Cell,
  direction: SortDirection,
): T[] {
  const sign = direction === "ascending" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, key: value(row) }))
    .sort((x, y) => {
      if (x.key === null || y.key === null) {
        return (x.key === null ? 1 : 0) - (y.key === null ? 1 : 0) || x.index - y.index;
      }
      return sign * compareCells(x.key, y.key) || x.index - y.index;
    })
    .map(({ row }) => row);
}

/** The rows whose text contains every word of the query, ignoring case. */
export function filterRows<T>(rows: readonly T[], query: string, text: (row: T) => string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter((row) => {
    const haystack = text(row).toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** One page of rows. Pages count from 1; a page past either end shows the nearest page.
 *  first and last number the rows shown, from 1, and are 0 when there are none. */
export function pageOf<T>(
  rows: readonly T[],
  page: number,
  size = 25,
): { rows: T[]; page: number; pages: number; first: number; last: number } {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Math.floor(page)), pages);
  const start = (current - 1) * size;
  const shown = rows.slice(start, start + size);
  return {
    rows: shown,
    page: current,
    pages,
    first: shown.length > 0 ? start + 1 : 0,
    last: start + shown.length,
  };
}
