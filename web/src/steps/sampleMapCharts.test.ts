import { describe, expect, test } from "vitest";
import { traitScale } from "../colors";
import type { PcaResult, Samples } from "../data/types";
import { associationRows, pcaScatterOption, varianceOption } from "./sampleMapCharts";

const kruskal = Array(5).fill("kruskal");
const spearman = Array(5).fill("spearman");
const pca: PcaResult = {
  sample_id: ["s1", "s2", "s3", "s4"],
  scores: [
    [1, 2, 3, 4],
    [5, 6, 7, 8],
    [9, 10, 11, 12],
  ],
  variance_explained: [0.2729, 0.102, 0.05],
  associations: {
    trait: [...Array(5).fill("tissue"), ...Array(5).fill("age")],
    pc: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    test: [...kruskal, ...spearman],
    statistic: Array(10).fill(1),
    p: Array(10).fill(0.5),
    fdr: [0.001, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
  },
};
const samples = {
  sample_id: ["s1", "s2", "s3", "s4"],
  tissue: ["tumor", "normal", "tumor", "normal"],
  age: [50, 60, null, 70],
} as Samples;

type Scatter = {
  series: { name: string; data: number[][] }[];
  xAxis: { name: string };
  visualMap?: { min: number; max: number };
};

describe("pcaScatterOption", () => {
  test("a trait with levels draws one series per level at the samples' scores", () => {
    const option = pcaScatterOption(
      pca,
      samples,
      1,
      2,
      "tissue",
      traitScale("tissue", samples.tissue),
    ) as unknown as Scatter;
    expect(option.series.map((series) => series.name)).toEqual(["normal", "tumor"]);
    expect(option.series[0].data.map(([x, y]) => [x, y])).toEqual([
      [2, 6],
      [4, 8],
    ]);
    expect(option.series[1].data.map(([x, y]) => [x, y])).toEqual([
      [1, 5],
      [3, 7],
    ]);
    expect(option.xAxis.name).toBe("PC1 (27.3% of variance)");
  });
  test("a numeric trait colors by a range", () => {
    const option = pcaScatterOption(
      pca,
      samples,
      2,
      3,
      "age",
      traitScale("age", samples.age),
    ) as unknown as Scatter;
    expect(option.visualMap).toMatchObject({ min: 50, max: 70 });
    expect(option.xAxis.name).toBe("PC2 (10.2% of variance)");
  });
});

test("associationRows gives each trait's FDR for PCs 1 to 5", () => {
  expect(associationRows(pca, ["tissue", "age"])).toEqual([
    { trait: "tissue", test: "kruskal", fdr: [0.001, 0.2, 0.3, 0.4, 0.5] },
    { trait: "age", test: "spearman", fdr: [0.6, 0.7, 0.8, 0.9, 1] },
  ]);
});

test("varianceOption labels every component, even on a narrow chart", () => {
  const option = varianceOption(pca, 1, 2) as unknown as {
    xAxis: { data: string[]; axisLabel: { interval?: number } };
  };
  expect(option.xAxis.data).toEqual(["PC1", "PC2", "PC3"]);
  expect(option.xAxis.axisLabel.interval).toBe(0);
});
