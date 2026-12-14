import { type ReactNode, useMemo } from "react";
import { Alert } from "../components/Alert";
import { ChangeLegend } from "../components/ChangeLegend";
import { DownloadButton } from "../components/DownloadButton";
import { EChart } from "../components/EChart";
import { Figure } from "../components/Figure";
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
import type {
  CompareResult,
  Genes,
  PathwaysResult,
  PcaResult,
  QcResult,
  Samples,
} from "../data/types";
import { formatCount, formatFixed } from "../format";
import { usePythonStatus } from "../python";
import { useSelfCheck } from "../python/selfCheck";
import { type PythonCall, usePythonCall } from "../python/usePythonCall";
import { useSettings } from "../route";
import { log2Cutoff, type Settings } from "../settings";
import { classify, comparisonLabel, countChanged, resultsCsv } from "./compare";
import { volcanoOption } from "./compareCharts";
import { pathwaysCsv, setLabel } from "./pathways";
import { methodsText, qualityCsv, samplesCsv, settingsJson, traitTestsCsv } from "./report";
import { stepById } from "./steps";

const SET_FDR = 0.05;
const HEADING = "font-serif text-[22px] font-semibold text-ink";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/** Step 6: what did I do, and what did I find? One page that sums up the analysis at the
 *  chosen comparison and cutoffs, to print or save as PDF, with every table to download. */
export function ReportStep({ accession }: { accession: string }) {
  const { manifest, error } = useManifest(accession);
  return (
    <>
      <StepHeader step={stepById("report")} />
      {error && <Alert>Couldn't load the report: {error}</Alert>}
      {manifest &&
        (comparisons(manifest).length > 0 ? (
          <Report accession={accession} manifest={manifest} />
        ) : (
          <Alert>{accession} has no stored comparisons.</Alert>
        ))}
    </>
  );
}

function Report({ accession, manifest }: { accession: string; manifest: Manifest }) {
  const [settings] = useSettings();
  const comparison = pickComparison(manifest, settings.comparison);
  const log2fc = log2Cutoff(settings.fold);
  const samples = useJson<Samples>(accession, "samples.json");
  const qc = useJson<QcResult>(accession, "qc.json");
  const pca = useJson<PcaResult>(accession, "pca.json");
  const genes = useJson<Genes>(accession, "genes.json");
  const result = useJson<CompareResult>(accession, comparison.file);
  const setsFile = storedPathways(manifest, comparison.id, settings.fdr, log2fc);
  const storedSets = useJson<PathwaysResult>(accession, setsFile);
  const call = usePythonCall<PathwaysResult>(
    accession,
    "pathways",
    setsFile ? null : { comparison: comparison.kwargs, fdr: settings.fdr, log2fc },
  );
  const python = usePythonStatus();
  const check = useSelfCheck();
  const sets = setsFile ? storedSets.data : call.status === "ready" ? call.value : undefined;
  const browserPython =
    !setsFile && sets && (python.state === "ready" || python.state === "working")
      ? python.detail
      : null;
  const classes = useMemo(
    () => (result.data ? classify(result.data, settings.fdr, log2fc) : null),
    [result.data, settings.fdr, log2fc],
  );
  const problem = result.error ?? genes.error ?? samples.error ?? qc.error ?? pca.error;

  const methods = methodsText({
    manifest,
    comparison,
    pairs: comparison.kwargs.paired && result.data ? result.data.samples_a.length : null,
    fdr: settings.fdr,
    log2fc,
    fold: settings.fold,
    browserPython,
    selfCheck: check.state === "passed" || check.state === "failed" ? check.state : null,
  });
  const save = (file: string, text: string, type: string) =>
    downloadText(`${accession}_${file}`, text, type);
  const csv = "text/csv;charset=utf-8";

  return (
    <div className="grid max-w-[72ch] grid-cols-1 gap-8">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className={`inline-flex items-center gap-2 rounded-ctl border-[1.5px] border-ink bg-ink px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-white hover:text-ink ${FOCUS}`}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0">
            <path
              d="M4.5 6V2.5h7V6M4.5 11.5h-2v-5h11v5h-2M4.5 9.5h7v4h-7z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
          Print or save as PDF
        </button>
        <DownloadButton
          label="Samples (CSV)"
          disabled={!samples.data}
          onClick={() => samples.data && save("samples.csv", samplesCsv(samples.data), csv)}
        />
        <DownloadButton
          label="Quality (CSV)"
          disabled={!qc.data}
          onClick={() => qc.data && save("quality.csv", qualityCsv(qc.data), csv)}
        />
        <DownloadButton
          label="Trait tests (CSV)"
          disabled={!pca.data}
          onClick={() => pca.data && save("trait_tests.csv", traitTestsCsv(pca.data), csv)}
        />
        <DownloadButton
          label="All genes (CSV)"
          disabled={!result.data || !genes.data || !classes}
          onClick={() =>
            result.data &&
            genes.data &&
            classes &&
            save(
              `${comparison.id}_genes.csv`,
              resultsCsv(genes.data, result.data, classes, comparison.kwargs),
              csv,
            )
          }
        />
        <DownloadButton
          label="Gene sets (CSV)"
          disabled={!sets || !genes.data}
          onClick={() =>
            sets &&
            genes.data &&
            save(`${comparison.id}_gene_sets.csv`, pathwaysCsv(sets, genes.data), csv)
          }
        />
        <DownloadButton
          label="Settings (JSON)"
          onClick={() =>
            save(
              "settings.json",
              settingsJson({
                manifest,
                comparison,
                fdr: settings.fdr,
                log2fc,
                fold: settings.fold,
                direction: settings.direction,
                url: window.location.href,
              }),
              "application/json",
            )
          }
        />
      </div>

      {problem && <Alert>Couldn't load the report: {problem}</Alert>}

      <article data-testid="report" className="grid gap-8">
        <section>
          <h2 className={HEADING}>What I did</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-[15px] sm:grid-cols-[10rem_minmax(0,1fr)]">
            <Setting label="Dataset">
              {manifest.accession}: {manifest.title}
            </Setting>
            <Setting label="Comparison">{comparisonLabel(comparison.kwargs)}</Setting>
            <Setting label="Changed genes">
              FDR below {settings.fdr} and at least {settings.fold}-fold
            </Setting>
            <Setting label="Gene sets">
              {manifest.gene_sets.name} {manifest.gene_sets.version}
            </Setting>
            {/* The link reopens this view, so a printed report says how to get back to it. */}
            <Setting label="Link">
              <span className="break-all">{window.location.href}</span>
            </Setting>
          </dl>
        </section>

        <section>
          <h2 className={HEADING}>What I found</h2>
          {result.data && classes && qc.data ? (
            <Findings
              manifest={manifest}
              comparison={comparison}
              result={result.data}
              classes={classes}
              qc={qc.data}
            />
          ) : (
            !problem && <p className="mt-3 text-ink-2">Loading the results…</p>
          )}
          <GeneSetFindings
            comparison={comparison}
            sets={sets}
            error={storedSets.error}
            call={call}
            settings={settings}
          />
        </section>

        {result.data && genes.data && classes && (
          <ReportVolcano
            comparison={comparison}
            result={result.data}
            genes={genes.data}
            classes={classes}
            settings={settings}
          />
        )}

        <section>
          <h2 className={HEADING}>Methods</h2>
          <p data-testid="methods" className="legend-text mt-3 text-[15px]">
            {methods}
          </p>
        </section>

        <section>
          <h2 className={HEADING}>Data and citations</h2>
          <ul className="legend-text mt-3 grid list-disc gap-1.5 pl-5 text-[15px]">
            <li>
              Data: {manifest.citation ?? manifest.accession}. GEO series{" "}
              <Link
                href={`https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=${manifest.accession}`}
              >
                {manifest.accession}
              </Link>
              .
            </li>
            <li>
              Gene sets: {manifest.gene_sets.citation}. {manifest.gene_sets.name}{" "}
              {manifest.gene_sets.version}, {manifest.gene_sets.license}.
            </li>
            <li>
              Analysis: <Link href={window.location.href.split("#")[0]}>GEO Analyzer</Link>, which
              runs the geo_analyzer Python package in the browser.
            </li>
          </ul>
        </section>
      </article>
    </div>
  );
}

function Setting({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-2">{label}</dt>
      <dd className="mb-1 text-ink sm:mb-0">{children}</dd>
    </>
  );
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`rounded-ctl text-ink underline decoration-line-strong underline-offset-3 hover:decoration-ink ${FOCUS}`}
    >
      {children}
    </a>
  );
}

function Findings({
  manifest,
  comparison,
  result,
  classes,
  qc,
}: {
  manifest: Manifest;
  comparison: Comparison;
  result: CompareResult;
  classes: Int8Array;
  qc: QcResult;
}) {
  const { group_a: groupA, group_b: groupB, excluded } = comparison.kwargs;
  const counts = countChanged(classes);
  const flagged = qc.sample_id.filter((_, i) => qc.outlier[i]);
  const groups = Object.entries(manifest.tissue_counts)
    .map(([tissue, n]) => `${formatCount(n)} ${tissue}`)
    .join(", ");
  const compared = result.samples_a.length + result.samples_b.length;
  return (
    <div className="mt-3 grid gap-3 text-[16px] leading-relaxed text-ink">
      <p>
        {formatCount(manifest.n_samples)} samples ({groups}) from {formatCount(manifest.patients)}{" "}
        patients.{" "}
        {flagged.length === 0
          ? "The quality check flagged no sample."
          : `The quality check flagged ${flagged.length === 1 ? "1 sample" : `${flagged.length} samples`} whose median correlation with the others is below ${formatFixed(qc.outlier_cutoff, 3)}: ${flagged.join(", ")}.`}{" "}
        {excluded.length === 0
          ? "Flags are advice; no sample was left out."
          : `The comparison left out ${excluded.join(", ")}.`}
      </p>
      <p>
        The comparison used {formatCount(compared)} samples ({formatCount(result.samples_b.length)}{" "}
        {groupB}, {formatCount(result.samples_a.length)} {groupA}). Of {formatCount(result.tested)}{" "}
        tested genes,{" "}
        {counts.all === 0 ? (
          "none changed at these cutoffs."
        ) : (
          <>
            <b className="font-semibold">{formatCount(counts.all)}</b> changed:{" "}
            {formatCount(counts.up)} higher in {groupB} and {formatCount(counts.down)} higher in{" "}
            {groupA}.
          </>
        )}
      </p>
    </div>
  );
}

function GeneSetFindings({
  comparison,
  sets,
  error,
  call,
  settings,
}: {
  comparison: Comparison;
  sets: PathwaysResult | undefined;
  /** Why the stored gene sets couldn't load, if they couldn't. */
  error: string | undefined;
  call: PythonCall<PathwaysResult>;
  settings: Settings;
}) {
  const { group_a: groupA, group_b: groupB } = comparison.kwargs;
  if (!sets) {
    if (error) return <p className="mt-3 text-ink-2">Couldn't load the gene sets: {error}</p>;
    if (call.status === "error") {
      return (
        <p className="mt-3 text-ink-2">
          {call.pythonDown
            ? "Python couldn't load, so the gene sets can't be tested at these cutoffs."
            : `Couldn't test the gene sets at these cutoffs: ${call.message}`}
        </p>
      );
    }
    return (
      <p className="mt-3 text-ink-2">
        {call.status === "idle"
          ? "Loading the gene sets…"
          : `Testing the gene sets with Python for FDR below ${settings.fdr} and ${settings.fold}-fold…`}
      </p>
    );
  }
  const rows: [string, "up" | "down" | "all"][] = [
    [`Higher in ${groupB}`, "up"],
    [`Higher in ${groupA}`, "down"],
    ["All changed genes", "all"],
  ];
  return (
    <div className="mt-4">
      <p className="text-[16px] text-ink">
        Gene sets with an FDR below {SET_FDR}, smallest p-value first (at most three):
      </p>
      <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 text-[15px] sm:grid-cols-[10rem_minmax(0,1fr)]">
        {rows.map(([label, direction]) => {
          const table = sets[direction];
          const top = table.name.filter((_, i) => (table.fdr[i] ?? 1) < SET_FDR).slice(0, 3);
          return (
            <Setting key={direction} label={label}>
              {top.length === 0 ? (
                <span className="text-ink-2">none</span>
              ) : (
                top.map((name, k) => (
                  <span key={name}>
                    {k > 0 && ", "}
                    <span className="tracking-[0.03em] [font-variant-caps:all-small-caps]">
                      {setLabel(name)}
                    </span>
                  </span>
                ))
              )}
            </Setting>
          );
        })}
      </dl>
    </div>
  );
}

function ReportVolcano({
  comparison,
  result,
  genes,
  classes,
  settings,
}: {
  comparison: Comparison;
  result: CompareResult;
  genes: Genes;
  classes: Int8Array;
  settings: Settings;
}) {
  const { group_a: groupA, group_b: groupB } = comparison.kwargs;
  const option = useMemo(
    () =>
      volcanoOption({
        result,
        genes,
        classes,
        fdr: settings.fdr,
        log2fc: log2Cutoff(settings.fold),
        fold: settings.fold,
        groupA,
        groupB,
      }),
    [result, genes, classes, settings.fdr, settings.fold, groupA, groupB],
  );
  return (
    <Figure
      title="Volcano plot."
      caption={
        <>
          Each dot is one gene: across, its log2 fold change ({groupB} vs {groupA}); up, −log10 of
          its p-value. Genes past the dashed lines, in color, count as changed.
        </>
      }
    >
      <ChangeLegend groupA={groupA} groupB={groupB} />
      <EChart
        option={option}
        height={380}
        label={`Volcano plot of ${formatCount(result.tested)} genes, ${groupB} vs ${groupA}`}
        data-testid="volcano"
      />
    </Figure>
  );
}
