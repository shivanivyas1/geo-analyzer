/** The tables the app can download. */
export type Table = "samples" | "quality" | "trait_tests" | "genes" | "gene_sets" | "settings";

/** A download's file name, saying what is in it: the dataset; then, when they shaped the
 *  table, the comparison, how many samples were left out and the cutoffs; then the table. For
 *  example "GSE10072_tumor-vs-normal_without-1-sample_fdr0.05_2fold_genes.csv". */
export function downloadName(
  accession: string,
  table: Table,
  parts: { slug?: string; out?: number; cutoffs?: { fdr: number; fold: number } } = {},
): string {
  const { slug, out = 0, cutoffs } = parts;
  const name = [accession];
  if (slug) name.push(slug);
  if (out > 0) name.push(`without-${out}-${out === 1 ? "sample" : "samples"}`);
  if (cutoffs) name.push(`fdr${cutoffs.fdr}_${cutoffs.fold}fold`);
  name.push(table);
  return `${name.join("_")}.${table === "settings" ? "json" : "csv"}`;
}
