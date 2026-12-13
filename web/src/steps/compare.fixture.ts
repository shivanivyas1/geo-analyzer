import type { CompareKwargs } from "../data/bundle";
import type { CompareResult, Genes } from "../data/types";

/** Five genes for the Compare tests. Gene 2's title holds a comma and quotes; gene 5 wasn't
 *  tested. At FDR 0.05 and 2-fold, gene 1 is higher in tumor and gene 3 higher in normal. */
export const RESULT: CompareResult = {
  samples_a: ["a1", "a2", "a3"],
  samples_b: ["b1", "b2", "b3"],
  log2fc: [1, 2, -1.5, 3, 5],
  mean_a: [5, 6, 7, 8, 9],
  mean_b: [6, 8, 5.5, 11, 14],
  t: [3, 2, -3, 1, null],
  p: [0.001, 0.02, 0.002, 0.1, null],
  fdr: [0.01, 0.05, 0.01, 0.2, null],
  n_a: [3, 3, 3, 3, 3],
  n_b: [3, 3, 3, 3, 3],
  tested: 4,
  mean_all: [5.5, 7, 6.25, 9.5, 11.5],
  p_histogram: {
    edges: Array.from({ length: 21 }, (_, i) => i / 20),
    counts: [2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  },
  top_genes: {
    gene_index: [0, 2],
    z: [
      [-1, -0.5, -0.2, 0.3, 0.6, 4],
      [1.2, 0.8, 0.4, -0.6, -0.9, null],
    ],
  },
  not_tested: { gene_index: [4], reason: ["no variation in either group"] },
};

export const GENES: Genes = {
  gene_id: ["1", "2", "3", "4", "5"],
  gene_symbol: ["A1BG", "NAT2", "SPP1", "TP53", "XIST"],
  gene_title: [
    "alpha-1-B glycoprotein",
    'kinase, "alpha"',
    null,
    "tumor protein p53",
    "X inactive specific transcript",
  ],
  probe_id: ["p1", "p2", "p3", "p4", "p5"],
};

export const TUMOR_VS_NORMAL: CompareKwargs = {
  trait: "tissue",
  group_a: "normal",
  group_b: "tumor",
  subset: null,
  paired: false,
  excluded: [],
};
