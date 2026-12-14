import { describe, expect, test } from "vitest";
import { DIVERGING_RAMP } from "../colors";
import { classify } from "./compare";
import { GENES, RESULT } from "./compare.fixture";
import {
  type CompareView,
  heatmapOption,
  maOption,
  pHistogramOption,
  volcanoOption,
} from "./compareCharts";

const view = (overrides: Partial<CompareView> = {}): CompareView => ({
  result: RESULT,
  genes: GENES,
  classes: classify(RESULT, 0.05, 1),
  fdr: 0.05,
  log2fc: 1,
  fold: 2,
  groupA: "normal",
  groupB: "tumor",
  ...overrides,
});

type Point = (number | string)[] | { value: (number | string)[]; label?: { formatter: unknown } };
type Mark = { xAxis?: number; yAxis?: number; label?: { formatter?: string } };
type Chart = {
  series: { id?: string; data: Point[]; markLine?: { data: Mark[] } }[];
  tooltip: { formatter: (params: { seriesId?: string; dataIndex: number }) => string };
  visualMap?: { min: number; max: number; inRange: { color: string[] } };
  yAxis: { data?: string[] };
};

const chart = (option: unknown) => option as Chart;
const xy = (point: Point) => (Array.isArray(point) ? point : point.value).slice(0, 2);
const marks = (option: Chart) => option.series.flatMap((series) => series.markLine?.data ?? []);

describe("volcanoOption", () => {
  test("draws unchanged, lower and higher genes as three series and leaves untested ones out", () => {
    const option = chart(volcanoOption(view()));
    expect(option.series.map((series) => series.id)).toEqual(["same", "down", "up"]);
    expect(option.series.map((series) => series.data.length)).toEqual([2, 1, 1]);
    const [x, y] = xy(option.series[2].data[0]);
    expect(x).toBe(1);
    expect(y).toBeCloseTo(3);
  });

  test("puts dashed lines at the fold cutoffs and at the p-value the FDR cutoff falls on", () => {
    const lines = marks(chart(volcanoOption(view())));
    expect(lines.filter((line) => line.xAxis !== undefined).map((line) => line.xAxis)).toEqual([
      -1, 1,
    ]);
    expect(lines.find((line) => line.yAxis !== undefined)?.yAxis).toBeCloseTo(-Math.log10(0.002));
    expect(lines.map((line) => line.label?.formatter)).toEqual(["2-fold", "2-fold", "FDR 0.05"]);
    const strict = view({ fdr: 0.001, classes: classify(RESULT, 0.001, 1) });
    expect(marks(chart(volcanoOption(strict))).some((line) => line.yAxis !== undefined)).toBe(
      false,
    );
  });

  test("centers zero on an x axis that ends on a tick and spans the tested genes", () => {
    // Gene 5's log2 FC of 5 is left out: it wasn't tested, so it isn't drawn.
    const option = volcanoOption(view()) as unknown as { xAxis: object };
    expect(option.xAxis).toMatchObject({ min: -3, max: 3, interval: 1 });
  });

  test("draws a p-value of 0 at the highest finite height", () => {
    const result = { ...RESULT, p: [0, 0.02, 0.002, 0.1, null] };
    const option = chart(volcanoOption(view({ result })));
    expect(xy(option.series[2].data[0])[1]).toBeCloseTo(-Math.log10(0.002));
  });

  test("zooms only with ctrl or a pinch, and leaves dragging and scrolling to the page", () => {
    const option = volcanoOption(view()) as unknown as { dataZoom: object[] };
    expect(option.dataZoom).toHaveLength(2);
    for (const zoom of option.dataZoom) {
      expect(zoom).toMatchObject({
        type: "inside",
        zoomOnMouseWheel: "ctrl",
        moveOnMouseMove: false,
        moveOnMouseWheel: false,
        preventDefaultMouseMove: false,
      });
    }
  });

  test("gene labels on the volcano are plain text, not templates", () => {
    // ECharts reads "{a}" in a label string as the series name.
    const genes = { ...GENES, gene_symbol: GENES.gene_symbol.map(() => "{a}") };
    const option = chart(volcanoOption(view({ genes })));
    const labels = option.series
      .flatMap((series) => series.data)
      .flatMap((point) => (Array.isArray(point) || !point.label ? [] : [point.label]));
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      expect(typeof label.formatter).toBe("function");
      expect((label.formatter as () => string)()).toBe("{a}");
    }
  });

  test("escapes the gene symbol in the tooltip", () => {
    const genes = { ...GENES, gene_symbol: ["<i>", ...GENES.gene_symbol.slice(1)] };
    const html = chart(volcanoOption(view({ genes }))).tooltip.formatter({
      seriesId: "up",
      dataIndex: 0,
    });
    expect(html).toContain("&lt;i&gt;");
    expect(html).not.toContain("<i>");
    expect(html).toContain("+1.00");
    expect(html).toContain("higher in tumor");
  });
});

test("maOption puts mean expression across and the log2 fold change up", () => {
  const option = chart(maOption(view()));
  expect(option.series.map((series) => series.data.length)).toEqual([2, 1, 1]);
  expect(xy(option.series[2].data[0])).toEqual([5.5, 1]);
  expect(marks(option).map((line) => line.yAxis)).toEqual([-1, 1]);
});

test("heatmapOption has a cell per top gene and sample, colored from −3 to 3", () => {
  const option = chart(heatmapOption(RESULT, GENES, "normal", "tumor"));
  expect(option.series[0].data).toHaveLength(12);
  expect(option.yAxis.data).toEqual(["A1BG", "SPP1"]);
  expect(option.visualMap).toMatchObject({ min: -3, max: 3, inRange: { color: DIVERGING_RAMP } });
});

test("pHistogramOption draws the 20 stored counts", () => {
  const option = chart(pHistogramOption(RESULT));
  expect(option.series[0].data.map((point) => xy(point)[1])).toEqual(RESULT.p_histogram.counts);
});
