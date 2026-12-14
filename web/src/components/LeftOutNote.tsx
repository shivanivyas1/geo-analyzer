import { knownOut, unknownOutNote } from "../data/comparison";
import { useJson } from "../data/results";
import type { Samples } from "../data/types";
import { useRoute, useSettings } from "../route";
import { removeOut } from "../settings";
import { FOCUS } from "./controls";

/** Under every step's title: the samples left out of the analysis, each with a button that puts
 *  it back, and what leaving them out changes. Also names any sample in the link that the
 *  dataset doesn't have. */
export function LeftOutNote() {
  const route = useRoute();
  const [settings, change] = useSettings();
  const accession = route.kind === "step" ? route.accession : "";
  const { out } = settings;
  const samples = useJson<Samples>(accession, accession && out.length > 0 ? "samples.json" : null);
  if (!accession || out.length === 0 || !samples.data) return null;
  const known = knownOut(out, samples.data);
  const unknown = unknownOutNote(accession, out, samples.data);
  return (
    <div data-testid="left-out-note" className="mt-4 grid max-w-[76ch] gap-1.5 text-[14.5px]">
      {known.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-ink">
            <span className="font-semibold">Left out:</span>{" "}
            {known.map((id) => (
              <span
                key={id}
                className="inline-flex items-center gap-0.5 rounded-ctl border border-line-strong bg-white py-px pr-0.5 pl-2 tabular-nums"
              >
                {id}{" "}
                <button
                  type="button"
                  aria-label={`Put ${id} back`}
                  title={`Put ${id} back`}
                  onClick={() => change({ out: removeOut(known, id) })}
                  className={`grid size-6 place-items-center rounded-ctl text-ink-2 hover:bg-ink hover:text-white ${FOCUS}`}
                >
                  <svg viewBox="0 0 12 12" aria-hidden="true" className="size-3">
                    <path
                      d="M3 3l6 6M9 3l-6 6"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </span>
            ))}
            {known.length > 1 && (
              <button
                type="button"
                onClick={() => change({ out: [] })}
                className={`rounded-ctl px-1 font-semibold text-ink underline decoration-1 underline-offset-[3px] hover:decoration-2 ${FOCUS}`}
              >
                Put all back
              </button>
            )}
          </div>
          <p className="text-ink-2">
            The sample map, comparison, pathways and report are recalculated without{" "}
            {known.length === 1 ? "it" : "them"}; the quality check still covers every sample.
          </p>
        </>
      )}
      {unknown && <p className="text-ink-2">{unknown}</p>}
    </div>
  );
}
