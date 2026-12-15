import { Fragment, type ReactNode, useId, useMemo, useState } from "react";
import { Alert } from "../components/Alert";
import { DownloadButton } from "../components/DownloadButton";
import { InlineSelect, SENTENCE } from "../components/InlineSelect";
import { Recalculating } from "../components/Recalculating";
import { StepHeader } from "../components/StepHeader";
import { StoredChoices } from "../components/StoredChoices";
import { downloadText } from "../csv";
import { type CompareKwargs, type Manifest, useManifest } from "../data/bundle";
import { type ResolvedComparison, resolveComparison } from "../data/comparison";
import { NO_COMPARISON } from "../data/fields";
import { comparisons, storedPathways, useJson } from "../data/results";
import type { Genes, PathwaysResult, Samples } from "../data/types";
import { useResult } from "../data/useResult";
import { formatCount, formatFixed, formatP } from "../format";
import { usePythonStatus } from "../python";
import { toHash, useSettings } from "../route";
import { type Direction, log2Cutoff, type Settings } from "../settings";
import { useLast } from "../useLast";
import { comparisonLabel, leftOutClause } from "./compare";
import { downloadName } from "./fileNames";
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

/** Step 5: what do the changed genes do together? The gene sets are stored for each stored
 *  comparison at the default cutoffs; for any other comparison or cutoffs Python tests them
 *  again. */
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
  const hasStored = comparisons(manifest).length > 0;
  const samples = useJson<Samples>(accession, "samples.json");
  const genes = useJson<Genes>(accession, "genes.json");
  const resolved = hasStored ? resolveComparison(manifest, settings, samples.data) : null;
  const log2fc = log2Cutoff(settings.fold);
  const file = resolved?.stored
    ? storedPathways(manifest, resolved.stored.id, settings.fdr, log2fc)
    : null;
  const sets = useResult<PathwaysResult>(
    accession,
    file,
    resolved && !file
      ? { name: "pathways", kwargs: { comparison: resolved.kwargs, fdr: settings.fdr, log2fc } }
      : null,
  );
  const key = resolved
    ? `${accession}|${JSON.stringify(resolved.kwargs)}|${settings.fdr}|${settings.fold}`
    : "";
  const cutoffs = { fdr: settings.fdr, fold: settings.fold };
  const current = resolved && sets.data ? { key, resolved, cutoffs, result: sets.data } : undefined;
  const shown = useLast(current, key);
  if (!hasStored) return <Alert>{NO_COMPARISON}</Alert>;
  // The samples matter only for a link that names groups or left-out samples.
  const problem = genes.error ?? (resolved ? undefined : samples.error);
  if (problem) return <Alert>Couldn't load the gene sets: {problem}</Alert>;
  if (!resolved || !genes.data) return <p className="text-ink-2">Loading the gene sets…</p>;

  const { group_a: groupA, group_b: groupB } = resolved.kwargs;
  const label = comparisonLabel(resolved.kwargs);
  const directions: { value: Direction; label: string }[] = [
    { value: "all", label: "changed" },
    { value: "up", label: `higher in ${groupB}` },
    { value: "down", label: `higher in ${groupA}` },
  ];
  const allGenes = genes.data;
  const results = (view: Shown) => (
    <Results
      key={`${view.key}|${settings.direction}`}
      accession={accession}
      kwargs={view.resolved.kwargs}
      slug={view.resolved.slug}
      cutoffs={view.cutoffs}
      result={view.result}
      genes={allGenes}
      direction={settings.direction}
      change={change}
    />
  );

  let outcome: ReactNode;
  if (sets.error) {
    if (file) outcome = <Alert>Couldn't load the gene sets: {sets.error}</Alert>;
    else if (resolved.stored)
      outcome = (
        <Recalculation
          message={sets.error}
          pythonDown={sets.pythonDown}
          stored={storedCutoffs(manifest, resolved.stored.id)}
          change={change}
        />
      );
    else if (sets.pythonDown)
      outcome = (
        <StoredChoices
          manifest={manifest}
          message={`Python couldn't load, so the gene sets for ${label} can't be tested${leftOutClause(resolved.kwargs)}.`}
          change={change}
        />
      );
    else
      outcome = (
        <Alert>
          Couldn't test the gene sets for {label}: {sets.error}
        </Alert>
      );
  } else if (current) {
    outcome = results(current);
  } else {
    outcome = (
      <>
        {file ? (
          <p className="text-ink-2">Loading the gene sets…</p>
        ) : (
          <Recalculating
            what={`the gene sets at FDR below ${settings.fdr} and ${settings.fold}-fold`}
          />
        )}
        {shown && (
          <div className="grid grid-cols-1 gap-8 opacity-50" aria-busy="true">
            {results(shown)}
          </div>
        )}
      </>
    );
  }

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
        in <span className="font-semibold">{label}</span>, at FDR below {settings.fdr} and at least{" "}
        {settings.fold}-fold.{" "}
        <a
          href={toHash({ kind: "step", accession, step: "compare", settings })}
          className={`rounded-ctl font-sans text-[15px] font-semibold whitespace-nowrap text-ink underline decoration-line-strong underline-offset-3 hover:decoration-ink ${FOCUS}`}
        >
          Change these on the Compare step
        </a>
      </p>
      {outcome}
    </div>
  );
}

/** Gene sets on show, with the comparison and cutoffs they were tested at. */
interface Shown {
  key: string;
  resolved: ResolvedComparison;
  cutoffs: { fdr: number; fold: number };
  result: PathwaysResult;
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
  kwargs,
  slug,
  cutoffs,
  result,
  genes,
  direction,
  change,
}: {
  accession: string;
  kwargs: CompareKwargs;
  /** Names the comparison in the file name. */
  slug: string;
  /** The cutoffs the changed genes were picked at, for the file name. */
  cutoffs: { fdr: number; fold: number };
  result: PathwaysResult;
  genes: Genes;
  direction: Direction;
  change: Change;
}) {
  const { group_a: groupA, group_b: groupB } = kwargs;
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
      downloadName(accession, "gene_sets", { slug, out: kwargs.excluded.length, cutoffs }),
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
