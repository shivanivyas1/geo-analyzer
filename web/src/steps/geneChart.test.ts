import { expect, test } from "vitest";
import type { GeneResult } from "../data/types";
import { geneOption } from "./geneChart";

const RESULT: GeneResult = {
  gene_id: "6696",
  paired: false,
  groups: [
    {
      name: "normal",
      sample_id: ["n1", "n2", "n3"],
      values: [7, 7.5, null],
      min: 7,
      q1: 7.125,
      median: 7.25,
      q3: 7.375,
      max: 7.5,
    },
    {
      name: "tumor",
      sample_id: ["t1", "t2", "t3", "t4"],
      values: [11, 11.5, 12, 12.5],
      min: 11,
      q1: 11.375,
      median: 11.75,
      q3: 12.125,
      max: 12.5,
    },
  ],
};

type Chart = {
  xAxis: { type: string; data?: string[]; min?: number; max?: number }[];
  series: { type: string; xAxisIndex?: number; data: (number | string)[][] }[];
};

test("geneOption draws a box per group from Python's quartiles", () => {
  const option = geneOption(RESULT, ["normal (n = 2)", "tumor (n = 4)"]) as unknown as Chart;
  expect(option.xAxis[0].data).toEqual(["normal (n = 2)", "tumor (n = 4)"]);
  const boxes = option.series.find((series) => series.type === "boxplot");
  expect(boxes?.data).toEqual([
    [7, 7.125, 7.25, 7.375, 7.5],
    [11, 11.375, 11.75, 12.125, 12.5],
  ]);
});

test("geneOption draws one dot per value present, near its group", () => {
  const option = geneOption(RESULT, ["normal", "tumor"]) as unknown as Chart;
  const dots = option.series.find((series) => series.type === "scatter");
  expect(dots?.data).toHaveLength(6);
  for (const [x, y] of dots?.data ?? []) {
    const group = Number(y) < 10 ? 0 : 1;
    expect(Math.abs(Number(x) - group)).toBeLessThanOrEqual(0.25);
  }
});

test("the dots sit on an axis lined up with the groups that keeps their spread", () => {
  // A category axis rounds x to the nearest group, which would stack every dot in a column.
  const option = geneOption(RESULT, ["normal", "tumor"]) as unknown as Chart;
  const dots = option.series.find((series) => series.type === "scatter");
  expect(option.xAxis[dots?.xAxisIndex ?? 0]).toMatchObject({ type: "value", min: -0.5, max: 1.5 });
});

type Line = [{ coord: [number, number] }, { coord: [number, number] }];
const pairLines = (result: GeneResult): Line[] => {
  const option = geneOption(result, ["normal", "tumor"]) as unknown as {
    series: { type: string; markLine?: { data: Line[] } }[];
  };
  return option.series.find((series) => series.type === "scatter")?.markLine?.data ?? [];
};

test("geneOption joins each patient's two values when the comparison is paired", () => {
  const [normal, tumor] = RESULT.groups;
  const paired: GeneResult = {
    gene_id: "6696",
    paired: true,
    groups: [normal, { ...tumor, sample_id: ["t1", "t2", "t3"], values: [11, 11.5, 12] }],
  };
  // The third patient has no normal value, so only two lines.
  expect(pairLines(paired).map(([from, to]) => [from.coord[1], to.coord[1]])).toEqual([
    [7, 11],
    [7.5, 11.5],
  ]);
  expect(pairLines(RESULT)).toEqual([]);
});
