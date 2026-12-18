import { type CsvField, toCsv } from "../csv";
import type { CompareKwargs, Manifest } from "../data/bundle";
import type { CompareResult, PcaResult, QcResult, Samples } from "../data/types";
import { formatCount, listText } from "../format";
import type { Direction } from "../settings";

/** The Report step's text and files. Every number in them comes from Python's results or the
 *  bundle's manifest; this only writes them out. */

export interface MethodsInput {
  manifest: Manifest;
  comparison: { kwargs: CompareKwargs };
  /** Complete pairs in a paired comparison; null when unpaired. */
  pairs: number | null;
  fdr: number;
  log2fc: number;
  fold: number;
  /** Python's versions in the browser, when it recalculated the comparison or its gene sets;
   *  else null. */
  browserPython: string | null;
  /** Whether Python in the browser recalculated the comparison itself, not only its gene sets. */
  comparisonInBrowser: boolean;
  /** Whether the browser's self-check matched the pipeline; null while unknown. */
  selfCheck: "passed" | "failed" | null;
  /** The moderated t-test's prior, once Python has calculated it; else null. */
  prior: CompareResult["prior"] | null;
}

const COLLAPSE: Record<string, string> = {
  max_mean:
    "where several probes matched one gene, the one with the highest mean expression was kept",
};

/** How each piece of software is written, in the order they're named. */
const SOFTWARE: [key: string, name: string][] = [
  ["geo_analyzer", "geo_analyzer"],
  ["python", "Python"],
  ["numpy", "NumPy"],
  ["pandas", "pandas"],
  ["scipy", "SciPy"],
];

/** The methods as one paragraph, ready for a paper's methods section. */
export function methodsText({
  manifest,
  comparison,
  pairs,
  fdr,
  log2fc,
  fold,
  browserPython,
  comparisonInBrowser,
  selfCheck,
  prior,
}: MethodsInput): string {
  const prep = manifest.preparation;
  const { trait, group_a: a, group_b: b, subset, excluded } = comparison.kwargs;
  // Which samples the comparison used, when not every sample of the two groups.
  const scope = [
    ...Object.values(subset ?? {}).map((value) => `used only ${value} samples`),
    ...(excluded.length > 0
      ? [`left out ${excluded.length === 1 ? "sample" : "samples"} ${listText(excluded)}`]
      : []),
  ];
  const { min_size: smallest, max_size: largest } = manifest.gene_sets;
  const test = testText(comparison.kwargs, pairs, prior);
  const collapse =
    COLLAPSE[prep.collapse_method] ?? `probes for one gene were combined (${prep.collapse_method})`;
  const known = new Set(SOFTWARE.map(([key]) => key));
  const software = [
    ...SOFTWARE.filter(([key]) => manifest.software[key]).map(
      ([key, name]) => `${name} ${manifest.software[key]}`,
    ),
    ...Object.entries(manifest.software)
      .filter(([key]) => !known.has(key))
      .map(([key, version]) => `${key} ${version}`),
  ];

  const own = manifest.origin === "file";
  const byGene = own && manifest.rows !== "probe";
  const record = (f: { file: string; bytes: number; sha256: string }) =>
    `${f.file}, ${formatCount(f.bytes)} bytes, SHA-256 ${f.sha256}`;
  const { table, sample_sheet: sheet, gene_info: geneInfo } = manifest.source ?? {};
  const sentences = [
    own && table && sheet
      ? `Expression data came from the user's own files, an expression table (${record(table)}) and a sample sheet (${record(sheet)}), with ${formatCount(manifest.n_samples)} samples. Both were read in the browser and sent nowhere.`
      : `Expression data for ${manifest.accession} (platform ${manifest.platform}, ${formatCount(manifest.n_samples)} samples) came from the Gene Expression Omnibus.`,
    prep.log_scale.transformed
      ? "Values were log2-transformed."
      : "Values were already on a log2 scale and were used as given.",
    byGene && geneInfo
      ? `Rows were matched to genes by ${manifest.rows === "entrez" ? "Entrez Gene ID" : "gene symbol"} with NCBI Gene (${geneInfo.file} of ${prep.annotation_file.date}, ${formatCount(geneInfo.bytes)} bytes, SHA-256 ${geneInfo.sha256}); rows matching no gene or several genes were set aside, and ${collapse.replace("several probes", "several rows")}, giving ${formatCount(manifest.n_genes)} genes.`
      : `Probes were mapped to genes with the ${prep.annotation_file.title} annotation (${prep.annotation_file.date}); control probes and probes matching no gene or several genes were set aside, and ${collapse}, giving ${formatCount(manifest.n_genes)} genes.`,
    `For each gene, ${b} and ${a} samples (${trait}) were compared with ${test}; the log2 fold change is the mean log2 expression of the ${b} samples minus that of the ${a} samples, and p-values were adjusted across genes with the Benjamini–Hochberg method (FDR).`,
    ...(scope.length > 0 ? [`The comparison ${listText(scope)}.`] : []),
    `A gene counted as changed at FDR < ${fdr} and at least ${fold}-fold (|log2 fold change| ≥ ${Number(log2fc.toFixed(3))}).`,
    `Over-representation of the changed genes, and of those higher in each group, in the ${manifest.gene_sets.name} gene sets (version ${manifest.gene_sets.version}) was tested with a one-sided hypergeometric test against all tested genes, with Benjamini–Hochberg FDR across sets.`,
    ...(smallest !== undefined && largest !== undefined
      ? [`Only sets of ${smallest}–${largest} genes, counting tested genes, were tested.`]
      : []),
    `Results were computed with ${listText(software)}.`,
  ];
  if (own) {
    if (manifest.rows === "probe") {
      const annotations = Object.values(manifest.source.annotation ?? {}).map(record);
      sentences.splice(
        1,
        0,
        `The platform annotation (${annotations.join("; ")}) was downloaded from NCBI in the browser.`,
      );
    }
    if (browserPython) {
      sentences.push(`The data were prepared and analyzed in the browser with ${browserPython}.`);
    }
  } else if (manifest.origin === "browser") {
    const { series_matrix: matrix, annotation = {} } = manifest.source;
    const annotations = Object.values(annotation).map(record).join("; ");
    sentences.splice(
      1,
      0,
      `The series matrix (${matrix ? record(matrix) : ""}) and the platform annotation (${annotations}) were downloaded from NCBI in the browser.`,
    );
    if (browserPython) {
      sentences.push(`The series was prepared and analyzed in the browser with ${browserPython}.`);
    }
  } else if (browserPython) {
    sentences.push(
      comparisonInBrowser
        ? `The comparison and its gene sets were recalculated in the browser with ${browserPython}.`
        : `Gene sets at these cutoffs were recalculated in the browser with ${browserPython}.`,
    );
    if (selfCheck === "passed")
      sentences.push(
        "A self-check recomputed the stored default comparison in the browser and matched it within a relative difference of 1e-6.",
      );
    if (selfCheck === "failed")
      sentences.push(
        "A self-check that recomputed the stored default comparison in the browser did not match it, so these results may differ from the pipeline's.",
      );
  }
  return sentences.join(" ");
}

/** The test, as methodsText names it after "compared with". */
function testText(
  kwargs: CompareKwargs,
  pairs: number | null,
  prior: CompareResult["prior"] | null,
): string {
  const complete = `${pairs ?? "the"} complete pairs`;
  if (kwargs.method !== "moderated")
    return kwargs.paired ? `a paired t-test on ${complete}` : "Welch's t-test";
  const test = kwargs.paired ? `a moderated paired t-test on ${complete}` : "a moderated t-test";
  let shrinkage = "";
  if (prior?.df === null)
    shrinkage =
      ", where every gene took the variance shared by all tested genes (infinite prior degrees of freedom)";
  else if (prior?.df === 0)
    shrinkage = ", where too few genes were tested to share a variance, so each gene kept its own";
  else if (prior)
    shrinkage = `, shrinking each gene's variance toward a prior estimated from all tested genes (${Number(prior.df.toPrecision(3))} prior degrees of freedom)`;
  return `${test} as in limma (empirical Bayes; Smyth 2004)${shrinkage}`;
}

/** The choices behind the report, as pretty-printed JSON, so the analysis can be redone. */
export function settingsJson({
  manifest,
  comparison,
  fdr,
  log2fc,
  fold,
  direction,
  url,
}: {
  manifest: Manifest;
  /** The comparison's id, or its slug when it isn't stored. */
  comparison: { id: string; kwargs: CompareKwargs };
  fdr: number;
  log2fc: number;
  fold: number;
  direction: Direction;
  url: string;
}): string {
  const settings = {
    accession: manifest.accession,
    // Stored comparisons don't record their test, which is Welch's.
    comparison: {
      id: comparison.id,
      ...comparison.kwargs,
      method: comparison.kwargs.method ?? "welch",
    },
    cutoffs: { fdr, log2fc, fold },
    direction,
    gene_sets: { name: manifest.gene_sets.name, version: manifest.gene_sets.version },
    software: manifest.software,
    url,
  };
  return `${JSON.stringify(settings, null, 2)}\n`;
}

/** Every column of the sample table, in its order. */
export function samplesCsv(samples: Samples): string {
  const columns = Object.keys(samples);
  const rows: CsvField[][] = samples.sample_id.map((_, i) =>
    columns.map((column) => samples[column][i] ?? null),
  );
  return toCsv(columns, rows);
}

/** Each sample's quartiles, its median correlation with the others, and whether it was
 *  flagged. */
export function qualityCsv(qc: QcResult): string {
  const header = ["sample_id", "min", "q1", "median", "q3", "max", "median_correlation", "flagged"];
  const rows: CsvField[][] = qc.sample_id.map((id, i) => [
    id,
    qc.min[i],
    qc.q1[i],
    qc.median[i],
    qc.q3[i],
    qc.max[i],
    qc.median_correlation[i],
    qc.outlier[i],
  ]);
  return toCsv(header, rows);
}

const TEST_NAMES: Record<string, string> = { kruskal: "Kruskal-Wallis", spearman: "Spearman" };

/** The Sample map's trait table: each trait tested against each component's scores, with the
 *  test's statistic (H for Kruskal-Wallis, rho for Spearman), its p-value, and its FDR across
 *  all the tests. */
export function traitTestsCsv(pca: PcaResult): string {
  const tests = pca.associations;
  const header = ["trait", "pc", "test", "statistic", "p", "fdr"];
  const rows: CsvField[][] = tests.trait.map((trait, i) => [
    trait,
    tests.pc[i],
    TEST_NAMES[tests.test[i]] ?? tests.test[i],
    tests.statistic[i],
    tests.p[i],
    tests.fdr[i],
  ]);
  return toCsv(header, rows);
}
