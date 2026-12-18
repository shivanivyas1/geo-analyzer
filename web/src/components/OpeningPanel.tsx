import { megabytes } from "../python/geoFiles";
import { FILE_DATASET, type OpeningProgress, type Transfer } from "../python/protocol";

type RowState = "done" | "active" | "waiting";

const MARK: Record<RowState, string> = { done: "✓", active: "●", waiting: "○" };
const SPOKEN: Record<RowState, string> = {
  done: "done",
  active: "in progress",
  waiting: "waiting",
};

function amount(transfer: Transfer | null): string {
  if (!transfer || transfer.received === 0) return "";
  if (transfer.total === null) return ` ${megabytes(transfer.received, 1)} MB`;
  return ` ${megabytes(transfer.received, 1)} of ${megabytes(transfer.total, 1)} MB`;
}

const transferState = (transfer: Transfer | null): RowState =>
  transfer?.done ? "done" : transfer ? "active" : "waiting";

/** What happens while a GEO series opens, one row per stage. */
export function OpeningPanel({
  accession,
  progress,
}: {
  accession: string;
  progress: OpeningProgress;
}) {
  const { python, series, annotation, stage } = progress;
  const own = accession === FILE_DATASET;
  const rows: { id: string; label: string; state: RowState }[] = [
    {
      id: "python",
      label: python ? "Python ready" : "Loading Python",
      state: python ? "done" : "active",
    },
    {
      id: "series",
      label: own ? "Reading your files" : `Downloading the series matrix${amount(series)}`,
      state: transferState(series),
    },
    {
      id: "annotation",
      label:
        own && !annotation?.platform
          ? `Downloading gene names from NCBI${amount(annotation)}`
          : `Downloading the platform annotation${annotation?.platform ? ` (${annotation.platform})` : ""}${amount(annotation)}`,
      state: transferState(annotation),
    },
    {
      id: "reading",
      label: own
        ? "Reading samples and values, matching rows to genes"
        : "Reading samples and values, matching probes to genes",
      state: stage === "reading" ? "active" : stage === "results" ? "done" : "waiting",
    },
    { id: "results", label: "First results", state: stage === "results" ? "active" : "waiting" },
  ];
  return (
    <section data-testid="opening" aria-live="polite" className="max-w-2xl">
      <h1 className="mb-2 font-serif text-[30px] leading-[1.12] font-semibold tracking-[-0.012em] text-ink sm:text-[36px]">
        {own ? "Opening your files" : `Opening ${accession}`}
      </h1>
      <p className="mb-6 font-serif text-lg text-ink-2">
        {own
          ? "Your browser reads the files and prepares them with the same Python code as the demo. The files aren't sent anywhere."
          : "Your browser downloads the series from NCBI and prepares it with the same Python code as the demo."}
      </p>
      <ol className="grid gap-2.5">
        {rows.map(({ id, label, state }) => (
          <li
            key={id}
            className={`flex gap-3 text-[15px] ${state === "waiting" ? "text-ink-2" : "text-ink"}`}
          >
            <span aria-hidden="true" className="w-4 text-center tabular-nums">
              {MARK[state]}
            </span>
            <span className="tabular-nums">
              {label}
              <span className="sr-only"> ({SPOKEN[state]})</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
