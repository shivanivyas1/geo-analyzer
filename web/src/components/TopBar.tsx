import { useManifest } from "../data/bundle";
import { toHash } from "../route";
import { PythonStatus } from "./PythonStatus";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/** The bar across the top of every page. On a dataset's pages it also names the dataset. */
export function TopBar({ accession }: { accession?: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white">
      <div className="flex h-15 items-center gap-5 px-4 sm:pr-[22px] sm:pl-5">
        <a
          href="#/"
          className={`flex shrink-0 items-center gap-2.5 rounded-ctl font-serif text-[17px] font-semibold whitespace-nowrap text-ink md:w-[196px] ${FOCUS}`}
        >
          <Mark />
          {/* On narrow phones only the mark shows; screen readers still hear the name. */}
          <span className="max-sm:sr-only">GEO Analyzer</span>
        </a>
        {accession && <DatasetLink accession={accession} />}
        <div className="ml-auto shrink-0">
          <PythonStatus />
        </div>
      </div>
    </header>
  );
}

function DatasetLink({ accession }: { accession: string }) {
  const { manifest } = useManifest(accession);
  return (
    <a
      href={toHash({ kind: "step", accession, step: "data" })}
      title={manifest?.title}
      className={`flex min-w-0 items-baseline gap-2.5 overflow-hidden rounded-ctl whitespace-nowrap ${FOCUS}`}
    >
      <strong className="font-[650] text-ink">{accession}</strong>
      {manifest && <span className="truncate text-ink-2 max-sm:hidden">{manifest.title}</span>}
    </a>
  );
}

/** Nine dots shaded like a small expression heatmap. */
function Mark() {
  return (
    <svg viewBox="0 0 22 22" className="size-[22px] shrink-0 text-ink" aria-hidden="true">
      <g fill="currentColor">
        <circle cx="4.5" cy="4.5" r="2.5" />
        <circle cx="11" cy="4.5" r="2.5" opacity=".3" />
        <circle cx="17.5" cy="4.5" r="2.5" opacity=".6" />
        <circle cx="4.5" cy="11" r="2.5" opacity=".6" />
        <circle cx="11" cy="11" r="2.5" />
        <circle cx="17.5" cy="11" r="2.5" opacity=".3" />
        <circle cx="4.5" cy="17.5" r="2.5" opacity=".3" />
        <circle cx="11" cy="17.5" r="2.5" opacity=".6" />
        <circle cx="17.5" cy="17.5" r="2.5" />
      </g>
    </svg>
  );
}
