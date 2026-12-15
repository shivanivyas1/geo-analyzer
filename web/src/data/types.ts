/** The stored results and Python's answers, as geo_analyzer writes them: columnar JSON with
 *  null for a missing value. */

export type Num = number | null;

/** samples.json: one column per trait, one entry per sample, in bundle order. */
export type Samples = { sample_id: string[] } & Record<string, (string | number | null)[]>;

/** genes.json, in the expression matrix's row order. */
export interface Genes {
  gene_id: string[];
  gene_symbol: string[];
  gene_title: (string | null)[];
  probe_id: string[];
}

/** qc.json */
export interface QcResult {
  sample_id: string[];
  min: Num[];
  q1: Num[];
  median: Num[];
  q3: Num[];
  max: Num[];
  median_correlation: Num[];
  outlier: boolean[];
  outlier_cutoff: Num;
  correlation: Num[][];
}

/** pca.json */
export interface PcaResult {
  sample_id: string[];
  /** scores[pc][sample] */
  scores: Num[][];
  variance_explained: Num[];
  associations: {
    trait: string[];
    pc: number[];
    test: string[];
    statistic: Num[];
    p: Num[];
    fdr: Num[];
  };
}

/** compare.<id>.json, one entry per gene in genes.json order. */
export interface CompareResult {
  samples_a: string[];
  samples_b: string[];
  log2fc: Num[];
  mean_a: Num[];
  mean_b: Num[];
  t: Num[];
  p: Num[];
  fdr: Num[];
  n_a: number[];
  n_b: number[];
  tested: number;
  mean_all: Num[];
  p_histogram: { edges: number[]; counts: number[] };
  top_genes: { gene_index: number[]; z: Num[][] };
  not_tested: { gene_index: number[]; reason: string[] };
  /** The moderated t-test's prior: its degrees of freedom (null when infinite) and variance
   *  (null when there were too few genes to estimate one). Absent for the other tests. */
  prior?: { df: number | null; variance: number | null };
}

export interface GeneSetTable {
  name: string[];
  size: number[];
  overlap: number[];
  expected: Num[];
  fold_enrichment: Num[];
  p: Num[];
  genes: string[][];
  fdr: Num[];
}

/** pathways.<id>.json, or Python's answer at other cutoffs. */
export interface PathwaysResult {
  background: number;
  changed: { up: number; down: number; all: number };
  up: GeneSetTable;
  down: GeneSetTable;
  all: GeneSetTable;
}

export interface GeneGroup {
  name: string;
  sample_id: string[];
  values: Num[];
  min: Num;
  q1: Num;
  median: Num;
  q3: Num;
  max: Num;
}

/** Python's gene(): one gene's values in each group of a comparison. */
export interface GeneResult {
  gene_id: string;
  paired: boolean;
  groups: [GeneGroup, GeneGroup];
}
