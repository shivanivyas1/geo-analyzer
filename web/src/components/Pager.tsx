import { formatCount } from "../format";

const BUTTON =
  "rounded-ctl border border-line-strong bg-white px-2.5 py-1 font-semibold text-ink hover:border-ink disabled:cursor-default disabled:border-line disabled:text-ink-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink";

/** Which rows a table shows, out of how many, with Previous and Next when there is more than
 *  one page. */
export function Pager({
  first,
  last,
  total,
  page,
  pages,
  onPage,
}: {
  first: number;
  last: number;
  total: number;
  page: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  return (
    <nav aria-label="Pages" className="mt-3 flex items-center justify-end gap-2 text-[13px]">
      <span className="mr-1 text-ink-2">
        {total === 0
          ? "No rows"
          : `Rows ${formatCount(first)}–${formatCount(last)} of ${formatCount(total)}`}
      </span>
      {pages > 1 && (
        <>
          <button
            type="button"
            className={BUTTON}
            disabled={page === 1}
            onClick={() => onPage(page - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={page === pages}
            onClick={() => onPage(page + 1)}
          >
            Next
          </button>
        </>
      )}
    </nav>
  );
}
