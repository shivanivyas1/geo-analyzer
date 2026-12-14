import { expect, test } from "vitest";
import { downloadName } from "./fileNames";

const CUTOFFS = { fdr: 0.05, fold: 2 };

test("a gene table's name says the comparison and the cutoffs", () => {
  expect(downloadName("GSE10072", "genes", { slug: "tumor-vs-normal", cutoffs: CUTOFFS })).toBe(
    "GSE10072_tumor-vs-normal_fdr0.05_2fold_genes.csv",
  );
});

test("left-out samples are counted in the name", () => {
  expect(
    downloadName("GSE10072", "genes", { slug: "tumor-vs-normal", out: 1, cutoffs: CUTOFFS }),
  ).toBe("GSE10072_tumor-vs-normal_without-1-sample_fdr0.05_2fold_genes.csv");
  expect(downloadName("GSE10072", "trait_tests", { out: 3 })).toBe(
    "GSE10072_without-3-samples_trait_tests.csv",
  );
  expect(downloadName("GSE10072", "trait_tests", { out: 0 })).toBe("GSE10072_trait_tests.csv");
});

test("settings are JSON; tables that never change carry only the dataset", () => {
  expect(downloadName("GSE10072", "settings", { slug: "tumor-vs-normal", cutoffs: CUTOFFS })).toBe(
    "GSE10072_tumor-vs-normal_fdr0.05_2fold_settings.json",
  );
  expect(downloadName("GSE10072", "samples")).toBe("GSE10072_samples.csv");
  expect(downloadName("GSE10072", "quality")).toBe("GSE10072_quality.csv");
});
