import { describe, expect, test } from "vitest";
import { INK, SEQUENTIAL_RAMP } from "../colors";
import type { QcResult, Samples } from "../data/types";
import { boxplotOption, correlationOption, orderByTrait, sampleTooltip } from "./qualityCharts";

const qc: QcResult = {
  sample_id: ["s1", "s2", "s3"],
  min: [1, 1.5, 1],
  q1: [2, 2.5, 2],
  median: [3, 3.5, 3],
  q3: [4, 4.5, 4],
  max: [5, 5.5, 5],
  median_correlation: [0.95, 0.8, 0.94],
  outlier: [false, true, false],
  outlier_cutoff: 0.9,
  correlation: [
    [1, 0.8, 0.95],
    [0.8, 1, 0.78],
    [0.95, 0.78, 1],
  ],
};

type BoxSeries = {
  data: {
    value: number[];
    itemStyle: { color: string; borderColor: string; borderWidth: number; borderType?: string };
  }[];
};
type HeatOption = {
  series: { data: unknown[] }[];
  visualMap: { min: number; max: number; inRange: { color: string[] } };
};

describe("boxplotOption", () => {
  test("one box per sample, the flagged one outlined in ink", () => {
    const [series] = (boxplotOption(qc) as { series: BoxSeries[] }).series;
    expect(series.data).toHaveLength(3);
    expect(series.data[1].value).toEqual([1.5, 2.5, 3.5, 4.5, 5.5]);
    expect(series.data[1].itemStyle).toMatchObject({ borderColor: INK, borderWidth: 1.5 });
    expect(series.data[0].itemStyle.borderColor).not.toBe(INK);
  });
  test("left-out samples are drawn hollow with a dashed outline", () => {
    const [series] = (boxplotOption(qc, new Set(["s2"])) as { series: BoxSeries[] }).series;
    expect(series.data[1].itemStyle).toMatchObject({
      color: "#FFFFFF",
      borderType: "dashed",
      borderColor: INK,
    });
    expect(series.data[0].itemStyle).not.toHaveProperty("borderType");
  });
});

test("the sample tooltip says when a sample is left out", () => {
  expect(sampleTooltip(qc, 1, true)).toContain("Flagged as a possible outlier; left out");
  expect(sampleTooltip(qc, 0, true)).toContain("Left out of the later steps");
  expect(sampleTooltip(qc, 0)).not.toContain("eft out");
});

describe("correlationOption", () => {
  test("every pair is a cell, colored from the smallest correlation to 1", () => {
    const option = correlationOption(qc, [0, 1, 2]) as unknown as HeatOption;
    expect(option.series[0].data).toHaveLength(9);
    expect(option.visualMap).toMatchObject({ min: 0.78, max: 1 });
    expect(option.visualMap.inRange.color).toEqual(SEQUENTIAL_RAMP);
  });
});

test("orderByTrait groups samples by level, each group in dataset order", () => {
  const samples = {
    sample_id: ["s1", "s2", "s3", "s4"],
    tissue: ["tumor", "normal", "tumor", "normal"],
  } as Samples;
  expect(orderByTrait(["s1", "s2", "s3", "s4"], samples, "tissue")).toEqual([1, 3, 0, 2]);
});

test("the sample tooltip escapes the sample name", () => {
  const html = sampleTooltip({ ...qc, sample_id: ["<b>x</b>", "s2", "s3"] }, 0);
  expect(html).toContain("&lt;b&gt;");
  expect(html).not.toContain("<b>x</b>");
});
