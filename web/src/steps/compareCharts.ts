import type { EChartsCoreOption } from "echarts/core";
import { DIVERGING_RAMP, DOWN, INK, INK_2, INK_3, SAME, UP } from "../colors";
import type { CompareResult, Genes, Num } from "../data/types";
import { formatCount, formatP, formatSigned } from "../format";
import {
  AXIS_LABEL,
  BASE_OPTION,
  FONT_FAMILY,
  TOOLTIP,
  tooltipHtml,
  valueAxis,
} from "./chartStyle";
import { describeResults, labelGenes, pCutoff } from "./compare";

/** One comparison at the chosen cutoffs: what the Compare charts draw. */
export interface CompareView {
  result: CompareResult;
  genes: Genes;
  classes: Int8Array;
  fdr: number;
  log2fc: number;
  fold: number;
  groupA: string;
  groupB: string;
}

export type SeriesId = "same" | "down" | "up";

/** The genes each scatter series draws, in drawing order, so changed genes sit on top of
 *  unchanged ones. Untested genes have no p-value and are left out. */
export function seriesMembers(
  result: CompareResult,
  classes: Int8Array,
): Record<SeriesId, number[]> {
  const members: Record<SeriesId, number[]> = { same: [], down: [], up: [] };
  classes.forEach((value, gene) => {
    if (result.p[gene] === null) return;
    members[value === 1 ? "up" : value === -1 ? "down" : "same"].push(gene);
  });
  return members;
}

const SERIES: { id: SeriesId; color: string; size: number }[] = [
  { id: "same", color: SAME, size: 3.4 },
  { id: "down", color: DOWN, size: 5.2 },
  { id: "up", color: UP, size: 5.2 },
];

const CUTOFF_LINES = {
  silent: true,
  symbol: "none",
  animation: false,
  lineStyle: { type: [6, 4], width: 1.5, color: INK_2 },
  label: { color: INK_2, fontFamily: FONT_FAMILY, fontSize: 11.5 },
};
const HALO = { textBorderColor: "#FFFFFF", textBorderWidth: 3 };

type Mark = { xAxis?: number; yAxis?: number; label: Record<string, unknown> };

/** Genes as three scatter series (not changed, higher in A, higher in B), with dashed cutoff
 *  lines, names on the labeled genes, and a tooltip per gene. */
function geneScatter(
  view: CompareView,
  x: (gene: number) => Num,
  y: (gene: number) => Num,
  marks: Mark[],
  labeled: number[],
): { series: object[]; tooltip: object } {
  const { result, genes } = view;
  const members = seriesMembers(result, view.classes);
  const describe = describeResults(result, view.classes, view.groupA, view.groupB);
  const named = new Set(labeled);
  const series = SERIES.map(({ id, color, size }) => ({
    id,
    type: "scatter",
    symbolSize: size,
    itemStyle:
      id === "same" ? { color } : { color, borderColor: "#FFFFFF", borderWidth: 1, opacity: 1 },
    // Thousands of gray dots draw as one shape; changed genes stay separate so they can be named.
    ...(id === "same" ? { large: true, largeThreshold: 2000, progressive: 0 } : {}),
    ...(id === "same" ? { markLine: { ...CUTOFF_LINES, data: marks } } : {}),
    labelLayout: { hideOverlap: true },
    data: members[id].map((gene) => {
      const value = [x(gene) ?? "-", y(gene) ?? "-"];
      if (!named.has(gene)) return value;
      const symbol = genes.gene_symbol[gene];
      return {
        value,
        label: {
          show: true,
          // A function, because ECharts reads a string as a template ("{a}" is the series).
          formatter: () => symbol,
          // Outward, away from the crowded middle and the dashed lines.
          position: id === "up" ? "right" : "left",
          distance: 4,
          color: INK,
          fontFamily: FONT_FAMILY,
          fontSize: 12,
          fontStyle: "italic",
          ...HALO,
        },
      };
    }),
  }));
  const tooltip = {
    ...TOOLTIP,
    trigger: "item",
    formatter: ({ seriesId, dataIndex }: { seriesId?: string; dataIndex: number }) => {
      const gene = members[seriesId as SeriesId]?.[dataIndex];
      if (gene === undefined) return "";
      return tooltipHtml({
        title: genes.gene_symbol[gene],
        italic: true,
        rows: [
          ["log2 FC", formatSigned(result.log2fc[gene])],
          ["p", formatP(result.p[gene])],
          ["FDR", formatP(result.fdr[gene])],
        ],
        note: describe(gene),
      });
    },
  };
  return { series, tooltip };
}

const foldName = (view: CompareView) => `log2 fold change, ${view.groupB} vs ${view.groupA}`;

/** The volcano: each tested gene at its log2 fold change and −log10 p. Dashed lines mark the
 *  fold cutoffs and the p-value below which genes pass the FDR cutoff. */
export function volcanoOption(view: CompareView): EChartsCoreOption {
  const { result } = view;
  // A p-value of 0 has no −log10; it is drawn at the top of the others.
  let top = 0;
  for (const p of result.p) if (p !== null && p > 0) top = Math.max(top, -Math.log10(p));
  const height = (p: number) => (p === 0 ? top : -Math.log10(p));
  // The x axis is symmetric, covers every drawn gene, and ends on a tick.
  let reach = view.log2fc;
  result.log2fc.forEach((value, gene) => {
    if (value !== null && result.p[gene] !== null) reach = Math.max(reach, Math.abs(value));
  });
  const step = reach <= 1.5 ? 0.5 : reach <= 3 ? 1 : reach <= 8 ? 2 : 5;
  const extent = step * Math.ceil(reach / step);

  const fold = { formatter: `${view.fold}-fold`, position: "end" };
  const marks: Mark[] = [
    { xAxis: -view.log2fc, label: fold },
    { xAxis: view.log2fc, label: fold },
  ];
  const cut = pCutoff(result, view.fdr);
  if (cut !== null) {
    marks.push({
      yAxis: height(cut),
      label: { formatter: `FDR ${view.fdr}`, position: "insideEndTop", ...HALO },
    });
  }
  const { series, tooltip } = geneScatter(
    view,
    (gene) => result.log2fc[gene],
    (gene) => {
      const p = result.p[gene];
      return p === null ? null : height(p);
    },
    marks,
    labelGenes(result, view.classes),
  );
  const zoom = {
    type: "inside",
    filterMode: "none",
    // A trackpad pinch arrives as ctrl + wheel. Nothing pans on a drag, and a drag is left to
    // the page, so a finger on a phone still scrolls past the plot.
    zoomOnMouseWheel: "ctrl",
    moveOnMouseWheel: false,
    moveOnMouseMove: false,
    preventDefaultMouseMove: false,
  };
  return {
    ...BASE_OPTION,
    grid: { left: 52, right: 24, top: 30, bottom: 48 },
    xAxis: {
      ...valueAxis(foldName(view), 30),
      scale: false,
      min: -extent,
      max: extent,
      interval: step,
    },
    yAxis: { ...valueAxis("−log10 p-value", 34), scale: false, min: 0 },
    dataZoom: [
      { ...zoom, xAxisIndex: 0 },
      { ...zoom, yAxisIndex: 0 },
    ],
    tooltip,
    series,
  };
}

/** The MA plot: each tested gene's log2 fold change against its mean expression across the
 *  compared samples, with dashed lines at the fold cutoffs. */
export function maOption(view: CompareView): EChartsCoreOption {
  const { result } = view;
  const marks: Mark[] = [-1, 1].map((sign) => ({
    yAxis: sign * view.log2fc,
    label: {
      formatter: `${view.fold}-fold`,
      position: sign > 0 ? "insideEndTop" : "insideEndBottom",
      ...HALO,
    },
  }));
  const { series, tooltip } = geneScatter(
    view,
    (gene) => result.mean_all[gene],
    (gene) => result.log2fc[gene],
    marks,
    [],
  );
  return {
    ...BASE_OPTION,
    grid: { left: 52, right: 16, top: 12, bottom: 48 },
    xAxis: valueAxis("Mean expression (log2)", 30),
    yAxis: valueAxis(foldName(view), 34),
    tooltip,
    series,
  };
}

/** The group names centered over their blocks of columns, and a tick where B starts. */
function groupAxis(samples: string[], sizeA: number, groupA: string, groupB: string) {
  const middles = new Map([
    [Math.floor((sizeA - 1) / 2), groupA],
    [sizeA + Math.floor((samples.length - sizeA - 1) / 2), groupB],
  ]);
  return {
    type: "category",
    data: samples,
    position: "top",
    axisLine: { show: false },
    axisTick: {
      show: true,
      interval: (index: number) => index === sizeA,
      length: 8,
      lineStyle: { color: INK_2 },
    },
    axisLabel: {
      ...AXIS_LABEL,
      color: INK,
      interval: (index: number) => middles.has(index),
      formatter: (_: string, index: number) => middles.get(index) ?? "",
    },
  };
}

/** The top genes by p-value, one row each, across the compared samples (group A, then B).
 *  Each row is the gene's z-score; colors stop at ±3 but the tooltip shows the value. */
export function heatmapOption(
  result: CompareResult,
  genes: Genes,
  groupA: string,
  groupB: string,
): EChartsCoreOption {
  const rows = result.top_genes.gene_index;
  const samples = [...result.samples_a, ...result.samples_b];
  const sizeA = result.samples_a.length;
  const data: (number | "-")[][] = [];
  result.top_genes.z.forEach((values, row) => {
    values.forEach((z, column) => {
      data.push(
        z === null ? [column, row, "-", "-"] : [column, row, Math.max(-3, Math.min(3, z)), z],
      );
    });
  });
  return {
    ...BASE_OPTION,
    grid: { left: 76, right: 64, top: 26, bottom: 4 },
    xAxis: groupAxis(samples, sizeA, groupA, groupB),
    yAxis: {
      type: "category",
      data: rows.map((gene) => genes.gene_symbol[gene]),
      inverse: true,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { ...AXIS_LABEL, color: INK, fontStyle: "italic", fontSize: 11, interval: 0 },
    },
    visualMap: {
      type: "continuous",
      dimension: 2,
      min: -3,
      max: 3,
      calculable: false,
      orient: "vertical",
      right: 0,
      top: "middle",
      itemWidth: 12,
      itemHeight: 140,
      text: ["+3", "−3"],
      textGap: 6,
      textStyle: { color: INK_2, fontFamily: FONT_FAMILY, fontSize: 11.5 },
      inRange: { color: [...DIVERGING_RAMP] },
    },
    tooltip: {
      ...TOOLTIP,
      trigger: "item",
      formatter: ({ value }: { value: (number | "-")[] }) => {
        const [column, row, , z] = value as [number, number, number | "-", number | "-"];
        return tooltipHtml({
          title: genes.gene_symbol[rows[row]],
          italic: true,
          rows: [
            ["Sample", samples[column]],
            ["Group", column < sizeA ? groupA : groupB],
            ["z-score", z === "-" ? "—" : formatSigned(z)],
          ],
        });
      },
    },
    series: [{ type: "heatmap", data, progressive: 0, emphasis: { disabled: true } }],
  };
}

/** How many tested genes fall in each p-value bin, as Python counted them. */
export function pHistogramOption(result: CompareResult): EChartsCoreOption {
  const { edges, counts } = result.p_histogram;
  const bin = (i: number) => `${edges[i].toFixed(2)}–${edges[i + 1].toFixed(2)}`;
  return {
    ...BASE_OPTION,
    grid: { left: 56, right: 12, top: 12, bottom: 48 },
    xAxis: {
      ...valueAxis("p-value", 30),
      scale: false,
      min: 0,
      max: 1,
      interval: 0.2,
      splitLine: { show: false },
    },
    yAxis: {
      ...valueAxis("Genes", 42),
      scale: false,
      min: 0,
      axisLabel: { ...AXIS_LABEL, formatter: (value: number) => formatCount(value) },
    },
    tooltip: {
      ...TOOLTIP,
      trigger: "item",
      formatter: ({ dataIndex }: { dataIndex: number }) =>
        tooltipHtml({
          title: `p ${bin(dataIndex)}`,
          rows: [["Genes", formatCount(counts[dataIndex])]],
        }),
    },
    series: [
      {
        type: "bar",
        barWidth: "88%",
        itemStyle: { color: INK_3, borderRadius: [2, 2, 0, 0] },
        data: counts.map((count, i) => [(edges[i] + edges[i + 1]) / 2, count]),
      },
    ],
  };
}
