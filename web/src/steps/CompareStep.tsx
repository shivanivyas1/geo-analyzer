import { useDeferredValue, useId, useMemo, useState } from "react";
import { DOWN, SAME, UP } from "../colors";
import { Alert } from "../components/Alert";
import { EChart, type ItemClick } from "../components/EChart";
import { Figure } from "../components/Figure";
import { InlineSelect, SENTENCE } from "../components/InlineSelect";
import { Pager } from "../components/Pager";
import { SearchBox } from "../components/SearchBox";
import { SortHeader } from "../components/SortHeader";
import { StepHeader } from "../components/StepHeader";
import { downloadText } from "../csv";
import { type Manifest, useManifest } from "../data/bundle";
import { type Comparison, comparisons, pickComparison, useJson } from "../data/results";
import type { CompareResult, Genes } from "../data/types";
import { formatCount, formatFixed, formatP, formatSigned } from "../format";
import { useSettings } from "../route";
import { FDR_CHOICES, FOLD_CHOICES, log2Cutoff, type Settings } from "../settings";
import { type Cell, filterRows, pageOf, type SortDirection, sortRows } from "../table";
import { classify, comparisonLabel, countChanged, describeResults, resultsCsv } from "./compare";
import {
  type CompareView,
  heatmapOption,
  maOption,
  pHistogramOption,
  type SeriesId,
  seriesMembers,
  volcanoOption,
} from "./compareCharts";
import { stepById } from "./steps";

type Change = (update: Partial<Settings>) => void;

/** Step 4: which genes differ? The stored results show at once; moving a cutoff only sorts the
 *  genes again into changed or not, so everything answers without Python. */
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

function CompareGroups({ accession, manifest }: { accession: string; manifest: Manifest }) {
  const [settings, change] = useSettings();
  const stored = comparisons(manifest);
  const comparison = stored.length > 0 ? pickComparison(manifest, settings.comparison) : null;
  const result = useJson<CompareResult>(accession, comparison?.file ?? null);
  const genes = useJson<Genes>(accession, "genes.json");
  if (!comparison) return <Alert>{accession} has no stored comparisons.</Alert>;
  const problem = result.error ?? genes.error;

  return (
    <div className="grid max-w-5xl grid-cols-1 gap-10">
      <p className={SENTENCE}>
        Compare{" "}
        <InlineSelect
          label="Comparison"
          testId="comparison-select"
          value={comparison.id}
          options={stored.map(({ id, kwargs }) => ({ value: id, label: comparisonLabel(kwargs) }))}
          onChange={(id) => change({ comparison: id === manifest.default_comparison ? null : id })}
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
          options={FOLD_CHOICES.map(({ fold }) => ({ value: String(fold), label: `${fold}-fold` }))}
          onChange={(fold) => change({ fold: Number(fold) })}
        />
        .
      </p>
      {problem && <Alert>Couldn't load the comparison: {problem}</Alert>}
      {!problem && (!result.data || !genes.data) && (
        <p className="text-ink-2">Loading {comparisonLabel(comparison.kwargs)}…</p>
      )}
      {!problem && result.data && genes.data && (
        <Results
          accession={accession}
          comparison={comparison}
          result={result.data}
          genes={genes.data}
          settings={settings}
          change={change}
        />
      )}
    </div>
  );
}

function Results({
  accession,
  comparison,
  result,
  genes,
  settings,
  change,
}: {
  accession: string;
  comparison: Comparison;
  result: CompareResult;
  genes: Genes;
  settings: Settings;
  change: Change;
}) {
  const { group_a: groupA, group_b: groupB } = comparison.kwargs;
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
        />
      </Figure>

      <ResultsTable
        accession={accession}
        comparison={comparison}
        result={result}
        genes={genes}
        classes={classes}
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
            label="Histogram of the genes' p-values in 20 bins from 0 to 1"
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

const CHANGE_COLORS = { up: UP, down: DOWN, same: SAME };

function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: color }}
    />
  );
}

function ChangeLegend({ groupA, groupB }: { groupA: string; groupB: string }) {
  const items = [
    { color: CHANGE_COLORS.up, label: `higher in ${groupB}` },
    { color: CHANGE_COLORS.down, label: `higher in ${groupA}` },
    { color: CHANGE_COLORS.same, label: "not changed" },
  ];
  return (
    <ul aria-label="Colors" className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink">
      {items.map(({ color, label }) => (
        <li key={label} className="inline-flex items-center gap-1.5">
          <Dot color={color} />
          {label}
        </li>
      ))}
    </ul>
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
  comparison,
  result,
  genes,
  classes,
  onSelect,
}: {
  accession: string;
  comparison: Comparison;
  result: CompareResult;
  genes: Genes;
  classes: Int8Array;
  onSelect: (gene: number) => void;
}) {
  const { group_a: groupA, group_b: groupB, paired } = comparison.kwargs;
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
      `${accession}_${comparison.id}_genes.csv`,
      resultsCsv(genes, result, classes, comparison.kwargs),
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
          label="Search genes"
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
        <button
          type="button"
          onClick={download}
          className="inline-flex items-center gap-1.5 rounded-ctl border border-line-strong bg-white px-3 py-1.5 text-[14px] font-semibold text-ink hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink sm:ml-auto"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 text-ink-2">
            <path
              d="M8 2.5v7.5M4.75 7 8 10.25 11.25 7M3 13h10"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Download all genes (CSV)
        </button>
      </div>
      <div className="mt-3 overflow-x-auto">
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
