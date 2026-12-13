import { expect, test } from "vitest";
import type { Manifest } from "../data/bundle";
import type { GeneSetTable, Genes, PathwaysResult } from "../data/types";
import { pathwaysCsv, setLabel, significantSets, storedCutoffs } from "./pathways";

const GENES: Genes = {
  gene_id: ["983", "7157", "6696"],
  gene_symbol: ["CDK1", "TP53", "SPP1"],
  gene_title: ["cyclin dependent kinase 1", "tumor protein p53", "secreted phosphoprotein 1"],
  probe_id: ["203213_at", "201746_at", "209875_s_at"],
};

const TABLE: GeneSetTable = {
  name: ["HALLMARK_E2F_TARGETS", "HALLMARK_P53_PATHWAY"],
  size: [196, 194],
  overlap: [2, 0],
  expected: [8.25, 8.5],
  fold_enrichment: [0.25, 0],
  p: [0.5, 1],
  // Python lists a set's changed genes by Entrez ID.
  genes: [["7157", "983"], []],
  fdr: [0.75, null],
};

const RESULT: PathwaysResult = {
  background: 12502,
  changed: { up: 187, down: 372, all: 559 },
  all: TABLE,
  up: TABLE,
  down: TABLE,
};

test("setLabel drops the collection's prefix and the underscores", () => {
  expect(setLabel("HALLMARK_TNFA_SIGNALING_VIA_NFKB")).toBe("TNFA SIGNALING VIA NFKB");
  expect(setLabel("HALLMARK_E2F_TARGETS")).toBe("E2F TARGETS");
});

test("significantSets counts the FDRs below the cutoff and skips missing ones", () => {
  const fdr = [0.001, 0.049, 0.05, null, 0.2];
  const table = { ...TABLE, fdr };
  expect(significantSets(table)).toBe(2);
  expect(significantSets(table, 0.1)).toBe(3);
});

test("pathwaysCsv lists every direction's sets with their genes as symbols", () => {
  const lines = pathwaysCsv(RESULT, GENES).trimEnd().split("\n");
  expect(lines[0]).toBe("direction,gene_set,size,changed,expected,fold_enrichment,p,fdr,genes");
  expect(lines[1]).toBe("all,HALLMARK_E2F_TARGETS,196,2,8.25,0.25,0.5,0.75,CDK1 TP53");
  expect(lines[2]).toBe("all,HALLMARK_P53_PATHWAY,194,0,8.5,0,1,,");
  expect(lines.map((line) => line.split(",")[0])).toEqual([
    "direction",
    "all",
    "all",
    "up",
    "up",
    "down",
    "down",
  ]);
});

test("storedCutoffs gives the cutoffs a comparison's gene sets were stored at", () => {
  const record = (id: string, fdr: number, log2fc: number) => ({
    id,
    function: "pathways",
    kwargs: { comparison: {}, fdr, log2fc },
    file: `pathways.${id}.json`,
    bytes: 1,
    sha256: "",
  });
  const manifest = {
    results: [record("tumor-vs-normal", 0.05, 1), record("other", 0.01, 0.5849625007211562)],
  } as unknown as Manifest;
  expect(storedCutoffs(manifest, "tumor-vs-normal")).toEqual({ fdr: 0.05, fold: 2 });
  expect(storedCutoffs(manifest, "other")).toEqual({ fdr: 0.01, fold: 1.5 });
  expect(storedCutoffs(manifest, "missing")).toBeNull();
});
