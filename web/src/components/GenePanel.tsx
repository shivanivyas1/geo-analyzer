import { type ReactNode, useEffect, useId, useMemo, useRef } from "react";
import { DOWN, SAME, UP } from "../colors";
import { type CompareKwargs, useManifest } from "../data/bundle";
import { type ResolvedComparison, resolveComparison, withoutMethod } from "../data/comparison";
import { NO_COMPARISON } from "../data/fields";
import { comparisons, useJson } from "../data/results";
import type { CompareResult, GeneResult, Genes, Samples } from "../data/types";
import { useResult } from "../data/useResult";
import { formatFixed, formatP, formatSigned } from "../format";
import { usePythonStatus } from "../python";
import { usePythonCall } from "../python/usePythonCall";
import { parseHash, useSettings } from "../route";
import { log2Cutoff, type Settings } from "../settings";
import { classify, comparisonLabel, describeResults, leftOutClause } from "../steps/compare";
import { geneOption } from "../steps/geneChart";
import { Alert } from "./Alert";
import { EChart } from "./EChart";
import { Figure } from "./Figure";
import { Recalculating } from "./Recalculating";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const PLOT_HEIGHT = 260;

/** One gene in the current comparison, over the page: its statistics (at once when the
 *  comparison is stored, otherwise once Python has recalculated it), then a plot of its values
 *  in each group once Python has them. Esc, "Close" or a click outside closes it, which takes
 *  the gene out of the link. */
export function GenePanel({ accession, geneId }: { accession: string; geneId: string }) {
  const [settings, change] = useSettings();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    // The close event comes a moment after the dialog closes. If the link names another gene
    // by then, that gene's panel is opening, so it stays in the link.
    const onClose = () => {
      const route = parseHash(window.location.hash);
      if (route.kind === "step" && route.settings.gene === geneId) change({ gene: null });
    };
    // A click on the backdrop lands on the dialog itself; the panel's content covers the rest.
    // Only a click that also started there closes it, so a text selection dragged out doesn't.
    let pressedOutside = false;
    const onPointerDown = (event: PointerEvent) => {
      pressedOutside = event.target === element;
    };
    const onClick = (event: MouseEvent) => {
      if (pressedOutside && event.target === element) element.close();
    };
    element.addEventListener("close", onClose);
    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("click", onClick);
    return () => {
      element.removeEventListener("close", onClose);
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("click", onClick);
    };
  }, [change, geneId]);

  const { manifest, error: manifestError } = useManifest(accession);
  const genes = useJson<Genes>(accession, "genes.json");
  const samples = useJson<Samples>(accession, "samples.json");
  const hasStored = manifest !== undefined && comparisons(manifest).length > 0;
  const resolved =
    manifest && hasStored ? resolveComparison(manifest, settings, samples.data) : null;
  const index = genes.data ? genes.data.gene_id.indexOf(geneId) : -1;
  const symbol = index >= 0 ? genes.data?.gene_symbol[index] : undefined;
  const title = index >= 0 ? genes.data?.gene_title[index] : undefined;
  // The samples matter only for a link that names groups or left-out samples.
  const problem =
    manifestError ?? genes.error ?? (resolved || !hasStored ? undefined : samples.error);

  let body: ReactNode;
  if (problem) body = <Alert>Couldn't load this gene: {problem}</Alert>;
  else if (!manifest || !genes.data) body = <p className="text-ink-2">Loading…</p>;
  else if (index < 0)
    body = <p className="text-ink">No gene with Entrez ID {geneId} in this dataset.</p>;
  else if (!hasStored) body = <Alert>{NO_COMPARISON}</Alert>;
  else if (!resolved) body = <p className="text-ink-2">Loading…</p>;
  else
    body = (
      <GeneDetails
        accession={accession}
        resolved={resolved}
        genes={genes.data}
        index={index}
        settings={settings}
      />
    );

  return (
    <dialog
      ref={dialog}
      aria-labelledby={headingId}
      className="m-auto max-h-[calc(100dvh-2rem)] print:hidden w-[min(46rem,calc(100vw-2rem))] max-w-none overflow-y-auto rounded-ctl border border-line bg-white p-0 text-ink shadow-[0_18px_48px_rgba(26,29,33,0.2)] backdrop:bg-ink/40"
    >
      <div className="px-5 pt-5 pb-6 sm:px-7 sm:pt-6 sm:pb-7">
        <header className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h2
              id={headingId}
              className={`font-serif text-[30px] leading-tight text-ink ${symbol ? "italic" : ""}`}
            >
              {symbol ?? `Entrez ID ${geneId}`}
            </h2>
            {title && <p className="mt-1 text-[15px] text-ink-2">{title}</p>}
          </div>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-ctl border border-line-strong bg-white px-2.5 py-1.5 text-[14px] font-semibold text-ink hover:border-ink ${FOCUS}`}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5">
              <path
                d="M4 4l8 8M12 4l-8 8"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
            Close
          </button>
        </header>
        <div className="mt-5">{body}</div>
      </div>
    </dialog>
  );
}

const RESULT_COLORS = { 1: UP, [-1]: DOWN, 0: SAME } as const;

function GeneDetails({
  accession,
  resolved,
  genes,
  index,
  settings,
}: {
  accession: string;
  resolved: ResolvedComparison;
  genes: Genes;
  index: number;
  settings: Settings;
}) {
  const { kwargs, stored } = resolved;
  const { group_a: groupA, group_b: groupB } = kwargs;
  const label = comparisonLabel(kwargs);
  // The same answer the Compare step shows, so it is instant once either has asked.
  const result = useResult<CompareResult>(
    accession,
    stored?.file ?? null,
    stored ? null : { name: "compare", kwargs: { ...kwargs } },
  );
  const python = usePythonStatus();
  const statsId = useId();
  const geneId = genes.gene_id[index];
  const symbol = genes.gene_symbol[index];

  return (
    <div className="grid gap-6">
      <p className="flex flex-wrap gap-x-6 gap-y-1 text-[14px] text-ink-2">
        <a
          href={`https://www.ncbi.nlm.nih.gov/gene/${geneId}`}
          target="_blank"
          rel="noreferrer"
          className={`inline-flex items-center gap-1 rounded-ctl font-semibold text-ink underline decoration-line-strong underline-offset-3 hover:decoration-ink ${FOCUS}`}
        >
          NCBI Gene
          <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5">
            <path
              d="M6 3.5H3.5v9h9V10M9 3.5h3.5V7M12.5 3.5L7 9"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        <span>Entrez ID {geneId}</span>
        <span>Probe used: {genes.probe_id[index]}</span>
      </p>

      <section aria-labelledby={statsId}>
        <h3 id={statsId} className="font-serif text-[17px] font-semibold text-ink">
          {label}
        </h3>
        {result.error &&
          (result.pythonDown ? (
            <Alert>
              <p>
                Python couldn't load, so {label} can't be calculated{leftOutClause(kwargs)}.
              </p>
              <p className="mt-1 text-ink-2">{python.detail}</p>
            </Alert>
          ) : (
            <Alert>
              {stored ? "Couldn't load the comparison" : "Couldn't compare these groups"}:{" "}
              {result.error}
            </Alert>
          ))}
        {!result.error &&
          !result.data &&
          (stored ? (
            <p className="mt-2 text-ink-2">Loading…</p>
          ) : (
            <div className="mt-2">
              <Recalculating what={label} />
            </div>
          ))}
        {result.data && (
          <Stats
            result={result.data}
            index={index}
            groupA={groupA}
            groupB={groupB}
            settings={settings}
          />
        )}
      </section>

      <GenePlot
        accession={accession}
        kwargs={kwargs}
        stored={stored !== null}
        geneId={geneId}
        symbol={symbol}
      />
    </div>
  );
}

function Stats({
  result,
  index,
  groupA,
  groupB,
  settings,
}: {
  result: CompareResult;
  index: number;
  groupA: string;
  groupB: string;
  settings: Settings;
}) {
  const classes = useMemo(
    () => classify(result, settings.fdr, log2Cutoff(settings.fold)),
    [result, settings.fdr, settings.fold],
  );
  const verdict = describeResults(result, classes, groupA, groupB)(index);
  const tested = result.p[index] !== null;
  const cls = classes[index] as 1 | -1 | 0;
  const stats: [string, ReactNode][] = [
    ["log2 fold change", formatSigned(result.log2fc[index])],
    [`Mean, ${groupA}`, formatFixed(result.mean_a[index])],
    [`Mean, ${groupB}`, formatFixed(result.mean_b[index])],
    ["p", formatP(result.p[index])],
    ["FDR", formatP(result.fdr[index])],
  ];
  return (
    <>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-5">
        {stats.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="truncate text-[13px] text-ink-2">{label}</dt>
            <dd className="text-[17px] font-semibold text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 flex items-baseline gap-2 text-[15px] text-ink">
        <span
          aria-hidden="true"
          className="inline-block size-2.5 shrink-0 translate-y-[-1px] rounded-full"
          style={{ backgroundColor: RESULT_COLORS[cls] }}
        />
        <span>
          <b className="font-semibold">
            {verdict.charAt(0).toUpperCase()}
            {verdict.slice(1)}
            {tested ? "" : "."}
          </b>
          {tested && (
            <span className="text-ink-2">
              {" "}
              at these cutoffs: FDR below {settings.fdr} and at least {settings.fold}-fold.
            </span>
          )}
        </span>
      </p>
    </>
  );
}

function GenePlot({
  accession,
  kwargs,
  stored,
  geneId,
  symbol,
}: {
  accession: string;
  kwargs: CompareKwargs;
  /** Whether the numbers above come from a stored result, so they show without Python. */
  stored: boolean;
  geneId: string;
  symbol: string;
}) {
  // The plot doesn't depend on the test, so both tests share one call.
  const call = usePythonCall<GeneResult>(accession, "gene", {
    gene_id: geneId,
    comparison: withoutMethod(kwargs),
  });
  const python = usePythonStatus();
  const ready = call.status === "ready" ? call.value : null;
  const chart = useMemo(() => {
    if (!ready) return null;
    const present = ready.groups.map(
      (group) => group.values.filter((value) => value !== null).length,
    );
    const labels: [string, string] = [
      `${ready.groups[0].name} (n = ${present[0]})`,
      `${ready.groups[1].name} (n = ${present[1]})`,
    ];
    return { option: geneOption(ready, labels), values: present[0] + present[1] };
  }, [ready]);

  let plot: ReactNode;
  if (call.status === "error") {
    plot = (
      <Alert>
        {call.pythonDown ? (
          <>
            <p>
              Python couldn't load, so this plot can't be drawn.
              {stored && " The numbers above come from the stored results."}
            </p>
            <p className="mt-1 text-ink-2">{python.detail}</p>
          </>
        ) : (
          <p>Couldn't draw this plot: {call.message}</p>
        )}
      </Alert>
    );
  } else if (chart) {
    plot = (
      <EChart
        option={chart.option}
        height={PLOT_HEIGHT}
        label={`${symbol} log2 expression in each ${kwargs.group_a} and ${kwargs.group_b} sample`}
        data-testid="gene-plot"
        data-values={chart.values}
      />
    );
  } else {
    plot = (
      <div
        className="grid place-items-center rounded-ctl bg-side px-4 text-center text-[14px] text-ink-2"
        style={{ height: PLOT_HEIGHT }}
      >
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-ink-3 motion-safe:animate-pulse"
          />
          {python.state === "loading"
            ? `Waiting for Python: ${python.detail || "starting…"}`
            : "Calculating with Python…"}
        </span>
      </div>
    );
  }

  const paired = kwargs.paired;
  return (
    <Figure
      title={`${symbol} in each sample.`}
      caption={
        <>
          Each dot is one sample's log2 expression. The box spans the middle half of the samples,
          the line inside it is the median, and the whiskers reach the lowest and highest values.
          {paired && " Lines join each patient's two samples."}
        </>
      }
    >
      {plot}
    </Figure>
  );
}
