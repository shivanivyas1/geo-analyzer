import { expect, test } from "vitest";
import type { SampleQuartiles } from "../python/useSampleQuartiles";
import { boxplotOption, sampleTooltip } from "./qualityChart";

const result: SampleQuartiles = {
  sample_id: ["GSM0000001", "<b>GSM2</b>"],
  min: [5, null],
  q1: [6, null],
  median: [7, null],
  q3: [8.5, null],
  max: [10, null],
};

test("the tooltip gives a sample's numbers to 2 decimals", () => {
  expect(sampleTooltip(result, 0)).toBe(
    "GSM0000001 · median 7.00 · middle half 6.00–8.50 · range 5.00–10.00",
  );
});

test("the tooltip shows sample names as text, never as HTML", () => {
  expect(sampleTooltip(result, 1)).toBe("&lt;b&gt;GSM2&lt;/b&gt; · no values");
});

test("a sample without values keeps its slot, with nothing drawn in it", () => {
  const option = boxplotOption(result) as {
    xAxis: { data: string[] };
    series: { data: number[][] }[];
  };
  expect(option.xAxis.data).toEqual(result.sample_id);
  expect(option.series[0].data[0]).toEqual([5, 6, 7, 8.5, 10]);
  expect(option.series[0].data[1].every(Number.isNaN)).toBe(true);
});
