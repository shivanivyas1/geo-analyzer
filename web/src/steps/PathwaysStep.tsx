import { Fragment, useId, useMemo, useState } from "react";
import { Alert } from "../components/Alert";
import { DownloadButton } from "../components/DownloadButton";
import { InlineSelect, SENTENCE } from "../components/InlineSelect";
import { StepHeader } from "../components/StepHeader";
import { downloadText } from "../csv";
import { type Manifest, useManifest } from "../data/bundle";
import {
  type Comparison,
  comparisons,
  pickComparison,
  storedPathways,
  useJson,
} from "../data/results";
import type { Genes, PathwaysResult } from "../data/types";
import { formatCount, formatFixed, formatP } from "../format";
import { usePythonStatus } from "../python";
import { usePythonCall } from "../python/usePythonCall";
import { toHash, useSettings } from "../route";
import { type Direction, log2Cutoff, type Settings } from "../settings";
import { comparisonLabel } from "./compare";
import {
  pathwaysCsv,
  setGenes,
  setLabel,
  significantSets,
  storedCutoffs,
  symbolMap,
} from "./pathways";
import { stepById } from "./steps";

type Change = (update: Partial<Settings>) => void;

const SET_FDR = 0.05;
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/** Step 5: what do the changed genes do together? The gene sets are stored for each
 *  comparison at the default cutoffs; at other cutoffs Python tests them again. */
export function PathwaysStep({ accession }: { accession: string }) {
  const { manifest, error } = useManifest(accession);
  return (
    <>
      <StepHeader step={stepById("pathways")} />
      {error && <Alert>Couldn't load the gene sets: {error}</Alert>}
      {manifest && <GeneSets accession={accession} manifest={manifest} />}
    </>
  );
}

function GeneSets({ accession, manifest }: { accession: string; manifest: Manifest }) {
  const [settings, change] = useSettings();
  const comparison =
    comparisons(manifest).length > 0 ? pickComparison(manifest, settings.comparison) : null;
  const log2fc = log2Cutoff(settings.fold);
  const file = comparison ? storedPathways(manifest, comparison.id, settings.fdr, log2fc) : null;
  const stored = useJson<PathwaysResult>(accession, file);
  const call = usePythonCall<PathwaysResult>(
    accession,
    "pathways",
    comparison && !file ? { comparison: comparison.kwargs, fdr: settings.fdr, log2fc } : null,
  );
  const genes = useJson<Genes>(accession, "genes.json");
  if (!comparison) return <Alert>{accession} has no stored comparisons.</Alert>;

  const { group_a: groupA, group_b: groupB } = comparison.kwargs;
  const result = file ? stored.data : call.status === "ready" ? call.value : undefined;
  const problem = (file ? stored.error : undefined) ?? genes.error;
  const directions: { value: Direction; label: string }[] = [
    { value: "all", label: "changed" },
    { value: "up", label: `higher in ${groupB}` },
    { value: "down", label: `higher in ${groupA}` },
  ];

  return (
    <div className="grid max-w-5xl grid-cols-1 gap-8">
      <p className={SENTENCE}>
        Gene sets over-represented among the genes{" "}
        <InlineSelect
          label="Which genes"
          testId="direction-select"
          value={settings.direction}
          options={directions}
          onChange={(direction) => change({ direction })}
        />{" "}
        in <span className="font-semibold">{comparisonLabel(comparison.kwargs)}</span>, at FDR below{" "}
        {settings.fdr} and at least {settings.fold}-fold.{" "}
        <a
          href={toHash({ kind: "step", accession, step: "compare", settings })}
          className={`rounded-ctl font-sans text-[15px] font-semibold whitespace-nowrap text-ink underline decoration-line-strong underline-offset-3 hover:decoration-ink ${FOCUS}`}
        >
          Change these on the Compare step
        </a>
      </p>

      {problem && <Alert>Couldn't load the gene sets: {problem}</Alert>}
      {!problem && !file && call.status === "error" && (
        <Recalculation
          message={call.message}
          pythonDown={call.pythonDown}
          stored={storedCutoffs(manifest, comparison.id)}
          change={change}
        />
      )}
      {!problem && !file && (call.status === "waiting" || call.status === "idle") && (
        <Waiting settings={settings} />
      )}
      {!problem && ((file && !stored.data) || (result && !genes.data)) && (
        <p className="text-ink-2">Loading the gene sets…</p>
      )}
      {!problem && result && genes.data && (
        <Results
          key={`${comparison.id}|${settings.fdr}|${settings.fold}|${settings.direction}`}
          accession={accession}
          comparison={comparison}
          result={result}
          genes={genes.data}
          direction={settings.direction}
          change={change}
        />
      )}
    </div>
  );
}

function Waiting({ settings }: { settings: Settings }) {
  const python = usePythonStatus();
  return (
    <p role="status" className="flex items-start gap-2.5 text-ink-2">
      <span
        aria-hidden="true"
        className="mt-2 size-2 shrink-0 rounded-full bg-ink-3 motion-safe:animate-pulse"
      />
      <span>
        Recalculating the gene sets with Python for FDR below {settings.fdr} and {settings.fold}
        -fold…
        {python.state === "loading" && (
          <span className="block text-[14px]">
            Waiting for Python: {python.detail || "starting…"}
          </span>
        )}
      </span>
    </p>
  );
}

function Recalculation({
  message,
  pythonDown,
  stored,
  change,
}: {
  message: string;
  pythonDown: boolean;
  stored: { fdr: number; fold: number } | null;
  change: Change;
}) {
  const python = usePythonStatus();
  return (
    <Alert>
      {pythonDown ? (
        <>
          <p>Python couldn't load, so the gene sets can't be tested again at these cutoffs.</p>
          <p className="mt-1 text-ink-2">{python.detail}</p>
        </>
      ) : (
        <p>Couldn't test the gene sets at these cutoffs: {message}</p>
      )}
      {stored && (
        <button
          type="button"
          onClick={() => change({ fdr: stored.fdr, fold: stored.fold })}
          className={`mt-3 rounded-ctl border-[1.5px] border-ink bg-white px-3 py-1.5 text-sm font-semibold text-ink hover:bg-ink hover:text-white ${FOCUS}`}
        >
          Use the stored cutoffs (FDR &lt; {stored.fdr}, {stored.fold}-fold)
        </button>
      )}
    </Alert>
  );
}

function Results({
  accession,
  comparison,
  result,
  genes,
  direction,
  change,
}: {
  accession: string;
  comparison: Comparison;
  result: PathwaysResult;
  genes: Genes;
  direction: Direction;
  change: Change;
}) {
  const { group_a: groupA, group_b: groupB } = comparison.kwargs;
  const table = result[direction];
  const changed = result.changed[direction];
  const significant = significantSets(table, SET_FDR);
  const higherIn = direction === "up" ? groupB : direction === "down" ? groupA : null;
  const which = higherIn ? `higher in ${higherIn}` : "changed";
  const symbolOf = useMemo(() => symbolMap(genes), [genes]);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const id = useId();
  const toggle = (name: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  const download = () =>
    downloadText(
      `${accession}_${comparison.id}_gene_sets.csv`,
      pathwaysCsv(result, genes),
      "text/csv;charset=utf-8",
    );

  return (
    <>
      <p
        data-testid="pathways-summary"
        aria-live="polite"
        className="max-w-[68ch] font-serif text-[18px] leading-relaxed text-ink"
      >
        {changed === 0 ? (
          <>No gene is {which} at these cutoffs, so there is nothing to test.</>
        ) : (
          <>
            <b className="font-semibold">{formatCount(changed)}</b>{" "}
            {direction === "all" ? "changed genes" : `genes ${which}`}, against a background of{" "}
            {formatCount(result.background)} tested genes.{" "}
            <b className="font-semibold">
              {significant} of {table.name.length}
            </b>{" "}
            gene sets have an FDR below {SET_FDR}.
          </>
        )}
      </p>

      {changed > 0 && (
        <section data-testid="gene-set-table" className="min-w-0">
          <p className="legend-text max-w-[68ch]">
            <b id={`${id}-title`} className="font-semibold">
              Gene sets.
            </b>{" "}
            <span id={`${id}-note`}>
              For each MSigDB Hallmark set: how many of its genes were tested, how many of those are{" "}
              {which}, how many that would be by chance (expected), the ratio of the two (fold
              enrichment), and the p-value of a one-sided hypergeometric test with its FDR
              (Benjamini–Hochberg, across the {table.name.length} sets). FDRs below {SET_FDR} are in
              bold. Show a set's genes to open any of them.
            </span>
          </p>
          <div className="mt-3">
            <DownloadButton label="Download gene sets (CSV)" onClick={download} />
          </div>
          <div className="relative mt-3 overflow-x-auto">
            <table
              className="booktabs min-w-[40rem]"
              aria-labelledby={`${id}-title`}
              aria-describedby={`${id}-note`}
            >
              <thead>
                <tr>
                  <th scope="col">Gene set</th>
                  <th scope="col" className="num">
                    Genes
                  </th>
                  <th scope="col" className="num">
                    {higherIn ? `Higher in ${higherIn}` : "Changed"}
                  </th>
                  <th scope="col" className="num">
                    Expected
                  </th>
                  <th scope="col" className="num">
                    Fold enrichment
                  </th>
                  <th scope="col" className="num">
                    p
                  </th>
                  <th scope="col" className="num">
                    FDR
                  </th>
                </tr>
              </thead>
              <tbody>
                {table.name.map((name, i) => {
                  const q = table.fdr[i];
                  const isOpen = open.has(name);
                  const listId = `${id}-genes-${i}`;
                  return (
                    <Fragment key={name}>
                      <tr>
                        {/* The toggle sits under the name, so a phone shows it without
                            scrolling the table sideways. */}
                        <th scope="row" className="font-normal whitespace-nowrap">
                          <span className="block tracking-[0.03em] [font-variant-caps:all-small-caps]">
                            {setLabel(name)}
                          </span>
                          {table.overlap[i] > 0 && (
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              aria-controls={listId}
                              onClick={() => toggle(name)}
                              className={`-mx-1 rounded-ctl px-1 text-[13px] font-semibold text-ink-2 underline decoration-line-strong underline-offset-3 hover:text-ink hover:decoration-ink ${FOCUS}`}
                            >
                              {isOpen ? "Hide" : "Show"} {table.overlap[i]}{" "}
                              {table.overlap[i] === 1 ? "gene" : "genes"}
                            </button>
                          )}
                        </th>
                        <td className="num">{formatCount(table.size[i])}</td>
                        <td className="num">{formatCount(table.overlap[i])}</td>
                        <td className="num">{formatFixed(table.expected[i], 1)}</td>
                        <td className="num">{formatFixed(table.fold_enrichment[i])}</td>
                        <td className="num">{formatP(table.p[i])}</td>
                        <td
                          className={`num ${q !== null && q < SET_FDR ? "font-semibold" : "text-ink-2"}`}
                        >
                          {formatP(q)}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr id={listId}>
                          <td colSpan={7} className="bg-side px-3 py-2.5">
                            <ul
                              aria-label={`Genes ${which} in ${setLabel(name)}`}
                              // Wraps within the screen, and stays in view when the table
                              // scrolls sideways on a phone.
                              className="sticky left-3 flex max-w-[calc(100vw-3.5rem)] flex-wrap gap-x-3.5 gap-y-1 text-[14px]"
                            >
                              {setGenes(table.genes[i], symbolOf).map(({ id: gene, symbol }) => (
                                <li key={gene}>
                                  <button
                                    type="button"
                                    onClick={() => change({ gene })}
                                    className={`rounded-ctl font-semibold text-ink italic underline decoration-line-strong underline-offset-3 hover:decoration-ink ${FOCUS}`}
                                  >
                                    {symbol}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
