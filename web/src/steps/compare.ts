import { type CsvField, toCsv } from "../csv";
import type { CompareKwargs } from "../data/bundle";
import type { CompareResult, Genes } from "../data/types";
import { formatCount } from "../format";
import { sortRows } from "../table";

/** The Compare step's display logic. Python computed every statistic; this only sorts genes
 *  into changed or not at the chosen cutoffs, counts them and names things. */

/** Each gene at these cutoffs: 1 higher in group B, −1 higher in group A, 0 not changed or not
 *  tested. A gene changes when its FDR is below the cutoff and its |log2 FC| reaches it. */
export function classify(result: CompareResult, fdr: number, log2fc: number): Int8Array {
  const classes = new Int8Array(result.p.length);
  for (let i = 0; i < classes.length; i++) {
    const q = result.fdr[i];
    const change = result.log2fc[i];
    if (result.p[i] === null || q === null || change === null) continue;
    if (q < fdr && Math.abs(change) >= log2fc && change !== 0) classes[i] = change > 0 ? 1 : -1;
  }
  return classes;
}

export function countChanged(classes: Int8Array): { up: number; down: number; all: number } {
  let up = 0;
  let down = 0;
  for (const value of classes) {
    if (value === 1) up++;
    else if (value === -1) down++;
  }
  return { up, down, all: up + down };
}

/** Where the volcano's FDR line goes: the largest p-value among genes whose FDR is below the
 *  cutoff, or null when no gene's is. */
export function pCutoff(result: CompareResult, fdr: number): number | null {
  let cut: number | null = null;
  result.p.forEach((p, i) => {
    const q = result.fdr[i];
    if (p !== null && q !== null && q < fdr && (cut === null || p > cut)) cut = p;
  });
  return cut;
}

/** The genes the volcano names: on each side, the changed genes with the smallest p-values,
 *  at most perSide of them, higher in B first. */
export function labelGenes(result: CompareResult, classes: Int8Array, perSide = 3): number[] {
  const side = (direction: number) => {
    const members: number[] = [];
    classes.forEach((value, i) => {
      if (value === direction) members.push(i);
    });
    return sortRows(members, (i) => result.p[i], "ascending").slice(0, perSide);
  };
  return [...side(1), ...side(-1)];
}

/** "tissue: tumor vs normal", then ", paired by patient" and ", tumor samples only" as apply. */
export function comparisonLabel(kwargs: CompareKwargs): string {
  let label = `${kwargs.trait}: ${kwargs.group_b} vs ${kwargs.group_a}`;
  if (kwargs.paired) label += ", paired by patient";
  for (const value of Object.values(kwargs.subset ?? {})) label += `, ${value} samples only`;
  if (kwargs.method === "moderated") label += ", moderated t-test";
  return label;
}

/** What the moderated t-test's prior did, for a sentence under the change summary. */
export function priorNote(prior: NonNullable<CompareResult["prior"]>, tested: number): string {
  const genes = formatCount(tested);
  if (prior.df === null)
    return `The ${genes} tested genes' variances were so alike that each gene was tested with their shared variance.`;
  if (prior.df === 0)
    return "Too few genes were tested to share a variance, so each gene was tested with its own.";
  const df = prior.df >= 10 ? formatCount(Math.round(prior.df)) : prior.df.toFixed(1);
  return `Each gene's variance was pulled toward the typical variance of all ${genes} tested genes, which adds ${df} degrees of freedom to each gene's test.`;
}

/** " with 2 samples left out", to end a sentence about a comparison; "" when none were. A
 *  stored comparison has the same label as its versions with samples left out, so a message
 *  about one of those needs this to say which it means. */
export function leftOutClause(kwargs: CompareKwargs): string {
  const n = kwargs.excluded.length;
  return n === 0 ? "" : ` with ${n} ${n === 1 ? "sample" : "samples"} left out`;
}

/** Words for each gene's result: "higher in tumor", "higher in normal", "not changed", or
 *  "not tested: " and the reason Python gave. */
export function describeResults(
  result: CompareResult,
  classes: Int8Array,
  groupA: string,
  groupB: string,
): (gene: number) => string {
  const reasons = new Map(
    result.not_tested.gene_index.map((gene, k) => [gene, result.not_tested.reason[k]]),
  );
  return (gene) => {
    if (result.p[gene] === null) {
      const reason = reasons.get(gene);
      return reason ? `not tested: ${reason}` : "not tested";
    }
    if (classes[gene] === 1) return `higher in ${groupB}`;
    if (classes[gene] === -1) return `higher in ${groupA}`;
    return "not changed";
  };
}

/** Every gene with its statistics and its result at the chosen cutoffs, untested ones too. */
export function resultsCsv(
  genes: Genes,
  result: CompareResult,
  classes: Int8Array,
  kwargs: CompareKwargs,
): string {
  const a = kwargs.group_a;
  const b = kwargs.group_b;
  const describe = describeResults(result, classes, a, b);
  const header = [
    "gene_id",
    "gene_symbol",
    "gene_title",
    "log2fc",
    `mean_${a}`,
    `mean_${b}`,
    "p",
    "fdr",
    `n_${a}`,
    `n_${b}`,
    "result",
  ];
  const rows: CsvField[][] = genes.gene_id.map((id, i) => [
    id,
    genes.gene_symbol[i],
    genes.gene_title[i],
    result.log2fc[i],
    result.mean_a[i],
    result.mean_b[i],
    result.p[i],
    result.fdr[i],
    result.n_a[i],
    result.n_b[i],
    describe(i),
  ]);
  return toCsv(header, rows);
}
