import { expect, test } from "vitest";
import type { Genes } from "../data/types";
import { searchGenes } from "./searchGenes";

const GENES: Genes = {
  gene_id: ["7158", "6694", "7157", "6696"],
  gene_symbol: ["TP53BP1", "SPP2", "TP53", "SPP1"],
  gene_title: [
    "tumor protein p53 binding protein 1",
    "secreted phosphoprotein 2",
    "tumor protein p53",
    "secreted phosphoprotein 1",
  ],
  probe_id: ["p1", "p2", "p3", "p4"],
};
const symbols = (indices: number[]) => indices.map((i) => GENES.gene_symbol[i]);

test("an exact symbol comes first, whatever its case", () => {
  expect(symbols(searchGenes(GENES, "spp1"))[0]).toBe("SPP1");
});

test("symbols that start with the text follow, shortest first, then alphabetical", () => {
  expect(symbols(searchGenes(GENES, "SPP"))).toEqual(["SPP1", "SPP2"]);
  expect(symbols(searchGenes(GENES, "tp53"))).toEqual(["TP53", "TP53BP1"]);
});

test("an Entrez ID finds its gene", () => {
  expect(symbols(searchGenes(GENES, "7157"))).toEqual(["TP53"]);
});

test("from three letters, a word in the title finds the gene", () => {
  expect(symbols(searchGenes(GENES, "phosphoprotein"))).toContain("SPP1");
  expect(symbols(searchGenes(GENES, "tumor protein"))).toEqual(["TP53", "TP53BP1"]);
  expect(searchGenes(GENES, "ph")).toEqual([]);
});

test("nothing typed finds nothing, and the limit holds with no gene twice", () => {
  expect(searchGenes(GENES, "  ")).toEqual([]);
  expect(searchGenes(GENES, "tp", 1)).toHaveLength(1);
  // "TP53" matches as a symbol and through its title; it is listed once.
  const found = searchGenes(GENES, "p53");
  expect(new Set(found).size).toBe(found.length);
});
