import { type ReactNode, useDeferredValue, useId, useMemo, useState } from "react";
import { Alert } from "../components/Alert";
import { CHANGE_COLORS, ChangeLegend, Dot } from "../components/ChangeLegend";
import { DownloadButton } from "../components/DownloadButton";
import { EChart, type ItemClick } from "../components/EChart";
import { Figure } from "../components/Figure";
import { InlineSelect, SENTENCE } from "../components/InlineSelect";
import { Pager } from "../components/Pager";
import { Recalculating } from "../components/Recalculating";
import { SearchBox } from "../components/SearchBox";
import { SortHeader } from "../components/SortHeader";
import { StepHeader } from "../components/StepHeader";
import { StoredChoices } from "../components/StoredChoices";
import { downloadText } from "../csv";
import { type CompareKwargs, type Manifest, useManifest } from "../data/bundle";
import { resolveComparison } from "../data/comparison";
import { NO_COMPARISON } from "../data/fields";
import { comparisons, useJson } from "../data/results";
import type { CompareResult, Genes, Samples } from "../data/types";
import { useResult } from "../data/useResult";
import { formatCount, formatFixed, formatP, formatSigned } from "../format";
import { useSettings } from "../route";
import { FDR_CHOICES, FOLD_CHOICES, log2Cutoff, type Method, type Settings } from "../settings";
import { type Cell, filterRows, pageOf, type SortDirection, sortRows } from "../table";
import { useLast } from "../useLast";
import { ComparisonPicker } from "./ComparisonPicker";
import {
  classify,
  comparisonLabel,
  countChanged,
  describeResults,
  leftOutClause,
  priorNote,
  resultsCsv,
} from "./compare";
import {
  type CompareView,
  heatmapOption,
  maOption,
  pHistogramOption,
  type SeriesId,
  seriesMembers,
  volcanoOption,
} from "./compareCharts";
import { downloadName } from "./fileNames";
import { stepById } from "./steps";

type Change = (update: Partial<Settings>) => void;

/** Step 4: which genes differ? A stored comparison shows at once; any other, or one with
 *  samples left out, is recalculated by Python. Moving a cutoff only sorts the genes again into
 *  changed or not, so it answers without Python. */
export function CompareStep({ accession }: { accession: string }) {
  const { manifest, error } = useManifest(accession);
  return (
    <>
      <StepHeader step={stepById("compare")} />
      {error && <Alert>Couldn't load the comparison: {error}</Alert>}
      {manifest && <CompareGroups accession={accession} manifest={manifest} />}
    </>
  );
}

/** The tests, named as Compare's sentence reads them. */
function methodChoices(paired: boolean): { value: Method; label: string }[] {
  return [
    { value: "welch", label: paired ? "the paired t-test" : "Welch's t-test" },
    { value: "moderated", label: "limma's moderated t-test" },
  ];
}

function CompareGroups({ accession, manifest }: { accession: string; manifest: Manifest }) {
  const [settings, change] = useSettings();
  const hasStored = comparisons(manifest).length > 0;
  const samples = useJson<Samples>(accession, "samples.json");
  const genes = useJson<Genes>(accession, "genes.json");
  const resolved = hasStored ? resolveComparison(manifest, settings, samples.data) : null;
  const result = useResult<CompareResult>(
    accession,
    resolved?.stored?.file ?? null,
    resolved && !resolved.stored ? { name: "compare", kwargs: { ...resolved.kwargs } } : null,
  );
  const key = resolved ? `${accession}|${JSON.stringify(resolved.kwargs)}` : "";
  const current = resolved && result.data ? { key, resolved, result: result.data } : undefined;
  const shown = useLast(current, key);
  if (!hasStored) return <Alert>{NO_COMPARISON}</Alert>;
  const problem = genes.error ?? samples.error;
  if (problem) return <Alert>Couldn't load the comparison: {problem}</Alert>;
  if (!resolved || !samples.data || !genes.data)
    return <p className="text-ink-2">Loading the comparison…</p>;
  const label = comparisonLabel(resolved.kwargs);

  let outcome: ReactNode;
  if (result.error) {
    outcome = result.pythonDown ? (
      <StoredChoices
        manifest={manifest}
        message={`Python couldn't load, so ${label} can't be calculated${leftOutClause(resolved.kwargs)}.`}
        change={change}
      />
    ) : (
      <Alert>
        {resolved.stored ? "Couldn't load the comparison" : "Couldn't compare these groups"}:{" "}
        {result.error}
      </Alert>
    );
  } else if (current) {
    outcome = (
      <Results
        key={current.key}
        accession={accession}
        kwargs={current.resolved.kwargs}
        slug={current.resolved.slug}
        result={current.result}
        genes={genes.data}
        settings={settings}
        change={change}
      />
    );
  } else {
    outcome = (
      <>
        {resolved.stored ? (
          <p className="text-ink-2">Loading {label}…</p>
        ) : (
          <Recalculating what={label} />
        )}
        {shown && (
          <div className="grid grid-cols-1 gap-10 opacity-50" aria-busy="true">
            <Results
              key={shown.key}
              accession={accession}
              kwargs={shown.resolved.kwargs}
              slug={shown.resolved.slug}
              result={shown.result}
              genes={genes.data}
              settings={settings}
              change={change}
            />
          </div>
        )}
      </>
    );
  }

  return (
    <div className="grid max-w-5xl grid-cols-1 gap-10">
      <div className="grid gap-3">
        <p className={SENTENCE}>
          <ComparisonPicker
            manifest={manifest}
            samples={samples.data}
            resolved={resolved}
            change={change}
          />
          . Test each gene with{" "}
          <InlineSelect
            label="Test"
            testId="test-method"
            value={settings.method}
            options={methodChoices(resolved.kwargs.paired)}
            onChange={(method) => change({ method })}
          />
          . A gene counts as changed when its FDR is below{" "}
          <InlineSelect
            label="FDR cutoff"
            testId="fdr-cutoff"
            value={String(settings.fdr)}
            options={FDR_CHOICES.map((fdr) => ({ value: String(fdr), label: String(fdr) }))}
            onChange={(fdr) => change({ fdr: Number(fdr) })}
          />{" "}
          and it changes at least{" "}
          <InlineSelect
            label="Fold-change cutoff"
            testId="fold-cutoff"
            value={String(settings.fold)}
            options={FOLD_CHOICES.map(({ fold }) => ({
              value: String(fold),
              label: `${fold}-fold`,
            }))}
            onChange={(fold) => change({ fold: Number(fold) })}
          />
          .
        </p>
        {resolved.note && (
          <p data-testid="comparison-note" className="max-w-[76ch] text-ink-2">
            {resolved.note}
          </p>
        )}
      </div>
      {outcome}
    </div>
  );
}

function Results({
  accession,
  kwargs,
  slug,
  result,
  genes,
  settings,
  change,
}: {
  accession: string;
  kwargs: CompareKwargs;
  slug: string;
  result: CompareResult;
  genes: Genes;
  settings: Settings;
  change: Change;
}) {
  const { group_a: groupA, group_b: groupB } = kwargs;
  const log2fc = log2Cutoff(settings.fold);
  const classes = useMemo(
    () => classify(result, settings.fdr, log2fc),
    [result, settings.fdr, log2fc],
  );
  const counts = useMemo(() => countChanged(classes), [classes]);

  // The counts and the table answer a cutoff change at once; the charts redraw just after.
  const chartFdr = useDeferredValue(settings.fdr);
  const chartFold = useDeferredValue(settings.fold);
  const view = useMemo<CompareView>(() => {
    const chartLog2fc = log2Cutoff(chartFold);
    return {
      result,
      genes,
      classes: classify(result, chartFdr, chartLog2fc),
      fdr: chartFdr,
      log2fc: chartLog2fc,
      fold: chartFold,
      groupA,
      groupB,
    };
  }, [result, genes, chartFdr, chartFold, groupA, groupB]);
  const members = useMemo(() => seriesMembers(view.result, view.classes), [view]);
  const volcano = useMemo(() => volcanoOption(view), [view]);
  const ma = useMemo(() => maOption(view), [view]);
  const histogram = useMemo(() => pHistogramOption(result), [result]);
  const heatmap = useMemo(
    () => heatmapOption(result, genes, groupA, groupB),
    [result, genes, groupA, groupB],
  );

  const select = (gene: number) => change({ gene: genes.gene_id[gene] });
  const selectDot = ({ seriesId, dataIndex }: ItemClick) => {
    const gene = members[seriesId as SeriesId]?.[dataIndex];
    if (gene !== undefined) select(gene);
  };
  const plotted = members.same.length + members.down.length + members.up.length;
  const untested = result.not_tested.gene_index.length;
  const topGenes = result.top_genes.gene_index.length;

  return (
    <>
      <div className="grid gap-2">
        <p
          data-testid="change-summary"
          aria-live="polite"
          className="max-w-[68ch] font-serif text-[18px] leading-relaxed text-ink"
        >
          {counts.all === 0 ? (
            <>None of the {formatCount(result.tested)} tested genes changed at these cutoffs.</>
          ) : (
            <>
              <b className="font-semibold">{formatCount(counts.all)}</b> of{" "}
              {formatCount(result.tested)} tested genes changed:{" "}
              <b className="font-semibold">{formatCount(counts.up)}</b> higher in {groupB},{" "}
              <b className="font-semibold">{formatCount(counts.down)}</b> higher in {groupA}.
            </>
          )}
          {untested > 0 &&
            ` ${formatCount(untested)} ${untested === 1 ? "gene wasn't" : "genes weren't"} tested; the downloaded table says why.`}
        </p>
        {result.prior && (
          <p data-testid="prior-note" className="max-w-[68ch] text-ink-2">
            {priorNote(result.prior, result.tested)}
          </p>
        )}
      </div>

      <Figure
        title="Volcano plot."
        caption={
          <>
            Each dot is one gene. Across: how much higher it is in {groupB} (right) or {groupA}{" "}
            (left), as a log2 fold change. Up: how strong the evidence is, as −log10 of the p-value.
            Genes past the dashed lines, in color, count as changed, and those with the smallest
            p-values are named. Select a dot to see that gene; pinch or ctrl-scroll to zoom.
          </>
        }
      >
        <ChangeLegend groupA={groupA} groupB={groupB} />
        <EChart
          option={volcano}
          height={420}
          label={`Volcano plot of ${formatCount(plotted)} genes, ${groupB} vs ${groupA}`}
          data-testid="volcano"
          data-points={plotted}
          onItemClick={selectDot}
          // New cutoffs keep the reader's zoom; another comparison starts unzoomed.
          zoomKey={JSON.stringify(kwargs)}
        />
      </Figure>

      <ResultsTable
        accession={accession}
        kwargs={kwargs}
        slug={slug}
        result={result}
        genes={genes}
        classes={classes}
        cutoffs={{ fdr: settings.fdr, fold: settings.fold }}
        onSelect={select}
      />

      <div className="grid grid-cols-1 items-start gap-12 xl:grid-cols-2 xl:gap-10">
        <Figure
          title="MA plot."
          caption={
            <>
              Each gene's log2 fold change against its mean expression across the compared samples,
              so you can see whether the changed genes are highly or lowly expressed. Dashed lines
              mark the fold-change cutoff.
            </>
          }
        >
          <EChart
            option={ma}
            height={300}
            label={`MA plot of ${formatCount(plotted)} genes`}
            data-testid="ma-plot"
            onItemClick={selectDot}
          />
        </Figure>
        <Figure
          title="p-value histogram."
          caption="How many genes fall in each p-value range. If no gene differed, the bars would be about level; a tall bar near 0 means many genes differ between the groups."
        >
          <EChart
            option={histogram}
            height={300}
            label={`Histogram of the genes' p-values in ${result.p_histogram.counts.length} bins from 0 to 1`}
            data-testid="p-histogram"
          />
        </Figure>
      </div>

      <Figure
        title={`The ${topGenes} genes with the smallest p-values.`}
        caption={
          <>
            Those higher in {groupB} first, then those higher in {groupA}. Each row is one gene's
            expression across the compared samples as a z-score: brown above the gene's average,
            purple below. Colors stop at ±3.
          </>
        }
      >
        <EChart
          option={heatmap}
          height={topGenes * 13 + 34}
          label={`Heatmap of the ${topGenes} genes with the smallest p-values across ${formatCount(result.samples_a.length + result.samples_b.length)} samples`}
          data-testid="top-genes-heatmap"
        />
      </Figure>
    </>
  );
}

type ColumnKey = "symbol" | "title" | "log2fc" | "mean_a" | "mean_b" | "p" | "fdr";

/** What a results-table column sorts a gene by. */
function cellOf(key: ColumnKey, gene: number, genes: Genes, result: CompareResult): Cell {
  if (key === "symbol") return genes.gene_symbol[gene];
  if (key === "title") return genes.gene_title[gene];
  return result[key][gene];
}

function ResultsTable({
  accession,
  kwargs,
  slug,
  result,
  genes,
  classes,
  cutoffs,
  onSelect,
}: {
  accession: string;
  kwargs: CompareKwargs;
  slug: string;
  result: CompareResult;
  genes: Genes;
  classes: Int8Array;
  /** The cutoffs that sorted the genes, for the download's name. */
  cutoffs: { fdr: number; fold: number };
  onSelect: (gene: number) => void;
}) {
  const { group_a: groupA, group_b: groupB, paired } = kwargs;
  const [query, setQuery] = useState("");
  const [changedOnly, setChangedOnly] = useState(true);
  const [sort, setSort] = useState<{ key: ColumnKey; direction: SortDirection }>({
    key: "p",
    direction: "ascending",
  });
  const [page, setPage] = useState(1);
  // New cutoffs change which genes show, so the table goes back to its first page.
  const [pagedFor, setPagedFor] = useState(classes);
  if (pagedFor !== classes) {
    setPagedFor(classes);
    setPage(1);
  }
  const id = useId();

  const columns: { key: ColumnKey; label: string; numeric?: true }[] = [
    // The key numbers come first, so a phone shows them without scrolling sideways; the name
    // comes last, as in GEO2R.
    { key: "symbol", label: "Gene" },
    { key: "log2fc", label: "log2 FC", numeric: true },
    { key: "p", label: "p", numeric: true },
    { key: "fdr", label: "FDR", numeric: true },
    { key: "mean_a", label: `Mean, ${groupA}`, numeric: true },
    { key: "mean_b", label: `Mean, ${groupB}`, numeric: true },
    { key: "title", label: "Name" },
  ];
  const all = useMemo(() => genes.gene_id.map((_, gene) => gene), [genes]);
  const candidates = useMemo(
    () => (changedOnly ? all.filter((gene) => classes[gene] !== 0) : all),
    [all, classes, changedOnly],
  );
  const found = useMemo(
    () =>
      filterRows(
        candidates,
        query,
        (gene) =>
          `${genes.gene_symbol[gene]} ${genes.gene_id[gene]} ${genes.gene_title[gene] ?? ""}`,
      ),
    [candidates, query, genes],
  );
  const sorted = useMemo(
    () => sortRows(found, (gene) => cellOf(sort.key, gene, genes, result), sort.direction),
    [found, sort, genes, result],
  );
  const shown = pageOf(sorted, page);
  const describe = describeResults(result, classes, groupA, groupB);

  const sortBy = (key: ColumnKey) => {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === "ascending" ? "descending" : "ascending" }
        : { key, direction: "ascending" },
    );
    setPage(1);
  };
  const download = () =>
    downloadText(
      downloadName(accession, "genes", { slug, out: kwargs.excluded.length, cutoffs }),
      resultsCsv(genes, result, classes, kwargs),
      "text/csv;charset=utf-8",
    );

  return (
    <section data-testid="results-table" className="min-w-0">
      <p className="legend-text max-w-[68ch]">
        <b id={`${id}-title`} className="font-semibold">
          Results for each gene.
        </b>{" "}
        <span id={`${id}-note`}>
          Log2 fold change ({groupB} vs {groupA}), the p-value from{" "}
          {paired ? "a paired t-test" : "Welch's t-test"} and its FDR (Benjamini–Hochberg, across
          all tested genes), and the mean log2 expression in each group. A colored dot marks a
          changed gene. Select a gene to see its values, or a column name to sort by it.
        </span>
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <SearchBox
          label="Filter genes"
          value={query}
          onChange={(text) => {
            setQuery(text);
            setPage(1);
          }}
        />
        <label className="inline-flex cursor-pointer items-center gap-2 text-[14px] text-ink">
          <input
            type="checkbox"
            checked={changedOnly}
            onChange={(event) => {
              setChangedOnly(event.target.checked);
              setPage(1);
            }}
            className="size-4 accent-ink"
          />
          Changed genes only
        </label>
        <DownloadButton
          label="Download all genes (CSV)"
          onClick={download}
          className="sm:ml-auto"
        />
      </div>
      <div className="relative mt-3 overflow-x-auto">
        <table
          className="booktabs min-w-[40rem]"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-note`}
        >
          <thead>
            <tr>
              {columns.map((column) => (
                <SortHeader
                  key={column.key}
                  label={column.label}
                  numeric={column.numeric}
                  active={sort.key === column.key}
                  direction={sort.direction}
                  onSort={() => sortBy(column.key)}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.rows.map((gene) => {
              const change = classes[gene] === 1 ? "up" : classes[gene] === -1 ? "down" : "same";
              const title = genes.gene_title[gene];
              return (
                <tr key={gene}>
                  <th scope="row" className="font-normal whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      <Dot color={CHANGE_COLORS[change]} />
                      <button
                        type="button"
                        onClick={() => onSelect(gene)}
                        className="-mx-0.5 rounded-ctl px-0.5 font-semibold text-ink italic underline decoration-line-strong underline-offset-[3px] hover:decoration-ink focus-visible:outline-2 focus-visible:outline-ink"
                      >
                        {genes.gene_symbol[gene]}
                      </button>
                      <span className="sr-only">, {describe(gene)}</span>
                    </span>
                  </th>
                  <td className="num">{formatSigned(result.log2fc[gene])}</td>
                  <td className="num">{formatP(result.p[gene])}</td>
                  <td className="num">{formatP(result.fdr[gene])}</td>
                  <td className="num">{formatFixed(result.mean_a[gene])}</td>
                  <td className="num">{formatFixed(result.mean_b[gene])}</td>
                  <td className="text-ink-2">
                    <span className="block max-w-[18rem] truncate" title={title ?? undefined}>
                      {title ?? "—"}
                    </span>
                  </td>
                </tr>
              );
            })}
            {shown.rows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="text-ink-2">
                  {query.trim()
                    ? `No ${changedOnly ? "changed " : ""}genes match “${query.trim()}”.`
                    : "No gene changed at these cutoffs."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager
        first={shown.first}
        last={shown.last}
        total={sorted.length}
        page={shown.page}
        pages={shown.pages}
        onPage={setPage}
      />
    </section>
  );
}
