import { expect, test } from "vitest";
import type { Manifest } from "../data/bundle";
import type { Comparison } from "../data/results";
import type { PcaResult, QcResult, Samples } from "../data/types";
import { TUMOR_VS_NORMAL } from "./compare.fixture";
import { methodsText, qualityCsv, samplesCsv, settingsJson, traitTestsCsv } from "./report";

const MANIFEST = {
  accession: "GSE10072",
  title: "Gene expression signature of cigarette smoking",
  platform: "GPL96",
  n_genes: 12502,
  n_samples: 107,
  software: {
    geo_analyzer: "0.1.0",
    numpy: "2.5.5",
    pandas: "3.1.2",
    python: "3.12.12",
    scipy: "1.18.1",
  },
  gene_sets: {
    name: "MSigDB Hallmark",
    version: "2026.2.Hs",
    url: "https://data.broadinstitute.org/gsea-msigdb/msigdb/release/2026.2.Hs/h.all.v2026.2.Hs.entrez.gmt",
    license: "CC BY 4.0",
    citation: "Liberzon et al. 2015, Cell Systems, PMID 26771021",
  },
  preparation: {
    annotation_file: {
      platform: "GPL96",
      title: "[HG-U133A] Affymetrix Human Genome U133A Array",
      date: "Aug 09 2016",
    },
    log_scale: { needs_log2: false, transformed: false },
    collapse_method: "max_mean",
  },
  citation: "Landi et al. 2008, PLoS ONE, PMID 18297132",
} as unknown as Manifest;

const COMPARISON: Comparison = {
  id: "tumor-vs-normal",
  file: "compare.tumor-vs-normal.json",
  kwargs: TUMOR_VS_NORMAL,
};
const PAIRED: Comparison = {
  id: "tumor-vs-normal-paired",
  file: "compare.tumor-vs-normal-paired.json",
  kwargs: { ...TUMOR_VS_NORMAL, paired: true },
};
const INPUT = {
  manifest: MANIFEST,
  comparison: COMPARISON,
  pairs: null,
  fdr: 0.05,
  log2fc: 1,
  fold: 2,
  browserPython: null,
  comparisonInBrowser: false,
  selfCheck: null,
  prior: null,
};

test("methodsText says what was done, in order, with the numbers that matter", () => {
  const text = methodsText(INPUT);
  for (const part of [
    "GSE10072",
    "GPL96",
    "107 samples",
    "12,502 genes",
    "Welch's t-test",
    "Benjamini–Hochberg",
    "FDR < 0.05",
    "2-fold",
    "Hallmark",
    "2026.2.Hs",
    "NumPy 2.5.5",
  ]) {
    expect(text).toContain(part);
  }
  expect(text.indexOf("GSE10072")).toBeLessThan(text.indexOf("Welch's t-test"));
  expect(text.indexOf("Welch's t-test")).toBeLessThan(text.indexOf("Hallmark"));
  expect(text).not.toContain("recalculated in the browser");
});

test("methodsText names the paired test and the browser recalculation when they apply", () => {
  expect(methodsText({ ...INPUT, comparison: PAIRED, pairs: 33 })).toContain(
    "paired t-test on 33 complete pairs",
  );
  const browserPython = "Python 3.14.2, NumPy 2.4.6, SciPy 1.18.0, Pyodide 314.0.8";
  expect(methodsText({ ...INPUT, browserPython })).toContain(
    `recalculated in the browser with ${browserPython}`,
  );
});

test("settingsJson records the comparison, cutoffs and link", () => {
  const json = settingsJson({
    manifest: MANIFEST,
    comparison: COMPARISON,
    fdr: 0.05,
    log2fc: 1,
    fold: 2,
    direction: "all",
    url: "https://example.org/#/GSE10072/report",
  });
  const settings = JSON.parse(json);
  expect(settings.comparison.id).toBe("tumor-vs-normal");
  expect(settings.comparison.group_b).toBe("tumor");
  expect(settings.comparison.method).toBe("welch");
  expect(settings.cutoffs).toEqual({ fdr: 0.05, log2fc: 1, fold: 2 });
  expect(settings.gene_sets).toEqual({ name: "MSigDB Hallmark", version: "2026.2.Hs" });
  expect(settings.url).toBe("https://example.org/#/GSE10072/report");
  expect(json).toContain('\n  "accession": "GSE10072"');
});

test("samplesCsv writes every column of the sample table", () => {
  const samples = {
    sample_id: ["GSM1", "GSM2"],
    tissue: ["tumor", "normal"],
    age: [69, null],
  } as Samples;
  expect(samplesCsv(samples)).toBe("sample_id,tissue,age\nGSM1,tumor,69\nGSM2,normal,\n");
});

test("qualityCsv writes each sample's quartiles, median correlation and flag", () => {
  const qc = {
    sample_id: ["GSM1"],
    min: [3.5],
    q1: [6],
    median: [7.25],
    q3: [8.5],
    max: [15],
    median_correlation: [0.88],
    outlier: [true],
    outlier_cutoff: 0.9,
    correlation: [[1]],
  } as QcResult;
  expect(qualityCsv(qc)).toBe(
    "sample_id,min,q1,median,q3,max,median_correlation,flagged\nGSM1,3.5,6,7.25,8.5,15,0.88,true\n",
  );
});

test("traitTestsCsv writes each trait's test against each component", () => {
  const pca = {
    sample_id: [],
    scores: [],
    variance_explained: [],
    associations: {
      trait: ["tissue", "age"],
      pc: [1, 2],
      test: ["kruskal", "spearman"],
      statistic: [78.8, -0.25],
      p: [6.7e-19, 0.01],
      fdr: [1.6e-17, null],
    },
  } as PcaResult;
  expect(traitTestsCsv(pca)).toBe(
    "trait,pc,test,statistic,p,fdr\ntissue,1,Kruskal-Wallis,78.8,6.7e-19,1.6e-17\nage,2,Spearman,-0.25,0.01,\n",
  );
});

test("methodsText names the moderated t-test and its prior", () => {
  const moderated = (comparison: Comparison) => ({
    ...comparison,
    kwargs: { ...comparison.kwargs, method: "moderated" as const },
  });
  const prior = { df: 3.6489062933361702, variance: 0.078 };
  expect(methodsText({ ...INPUT, comparison: moderated(COMPARISON), prior })).toContain(
    "were compared with a moderated t-test as in limma (empirical Bayes; Smyth 2004), shrinking each gene's variance toward a prior estimated from all tested genes (3.65 prior degrees of freedom);",
  );
  const paired = methodsText({ ...INPUT, comparison: moderated(PAIRED), pairs: 33, prior });
  expect(paired).toContain("a moderated paired t-test on 33 complete pairs as in limma");
  const shared = methodsText({
    ...INPUT,
    comparison: moderated(COMPARISON),
    prior: { df: null, variance: 0.078 },
  });
  expect(shared).toContain(
    "as in limma (empirical Bayes; Smyth 2004), where every gene took the variance shared by all tested genes (infinite prior degrees of freedom);",
  );
  expect(methodsText({ ...INPUT, comparison: moderated(COMPARISON) })).toContain(
    "a moderated t-test as in limma (empirical Bayes; Smyth 2004);",
  );
  expect(methodsText(INPUT)).toContain("with Welch's t-test;");
});

test("methodsText reports the self-check when results were recalculated in the browser", () => {
  const browserPython = "Python 3.14.2, NumPy 2.4.6, SciPy 1.18.0, Pyodide 314.0.8";
  expect(methodsText({ ...INPUT, browserPython, selfCheck: "passed" })).toContain(
    "A self-check recomputed the stored default comparison in the browser and matched it within a relative difference of 1e-6.",
  );
  expect(methodsText({ ...INPUT, browserPython, selfCheck: "failed" })).toContain(
    "A self-check that recomputed the stored default comparison in the browser did not match it, so these results may differ from the pipeline's.",
  );
  expect(methodsText({ ...INPUT, selfCheck: "passed" })).not.toContain("self-check");
});

test("methodsText says when the comparison itself was recalculated in the browser", () => {
  const browserPython = "Python 3.14.2, NumPy 2.4.6, SciPy 1.18.0, Pyodide 314.0.8";
  expect(methodsText({ ...INPUT, browserPython, comparisonInBrowser: true })).toContain(
    `The comparison and its gene sets were recalculated in the browser with ${browserPython}.`,
  );
  expect(methodsText({ ...INPUT, browserPython })).toContain(
    `Gene sets at these cutoffs were recalculated in the browser with ${browserPython}.`,
  );
});

test("methodsText names the control probes and the gene-set size window, and its asides end", () => {
  const sized = {
    ...MANIFEST,
    gene_sets: { ...MANIFEST.gene_sets, min_size: 10, max_size: 500 },
  } as Manifest;
  const subset: Comparison = {
    id: "current-vs-never-tumors",
    file: "compare.current-vs-never-tumors.json",
    kwargs: {
      ...TUMOR_VS_NORMAL,
      trait: "smoking",
      group_a: "never",
      group_b: "current",
      subset: { tissue: "tumor" },
      excluded: ["GSM1"],
    },
  };
  const text = methodsText({ ...INPUT, manifest: sized, comparison: subset });
  expect(text).toContain("control probes");
  expect(text).toContain("sets of 10–500 genes");
  expect(text).toContain("The comparison used only tumor samples and left out sample GSM1.");
  expect(text).toContain(
    "the log2 fold change is the mean log2 expression of the current samples minus that of the never samples",
  );
  expect(text).not.toContain(", among");
  expect(methodsText(INPUT)).not.toContain("sets of 10–500 genes");
});

test("a downloaded series' methods name its files and say it was prepared in the browser", () => {
  const record = { url: "u", bytes: 1234, sha256: "abc" };
  const manifest = {
    ...MANIFEST,
    origin: "browser",
    source: {
      series_matrix: { ...record, file: "GSE1_series_matrix.txt.gz" },
      annotation: { GPL96: { ...record, file: "GPL96.annot.gz" } },
    },
  } as unknown as Manifest;
  const text = methodsText({ ...INPUT, manifest, browserPython: "Pyodide 314.0.8" });
  expect(text).toContain(
    "The series matrix (GSE1_series_matrix.txt.gz, 1,234 bytes, SHA-256 abc) and the platform annotation (GPL96.annot.gz, 1,234 bytes, SHA-256 abc) were downloaded from NCBI in the browser.",
  );
  expect(text).toContain(
    "The series was prepared and analyzed in the browser with Pyodide 314.0.8.",
  );
  expect(text).not.toContain("self-check");
});

test("own files' methods name both files, how rows became genes, and that they stayed in the browser", () => {
  const local = { bytes: 1234, sha256: "abc" };
  const manifest = {
    ...MANIFEST,
    accession: "file",
    origin: "file",
    rows: "symbol",
    platform: null,
    source: {
      table: { ...local, file: "own.csv" },
      sample_sheet: { ...local, file: "samples.csv" },
      gene_info: { ...local, url: "u", file: "Homo_sapiens.gene_info.gz" },
    },
    preparation: {
      ...MANIFEST.preparation,
      annotation_file: {
        platform: "NCBI Gene",
        title: "Homo_sapiens.gene_info.gz",
        date: "17 Dec 2026",
      },
    },
  } as unknown as Manifest;
  const text = methodsText({ ...INPUT, manifest, browserPython: "Pyodide 314.0.8" });
  expect(text).toContain(
    "Expression data came from the user's own files, an expression table (own.csv, 1,234 bytes, SHA-256 abc) and a sample sheet (samples.csv, 1,234 bytes, SHA-256 abc), with 107 samples. Both were read in the browser and sent nowhere.",
  );
  expect(text).toContain(
    "Rows were matched to genes by gene symbol with NCBI Gene (Homo_sapiens.gene_info.gz of 17 Dec 2026, 1,234 bytes, SHA-256 abc); rows matching no gene or several genes were set aside, and where several rows matched one gene, the one with the highest mean expression was kept, giving",
  );
  expect(text).toContain(
    "The data were prepared and analyzed in the browser with Pyodide 314.0.8.",
  );
  expect(text).not.toContain("Gene Expression Omnibus");
});
