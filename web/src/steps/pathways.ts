import { type CsvField, toCsv } from "../csv";
import type { Manifest } from "../data/bundle";
import type { GeneSetTable, Genes, PathwaysResult } from "../data/types";
import { type Direction, FOLD_CHOICES } from "../settings";
import { sortRows } from "../table";

/** The Pathways step's display logic. Python ran every test; this only names the sets, counts
 *  rows and writes the table out. */

export const DIRECTIONS: readonly Direction[] = ["all", "up", "down"];

/** "HALLMARK_E2F_TARGETS" → "E2F TARGETS": the set's name without its collection. */
export function setLabel(name: string): string {
  return name.replace(/^HALLMARK_/, "").replaceAll("_", " ");
}

/** How many sets have an FDR below the cutoff. */
export function significantSets(table: GeneSetTable, fdr = 0.05): number {
  return table.fdr.filter((q) => q !== null && q < fdr).length;
}

/** A set's changed genes, which Python lists by Entrez ID, with their symbols, in
 *  alphabetical order of symbol. */
export function setGenes(
  ids: string[],
  symbolOf: Map<string, string>,
): { id: string; symbol: string }[] {
  return sortRows(
    ids.map((id) => ({ id, symbol: symbolOf.get(id) ?? id })),
    (gene) => gene.symbol,
    "ascending",
  );
}

export function symbolMap(genes: Genes): Map<string, string> {
  return new Map(genes.gene_id.map((id, i) => [id, genes.gene_symbol[i]]));
}

/** Every direction's table: all changed genes, then those higher in group B, then those
 *  higher in group A, each in Python's order (by p). */
export function pathwaysCsv(result: PathwaysResult, genes: Genes): string {
  const symbolOf = symbolMap(genes);
  const header = [
    "direction",
    "gene_set",
    "size",
    "changed",
    "expected",
    "fold_enrichment",
    "p",
    "fdr",
    "genes",
  ];
  const rows: CsvField[][] = DIRECTIONS.flatMap((direction) => {
    const table = result[direction];
    return table.name.map((name, i) => [
      direction,
      name,
      table.size[i],
      table.overlap[i],
      table.expected[i],
      table.fold_enrichment[i],
      table.p[i],
      table.fdr[i],
      setGenes(table.genes[i], symbolOf)
        .map((gene) => gene.symbol)
        .join(" "),
    ]);
  });
  return toCsv(header, rows);
}

/** The cutoffs a comparison's gene sets are stored at, as settings, or null when none are
 *  stored (or not at cutoffs the settings offer). */
export function storedCutoffs(
  manifest: Manifest,
  comparisonId: string,
): { fdr: number; fold: number } | null {
  const record = manifest.results.find(
    (candidate) => candidate.function === "pathways" && candidate.id === comparisonId,
  );
  if (!record) return null;
  const fold = FOLD_CHOICES.find((choice) => choice.log2 === record.kwargs.log2fc)?.fold;
  const fdr = record.kwargs.fdr;
  return fold !== undefined && typeof fdr === "number" ? { fdr, fold } : null;
}
