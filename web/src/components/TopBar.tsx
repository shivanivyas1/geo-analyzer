import { useManifest } from "../data/bundle";
import { FILE_DATASET, toHash, useSettings } from "../route";
import { GeneSearch } from "./GeneSearch";
import { PythonStatus } from "./PythonStatus";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/** The bar across the top of every page. On a dataset's pages it also names the dataset and
 *  holds the gene search. */
export function TopBar({ accession }: { accession?: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white print:hidden">
      <div className="flex h-15 items-center gap-3 px-4 sm:gap-5 sm:pr-[22px] sm:pl-5">
        <a
          href="#/"
          className={`flex shrink-0 items-center gap-2.5 rounded-ctl font-serif text-[17px] font-semibold whitespace-nowrap text-ink md:w-[196px] ${FOCUS}`}
        >
          <Mark />
          {/* On narrow phones only the mark shows; screen readers still hear the name. */}
          <span className="max-sm:sr-only">GEO Analyzer</span>
        </a>
        {accession && <DatasetLink accession={accession} />}
        {accession && <GeneSearch accession={accession} />}
        <div className="ml-auto shrink-0">
          <PythonStatus />
        </div>
      </div>
    </header>
  );
}

function DatasetLink({ accession }: { accession: string }) {
  const { manifest } = useManifest(accession);
  // Like the step list, it keeps the comparison and cutoffs the reader chose.
  const [settings] = useSettings();
  return (
    <a
      href={toHash({ kind: "step", accession, step: "data", settings })}
      title={manifest?.title}
      className={`flex flex-1 items-baseline gap-2.5 rounded-ctl whitespace-nowrap max-sm:flex-none ${FOCUS}`}
    >
      <strong className="shrink-0 font-[650] text-ink">
        {accession === FILE_DATASET ? "Your files" : accession}
      </strong>
      {/* The name takes whatever room the search leaves and is cut short to fit; its length
          never pushes the bar wider (inline-size containment), so the accession always shows. */}
      {manifest && (
        <span className="min-w-0 flex-1 truncate text-ink-2 [contain:inline-size] max-sm:hidden">
          {manifest.title}
        </span>
      )}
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
