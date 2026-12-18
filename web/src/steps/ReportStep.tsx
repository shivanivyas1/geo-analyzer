import { type ReactNode, useMemo } from "react";
import { Alert } from "../components/Alert";
import { ChangeLegend } from "../components/ChangeLegend";
import { DownloadButton } from "../components/DownloadButton";
import { EChart } from "../components/EChart";
import { Figure } from "../components/Figure";
import { Recalculating } from "../components/Recalculating";
import { StepHeader } from "../components/StepHeader";
import { StoredChoices } from "../components/StoredChoices";
import { downloadText } from "../csv";
import { type CompareKwargs, type Manifest, useManifest } from "../data/bundle";
import { knownOut, resolveComparison } from "../data/comparison";
import { NO_COMPARISON } from "../data/fields";
import { comparisons, storedPathways, useJson } from "../data/results";
import type {
  CompareResult,
  Genes,
  PathwaysResult,
  PcaResult,
  QcResult,
  Samples,
} from "../data/types";
import { type ResultState, useResult } from "../data/useResult";
import { formatCount, formatFixed, listText } from "../format";
import { usePythonStatus } from "../python";
import { useSelfCheck } from "../python/selfCheck";
import { useSettings } from "../route";
import { log2Cutoff, type Settings } from "../settings";
import { classify, comparisonLabel, countChanged, leftOutClause, resultsCsv } from "./compare";
import { volcanoOption } from "./compareCharts";
import { downloadName } from "./fileNames";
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
          <Alert>{NO_COMPARISON}</Alert>
        ))}
    </>
  );
}

function Report({ accession, manifest }: { accession: string; manifest: Manifest }) {
  const [settings, change] = useSettings();
  const log2fc = log2Cutoff(settings.fold);
  const samples = useJson<Samples>(accession, "samples.json");
  const qc = useJson<QcResult>(accession, "qc.json");
  const genes = useJson<Genes>(accession, "genes.json");
  const resolved = resolveComparison(manifest, settings, samples.data);
  // The trait tests, asked for as the sample map asks, so either answers the other.
  const leaving = settings.out.length > 0;
  const known = leaving && samples.data ? knownOut(settings.out, samples.data) : [];
  const pca = useResult<PcaResult>(
    accession,
    (!leaving || samples.data) && known.length === 0 ? "pca.json" : null,
    known.length > 0 ? { name: "pca", kwargs: { excluded: known } } : null,
  );
  const result = useResult<CompareResult>(
    accession,
    resolved?.stored?.file ?? null,
    resolved && !resolved.stored ? { name: "compare", kwargs: { ...resolved.kwargs } } : null,
  );
  const setsFile = resolved?.stored
    ? storedPathways(manifest, resolved.stored.id, settings.fdr, log2fc)
    : null;
  const sets = useResult<PathwaysResult>(
    accession,
    setsFile,
    resolved && !setsFile
      ? { name: "pathways", kwargs: { comparison: resolved.kwargs, fdr: settings.fdr, log2fc } }
      : null,
  );
  const python = usePythonStatus();
  const check = useSelfCheck();
  const classes = useMemo(
    () => (result.data ? classify(result.data, settings.fdr, log2fc) : null),
    [result.data, settings.fdr, log2fc],
  );
  const problem =
    genes.error ??
    samples.error ??
    qc.error ??
    (result.pythonDown ? undefined : (result.error ?? (pca.pythonDown ? undefined : pca.error)));
  if (!resolved)
    return problem ? (
      <Alert>Couldn't load the report: {problem}</Alert>
    ) : (
      <p className="text-ink-2">Loading the report…</p>
    );

  const { kwargs, slug } = resolved;
  const label = comparisonLabel(kwargs);
  const comparisonInBrowser = resolved.stored === null;
  const recalculated =
    (comparisonInBrowser && result.data !== undefined) ||
    (setsFile === null && sets.data !== undefined);
  const browserPython =
    recalculated && (python.state === "ready" || python.state === "working") ? python.detail : null;
  const methods = methodsText({
    manifest,
    comparison: resolved,
    pairs: kwargs.paired && result.data ? result.data.samples_a.length : null,
    fdr: settings.fdr,
    log2fc,
    fold: settings.fold,
    browserPython,
    comparisonInBrowser,
    selfCheck: check.state === "passed" || check.state === "failed" ? check.state : null,
    prior: result.data?.prior ?? null,
  });
  const save = downloadText;
  const shaped = {
    slug,
    out: kwargs.excluded.length,
    cutoffs: { fdr: settings.fdr, fold: settings.fold },
  };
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
          onClick={() =>
            samples.data && save(downloadName(accession, "samples"), samplesCsv(samples.data), csv)
          }
        />
        <DownloadButton
          label="Quality (CSV)"
          disabled={!qc.data}
          onClick={() =>
            qc.data && save(downloadName(accession, "quality"), qualityCsv(qc.data), csv)
          }
        />
        <DownloadButton
          label="Trait tests (CSV)"
          disabled={!pca.data}
          onClick={() =>
            pca.data &&
            save(
              downloadName(accession, "trait_tests", { out: known.length }),
              traitTestsCsv(pca.data),
              csv,
            )
          }
        />
        <DownloadButton
          label="All genes (CSV)"
          disabled={!result.data || !genes.data || !classes}
          onClick={() =>
            result.data &&
            genes.data &&
            classes &&
            save(
              downloadName(accession, "genes", shaped),
              resultsCsv(genes.data, result.data, classes, kwargs),
              csv,
            )
          }
        />
        <DownloadButton
          label="Gene sets (CSV)"
          disabled={!sets.data || !genes.data}
          onClick={() =>
            sets.data &&
            genes.data &&
            save(
              downloadName(accession, "gene_sets", shaped),
              pathwaysCsv(sets.data, genes.data),
              csv,
            )
          }
        />
        <DownloadButton
          label="Settings (JSON)"
          onClick={() =>
            save(
              downloadName(accession, "settings", shaped),
              settingsJson({
                manifest,
                comparison: { id: slug, kwargs },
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
      {result.pythonDown && (
        <div className="print:hidden">
          <StoredChoices
            manifest={manifest}
            message={`Python couldn't load, so ${label} can't be calculated${leftOutClause(kwargs)} for this report.`}
            change={change}
          />
        </div>
      )}

      <article data-testid="report" className="grid gap-8">
        <section>
          <h2 className={HEADING}>What I did</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-[15px] sm:grid-cols-[10rem_minmax(0,1fr)]">
            <Setting label="Dataset">
              {manifest.origin === "file"
                ? `Your files: ${[manifest.source.table?.file, manifest.source.sample_sheet?.file].filter(Boolean).join(" and ")}`
                : `${manifest.accession}: ${manifest.title}`}
            </Setting>
            <Setting label="Comparison">{label}</Setting>
            {kwargs.excluded.length > 0 && (
              <Setting label="Left out">{listText(kwargs.excluded)}</Setting>
            )}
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
              kwargs={kwargs}
              result={result.data}
              classes={classes}
              qc={qc.data}
            />
          ) : (
            !problem &&
            !result.error &&
            (comparisonInBrowser && !result.data ? (
              <div className="mt-3">
                <Recalculating what={label} />
              </div>
            ) : (
              <p className="mt-3 text-ink-2">Loading the results…</p>
            ))
          )}
          <GeneSetFindings
            kwargs={kwargs}
            sets={sets}
            stored={setsFile !== null}
            settings={settings}
          />
        </section>

        {result.data && genes.data && classes && (
          <ReportVolcano
            kwargs={kwargs}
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
            {manifest.origin === "file" ? (
              <li>
                Data: the user's own files, {manifest.source.table?.file} and{" "}
                {manifest.source.sample_sheet?.file}.{" "}
                {manifest.rows === "probe"
                  ? `Probe annotation: ${manifest.platform}, from GEO.`
                  : "Gene names: NCBI Gene."}
              </li>
            ) : (
              <li>
                Data: {manifest.citation ?? manifest.accession}. GEO series{" "}
                <Link
                  href={`https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=${manifest.accession}`}
                >
                  {manifest.accession}
                </Link>
                .
              </li>
            )}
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
  kwargs,
  result,
  classes,
  qc,
}: {
  manifest: Manifest;
  kwargs: CompareKwargs;
  result: CompareResult;
  classes: Int8Array;
  qc: QcResult;
}) {
  const { group_a: groupA, group_b: groupB, excluded } = kwargs;
  const counts = countChanged(classes);
  const flagged = qc.sample_id.filter((_, i) => qc.outlier[i]);
  const groups = Object.entries(manifest.tissue_counts ?? {})
    .map(([tissue, n]) => `${formatCount(n)} ${tissue}`)
    .join(", ");
  const compared = result.samples_a.length + result.samples_b.length;
  return (
    <div className="mt-3 grid gap-3 text-[16px] leading-relaxed text-ink">
      <p>
        {manifest.tissue_counts
          ? `${formatCount(manifest.n_samples)} samples (${groups}) from ${formatCount(manifest.patients ?? 0)} patients.`
          : `${formatCount(manifest.n_samples)} samples.`}{" "}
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
  kwargs,
  sets: answer,
  stored,
  settings,
}: {
  kwargs: CompareKwargs;
  sets: ResultState<PathwaysResult>;
  /** Whether the gene sets come from a stored file rather than from Python. */
  stored: boolean;
  settings: Settings;
}) {
  const { group_a: groupA, group_b: groupB } = kwargs;
  const sets = answer.data;
  if (!sets) {
    if (answer.error) {
      return (
        <p className="mt-3 text-ink-2">
          {stored
            ? `Couldn't load the gene sets: ${answer.error}`
            : answer.pythonDown
              ? "Python couldn't load, so the gene sets can't be tested at these cutoffs."
              : `Couldn't test the gene sets at these cutoffs: ${answer.error}`}
        </p>
      );
    }
    return stored || !answer.waiting ? (
      <p className="mt-3 text-ink-2">Loading the gene sets…</p>
    ) : (
      <div className="mt-3">
        <Recalculating
          what={`the gene sets at FDR below ${settings.fdr} and ${settings.fold}-fold`}
        />
      </div>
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
  kwargs,
  result,
  genes,
  classes,
  settings,
}: {
  kwargs: CompareKwargs;
  result: CompareResult;
  genes: Genes;
  classes: Int8Array;
  settings: Settings;
}) {
  const { group_a: groupA, group_b: groupB } = kwargs;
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
