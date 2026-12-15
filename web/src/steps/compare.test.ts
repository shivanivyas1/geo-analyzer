import { describe, expect, test } from "vitest";
import {
  classify,
  comparisonLabel,
  countChanged,
  labelGenes,
  leftOutClause,
  pCutoff,
  priorNote,
  resultsCsv,
} from "./compare";
import { GENES, RESULT, TUMOR_VS_NORMAL } from "./compare.fixture";

describe("classify", () => {
  test("a gene changes when its FDR is below the cutoff and its fold change reaches it", () => {
    // Gene 2's FDR equals the cutoff, so it is not below it; gene 1's |log2 FC| equals the
    // cutoff, so it counts. Gene 5 has no p-value.
    expect([...classify(RESULT, 0.05, 1)]).toEqual([1, 0, -1, 0, 0]);
  });
  test("countChanged counts each direction", () => {
    expect(countChanged(classify(RESULT, 0.05, 1))).toEqual({ up: 1, down: 1, all: 2 });
  });
});

test("pCutoff is the largest p among genes below the FDR cutoff, or null", () => {
  expect(pCutoff(RESULT, 0.05)).toBe(0.002);
  expect(pCutoff(RESULT, 0.001)).toBeNull();
});

test("labelGenes picks the smallest p-values on each side", () => {
  const classes = classify(RESULT, 0.1, 1);
  expect(labelGenes(RESULT, classes)).toEqual([0, 1, 2]);
  expect(labelGenes(RESULT, classes, 1)).toEqual([0, 2]);
});

test("comparisonLabel names the moderated t-test last", () => {
  expect(comparisonLabel({ ...TUMOR_VS_NORMAL, paired: true, method: "moderated" })).toBe(
    "tissue: tumor vs normal, paired by patient, moderated t-test",
  );
  expect(comparisonLabel({ ...TUMOR_VS_NORMAL, method: "welch" })).toBe("tissue: tumor vs normal");
});

test("comparisonLabel names the groups, pairing and subset", () => {
  expect(comparisonLabel(TUMOR_VS_NORMAL)).toBe("tissue: tumor vs normal");
  expect(comparisonLabel({ ...TUMOR_VS_NORMAL, paired: true })).toBe(
    "tissue: tumor vs normal, paired by patient",
  );
  expect(
    comparisonLabel({
      trait: "smoking",
      group_a: "never",
      group_b: "current",
      subset: { tissue: "tumor" },
      paired: false,
      excluded: [],
    }),
  ).toBe("smoking: current vs never, tumor samples only");
});

test("leftOutClause says how many samples were left out, for the end of a sentence", () => {
  expect(leftOutClause(TUMOR_VS_NORMAL)).toBe("");
  expect(leftOutClause({ ...TUMOR_VS_NORMAL, excluded: ["GSM1"] })).toBe(" with 1 sample left out");
  expect(leftOutClause({ ...TUMOR_VS_NORMAL, excluded: ["GSM1", "GSM2"] })).toBe(
    " with 2 samples left out",
  );
});

test("resultsCsv has a line per gene, untested ones included, with the result at the cutoffs", () => {
  const lines = resultsCsv(GENES, RESULT, classify(RESULT, 0.05, 1), TUMOR_VS_NORMAL).split("\n");
  expect(lines).toEqual([
    "gene_id,gene_symbol,gene_title,log2fc,mean_normal,mean_tumor,p,fdr,n_normal,n_tumor,result",
    "1,A1BG,alpha-1-B glycoprotein,1,5,6,0.001,0.01,3,3,higher in tumor",
    '2,NAT2,"kinase, ""alpha""",2,6,8,0.02,0.05,3,3,not changed',
    "3,SPP1,,-1.5,7,5.5,0.002,0.01,3,3,higher in normal",
    "4,TP53,tumor protein p53,3,8,11,0.1,0.2,3,3,not changed",
    "5,XIST,X inactive specific transcript,5,9,14,,,3,3,not tested: no variation in either group",
    "",
  ]);
});

test("priorNote says what the moderated t-test's prior added", () => {
  expect(priorNote({ df: 3.6489, variance: 0.078 }, 12502)).toBe(
    "Each gene's variance was pulled toward the typical variance of all 12,502 tested genes, which adds 3.6 degrees of freedom to each gene's test.",
  );
  expect(priorNote({ df: 141.2, variance: 0.2 }, 50)).toContain("adds 141 degrees of freedom");
  expect(priorNote({ df: null, variance: 0.2 }, 50)).toBe(
    "The 50 tested genes' variances were so alike that each gene was tested with their shared variance.",
  );
  expect(priorNote({ df: 0, variance: null }, 2)).toBe(
    "Too few genes were tested to share a variance, so each gene was tested with its own.",
  );
});
