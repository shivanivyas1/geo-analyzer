import type { SortDirection } from "../table";

/** A column header that sorts its table. Screen readers hear the order from aria-sort. */
export function SortHeader({
  label,
  active,
  direction,
  onSort,
  numeric = false,
}: {
  label: string;
  active: boolean;
  direction: SortDirection;
  onSort: () => void;
  numeric?: boolean;
}) {
  const icon = <SortIcon state={active ? direction : null} />;
  return (
    <th scope="col" aria-sort={active ? direction : undefined} className={numeric ? "num" : ""}>
      <button
        type="button"
        onClick={onSort}
        className="-mx-1 inline-flex items-center gap-1 rounded-ctl px-1 font-semibold text-ink hover:bg-side focus-visible:outline-2 focus-visible:outline-ink"
      >
        {numeric && icon}
        {label}
        {!numeric && icon}
      </button>
    </th>
  );
}

function SortIcon({ state }: { state: SortDirection | null }) {
  return (
    <svg
      viewBox="0 0 12 12"
      aria-hidden="true"
      className={`size-3 shrink-0 ${state ? "text-ink" : "text-ink-3"}`}
    >
      {state !== "descending" && (
        <path
          d="M3.5 5 6 2.5 8.5 5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {state !== "ascending" && (
        <path
          d="M3.5 7 6 9.5 8.5 7"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
