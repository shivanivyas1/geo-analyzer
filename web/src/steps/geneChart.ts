import type { EChartsCoreOption } from "echarts/core";
import { INK, INK_2, INK_3, SIDE } from "../colors";
import type { GeneResult } from "../data/types";
import { formatFixed } from "../format";
import { AXIS_LABEL, AXIS_LINE, BASE_OPTION, TOOLTIP, tooltipHtml, valueAxis } from "./chartStyle";

/** How far across from its group's middle a sample's dot sits: spread evenly by the golden
 *  ratio, within a quarter of the group's width, and the same every time it's drawn. */
const jitter = (i: number) => (((i * 0.618034) % 1) - 0.5) * 0.5;

type Dot = [x: number, value: number, sampleId: string];
type Line = [{ coord: [number, number] }, { coord: [number, number] }];

/** One gene in the two groups of a comparison: a box per group from Python's quartiles, the
 *  whiskers reaching the lowest and highest values, with each sample's value as a dot. In a
 *  paired comparison the i-th samples of the groups come from one patient, and a line joins
 *  them. JavaScript only places the dots; every number comes from Python. */
export function geneOption(result: GeneResult, groupLabels: [string, string]): EChartsCoreOption {
  const boxes = result.groups.map((group) =>
    [group.min, group.q1, group.median, group.q3, group.max].map((value) => value ?? Number.NaN),
  );
  const dots: Dot[] = [];
  result.groups.forEach((group, k) => {
    group.values.forEach((value, i) => {
      if (value !== null) dots.push([k + jitter(i), value, group.sample_id[i]]);
    });
  });
  const lines: Line[] = [];
  if (result.paired) {
    const [a, b] = result.groups;
    a.values.forEach((value, i) => {
      const other = b.values[i];
      if (value === null || other === null || other === undefined) return;
      lines.push([{ coord: [jitter(i), value] }, { coord: [1 + jitter(i), other] }]);
    });
  }

  const boxTooltip = (k: number) => {
    const group = result.groups[k];
    return tooltipHtml({
      title: groupLabels[k],
      rows: [
        ["Highest", formatFixed(group.max)],
        ["Upper quartile", formatFixed(group.q3)],
        ["Median", formatFixed(group.median)],
        ["Lower quartile", formatFixed(group.q1)],
        ["Lowest", formatFixed(group.min)],
      ],
    });
  };
  const dotTooltip = ([x, value, sampleId]: Dot) =>
    tooltipHtml({
      title: sampleId,
      rows: [[result.groups[Math.round(x)].name, formatFixed(value)]],
    });

  return {
    ...BASE_OPTION,
    grid: { left: 52, right: 16, top: 12, bottom: 30 },
    xAxis: [
      {
        type: "category",
        data: groupLabels,
        axisLabel: { ...AXIS_LABEL, color: INK, fontSize: 13 },
        axisTick: { show: false },
        axisLine: AXIS_LINE,
      },
      // The dots and lines go on a hidden value axis whose −0.5 to 1.5 matches the two groups'
      // bands; a category axis would round each dot's x to its group's middle.
      { type: "value", min: -0.5, max: 1.5, show: false },
    ],
    yAxis: valueAxis("log2 expression", 36),
    tooltip: {
      ...TOOLTIP,
      trigger: "item",
      formatter: (params: { seriesId?: string; dataIndex: number; data: unknown }) =>
        params.seriesId === "boxes" ? boxTooltip(params.dataIndex) : dotTooltip(params.data as Dot),
    },
    series: [
      {
        id: "boxes",
        type: "boxplot",
        data: boxes,
        boxWidth: ["56%", "56%"],
        // Drawn bottom to top: the boxes, the lines joining patients, then the dots.
        z: 1,
        itemStyle: { color: SIDE, borderColor: INK_3, borderWidth: 1.25 },
        emphasis: { itemStyle: { borderColor: INK, borderWidth: 1.5 } },
      },
      {
        id: "values",
        type: "scatter",
        xAxisIndex: 1,
        z: 3,
        data: dots,
        symbolSize: 7,
        itemStyle: { color: INK_2, opacity: 0.85, borderColor: "#FFFFFF", borderWidth: 1 },
        emphasis: { itemStyle: { color: INK, opacity: 1 } },
        ...(lines.length > 0 && {
          markLine: {
            silent: true,
            z: 2,
            symbol: "none",
            label: { show: false },
            lineStyle: { color: INK_3, width: 0.75, type: "solid", opacity: 0.55 },
            emphasis: { disabled: true },
            data: lines,
          },
        }),
      },
    ],
  };
}
