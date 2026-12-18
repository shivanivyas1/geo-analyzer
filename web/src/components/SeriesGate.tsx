import type { ReactNode } from "react";
import { seriesStore, useOpening } from "../data/series";
import { FILE_DATASET } from "../route";
import { Alert } from "./Alert";
import { OpeningPanel } from "./OpeningPanel";

/** Shows the step once its dataset is open: at once for the demo, after the download and
 *  preparation for a GEO series. Until then, the progress, or why it couldn't open. */
export function SeriesGate({ accession, children }: { accession: string; children: ReactNode }) {
  const opening = useOpening(accession);
  const own = accession === FILE_DATASET;
  if (opening.state === "open") return children;
  if (opening.state === "opening") {
    return <OpeningPanel accession={accession} progress={opening.progress} />;
  }
  return (
    <div data-testid="opening-error">
      <h1 className="mb-4 font-serif text-[30px] leading-[1.12] font-semibold tracking-[-0.012em] text-ink sm:text-[36px]">
        {own ? "Your files couldn't be opened" : `${accession} couldn't be opened`}
      </h1>
      <Alert>
        <p>{opening.message}</p>
        {opening.retry && (
          <button
            type="button"
            onClick={() => seriesStore.retry(accession)}
            className="mt-3 rounded-ctl border-[1.5px] border-ink bg-white px-3 py-1.5 text-sm font-semibold text-ink hover:bg-ink hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Try again
          </button>
        )}
      </Alert>
      <a
        href="#/"
        className="mt-6 inline-block text-[15px] text-ink underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-ink"
      >
        {own ? "Open your files again" : "Open another series"}
      </a>
    </div>
  );
}
