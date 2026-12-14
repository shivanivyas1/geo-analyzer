import type { EChartsCoreOption } from "echarts/core";
import { INK, INK_2, INK_3, SEQUENTIAL_RAMP, SIDE } from "../colors";
import { traitValues } from "../data/samples";
import type { QcResult, Samples } from "../data/types";
import { formatFixed } from "../format";
import { type Cell, sortRows } from "../table";
import {
  AXIS_LABEL,
  AXIS_LINE,
  AXIS_NAME,
  BASE_OPTION,
  SPLIT_LINE,
  TOOLTIP,
  tooltipHtml,
} from "./chartStyle";

const QUARTILES = ["min", "q1", "median", "q3", "max"] as const;

/** One box per sample, in dataset order: q1 to q3, a line at the median, whiskers to the min
 *  and max. Flagged samples get an ink outline. Every number comes from qc.json. */
export function boxplotOption(
  qc: QcResult,
  leftOut: ReadonlySet<string> = new Set(),
): EChartsCoreOption {
  const data = qc.sample_id.map((id, i) => {
    const outline = qc.outlier[i]
      ? { borderColor: INK, borderWidth: 1.5 }
      : { borderColor: INK_3, borderWidth: 1 };
    // A left-out sample is drawn hollow, with a dashed outline.
    const fill = leftOut.has(id) ? { color: "#FFFFFF", borderType: "dashed" } : { color: SIDE };
    return {
      value: QUARTILES.map((key) => qc[key][i] ?? Number.NaN),
      itemStyle: { ...fill, ...outline },
    };
  });
  return {
    ...BASE_OPTION,
    grid: { left: 52, right: 8, top: 12, bottom: 12 },
    xAxis: {
      type: "category",
      data: qc.sample_id,
      axisLabel: { show: false },
      axisTick: { show: false },
      axisLine: AXIS_LINE,
    },
    yAxis: {
      type: "value",
      name: "log2 expression",
      nameLocation: "middle",
      nameGap: 36,
      nameTextStyle: AXIS_NAME,
      scale: true,
      axisLabel: AXIS_LABEL,
      splitLine: SPLIT_LINE,
    },
    tooltip: {
      ...TOOLTIP,
      trigger: "item",
      formatter: ({ dataIndex }: { dataIndex: number }) =>
        sampleTooltip(qc, dataIndex, leftOut.has(qc.sample_id[dataIndex])),
    },
    series: [
      {
        type: "boxplot",
        data,
        boxWidth: [2, 12],
        emphasis: { itemStyle: { borderColor: INK, borderWidth: 1.5 } },
      },
    ],
  };
}

/** Sample positions grouped by the trait's levels in sorted order, each group in dataset
 *  order; samples without a value come last. */
export function orderByTrait(sampleIds: string[], samples: Samples, trait: string): number[] {
  const values = traitValues(sampleIds, samples, trait);
  return sortRows(
    sampleIds.map((_, index) => index),
    (index) => values[index],
    "ascending",
  );
}

/** The correlation of every pair of samples, in the given order, colored from the smallest
 *  correlation to 1. With groups (each sample's trait value, in dataset order) the axes name
 *  each group and mark where it starts. */
export function correlationOption(
  qc: QcResult,
  order: number[],
  groups?: Cell[],
): EChartsCoreOption {
  const ids = order.map((i) => qc.sample_id[i]);
  const data: [number, number, number | "-"][] = [];
  let min = 1;
  order.forEach((i, x) => {
    order.forEach((j, y) => {
      const r = qc.correlation[i][j];
      if (r !== null && r < min) min = r;
      data.push([x, y, r ?? "-"]);
    });
  });

  const label = (i: number) => (groups ? String(groups[order[i]] ?? "no value") : "");
  const middles = new Map<number, string>();
  const starts = new Set<number>();
  if (groups) {
    let start = 0;
    for (let i = 1; i <= order.length; i++) {
      if (i === order.length || label(i) !== label(start)) {
        middles.set(Math.floor((start + i - 1) / 2), label(start));
        if (i < order.length) starts.add(i);
        start = i;
      }
    }
  }
  const axis = {
    type: "category",
    data: ids,
    axisLine: { show: false },
    axisTick: {
      show: groups !== undefined,
      interval: (index: number) => starts.has(index),
      length: 8,
      lineStyle: { color: INK_2 },
    },
    axisLabel: {
      ...AXIS_LABEL,
      show: groups !== undefined,
      interval: (index: number) => middles.has(index),
      formatter: (_: string, index: number) => middles.get(index) ?? "",
    },
  };

  return {
    ...BASE_OPTION,
    grid: { left: 56, right: 64, top: 4, bottom: 28 },
    xAxis: axis,
    yAxis: { ...axis, inverse: true, axisLabel: { ...axis.axisLabel, rotate: 90 } },
    visualMap: {
      type: "continuous",
      min,
      max: 1,
      calculable: false,
      orient: "vertical",
      right: 0,
      top: "middle",
      itemWidth: 12,
      itemHeight: 160,
      text: ["1.00", formatFixed(min, 2)],
      textGap: 6,
      textStyle: AXIS_LABEL,
      inRange: { color: [...SEQUENTIAL_RAMP] },
    },
    tooltip: {
      ...TOOLTIP,
      trigger: "item",
      formatter: ({ value }: { value: [number, number, number | "-"] }) => {
        const [x, y, r] = value;
        const groupsText = groups ? `${label(x)} and ${label(y)}` : undefined;
        return tooltipHtml({
          title: `${ids[x]} and ${ids[y]}`,
          rows: [["Correlation", r === "-" ? "—" : formatFixed(r, 3)]],
          note: groupsText,
        });
      },
    },
    series: [{ type: "heatmap", data, progressive: 0, emphasis: { disabled: true } }],
  };
}

/** The box plot's tooltip for sample i. */
export function sampleTooltip(qc: QcResult, i: number, leftOut = false): string {
  const flagged = qc.outlier[i] ? "Flagged as a possible outlier" : null;
  const note = leftOut
    ? flagged
      ? `${flagged}; left out of the later steps`
      : "Left out of the later steps"
    : (flagged ?? undefined);
  return tooltipHtml({
    title: qc.sample_id[i],
    rows: [
      ["Median", formatFixed(qc.median[i])],
      ["Middle half", `${formatFixed(qc.q1[i])} to ${formatFixed(qc.q3[i])}`],
      ["Range", `${formatFixed(qc.min[i])} to ${formatFixed(qc.max[i])}`],
      ["Median correlation", formatFixed(qc.median_correlation[i], 3)],
    ],
    note,
  });
}
