import type { EChartsCoreOption } from "echarts/core";
import { INK, OTHER_COLOR, SAME, type TraitScale } from "../colors";
import { traitValues } from "../data/samples";
import type { PcaResult, Samples } from "../data/types";
import { formatFixed, formatPercent } from "../format";
import {
  AXIS_LABEL,
  AXIS_LINE,
  AXIS_NAME,
  BASE_OPTION,
  FONT_FAMILY,
  SPLIT_LINE,
  TOOLTIP,
  tooltipHtml,
} from "./chartStyle";

/** How many components the association table shows, as Python tests them. */
export const ASSOCIATION_PCS = 5;

const axisName = (pca: PcaResult, pc: number) =>
  `PC${pc} (${formatPercent(pca.variance_explained[pc - 1] ?? null)} of variance)`;

const valueAxis = (name: string, nameGap: number) => ({
  type: "value",
  name,
  nameLocation: "middle",
  nameGap,
  nameTextStyle: AXIS_NAME,
  scale: true,
  axisLabel: AXIS_LABEL,
  axisLine: { show: true, onZero: false, ...AXIS_LINE },
  axisTick: { show: false },
  splitLine: SPLIT_LINE,
});

/** The sample map: one dot per sample at its scores on two components, colored by a trait.
 *  Levels draw one series each, named by the level; numbers draw one series colored along a
 *  range. Missing values are gray ("unknown"). The tooltip lists the sample's traits. */
export function pcaScatterOption(
  pca: PcaResult,
  samples: Samples,
  pcX: number,
  pcY: number,
  trait: string,
  scale: TraitScale,
  tooltipTraits: string[] = [trait],
): EChartsCoreOption {
  const xs = pca.scores[pcX - 1] ?? [];
  const ys = pca.scores[pcY - 1] ?? [];
  const values = traitValues(pca.sample_id, samples, trait);
  const indices = pca.sample_id.map((_, i) => i);
  const point = (i: number) => [xs[i] ?? Number.NaN, ys[i] ?? Number.NaN, i];
  const dots = (color?: string) => ({
    type: "scatter",
    symbolSize: 9,
    itemStyle: {
      ...(color ? { color } : {}),
      borderColor: "#FFFFFF",
      borderWidth: 1,
      opacity: 0.95,
    },
    emphasis: { scale: 1.35, itemStyle: { borderColor: INK, borderWidth: 1.5 } },
  });
  const missing = indices.filter((i) => values[i] === null);

  let series: object[];
  let visualMap: object | undefined;
  if (scale.kind === "levels") {
    const levelOf = (i: number) => (values[i] === null ? "unknown" : String(values[i]));
    series = scale.levels.map(({ value, color }) => ({
      ...dots(color),
      name: value,
      data: indices.filter((i) => levelOf(i) === value).map(point),
    }));
  } else {
    const known = indices.filter((i) => typeof values[i] === "number");
    series = [
      { ...dots(), name: trait, data: known.map((i) => [...point(i), values[i] as number]) },
      ...(missing.length > 0
        ? [{ ...dots(OTHER_COLOR), name: "unknown", data: missing.map(point) }]
        : []),
    ];
    visualMap = {
      type: "continuous",
      show: false,
      seriesIndex: 0,
      dimension: 3,
      min: scale.min,
      max: scale.max,
      inRange: { color: [...scale.colors] },
    };
  }

  const tooltipRows = (i: number): [string, string][] => [
    ...tooltipTraits.map((name): [string, string] => {
      const value = traitValues([pca.sample_id[i]], samples, name)[0];
      return [name.charAt(0).toUpperCase() + name.slice(1), value === null ? "—" : String(value)];
    }),
    [`PC${pcX}`, formatFixed(xs[i] ?? null, 1)],
    [`PC${pcY}`, formatFixed(ys[i] ?? null, 1)],
  ];

  return {
    ...BASE_OPTION,
    grid: { left: 56, right: 12, top: 12, bottom: 48 },
    xAxis: valueAxis(axisName(pca, pcX), 30),
    yAxis: valueAxis(axisName(pca, pcY), 40),
    ...(visualMap ? { visualMap } : {}),
    tooltip: {
      ...TOOLTIP,
      trigger: "item",
      formatter: ({ value }: { value: number[] }) =>
        tooltipHtml({ title: pca.sample_id[value[2]], rows: tooltipRows(value[2]) }),
    },
    series,
  };
}

/** The share of variance each of the first ten components explains. The two plotted
 *  components are in ink and labeled; the rest are gray. */
export function varianceOption(pca: PcaResult, pcX: number, pcY: number): EChartsCoreOption {
  const shares = pca.variance_explained.slice(0, 10);
  const chosen = (pc: number) => pc === pcX || pc === pcY;
  return {
    ...BASE_OPTION,
    grid: { left: 44, right: 8, top: 22, bottom: 24 },
    xAxis: {
      type: "category",
      data: shares.map((_, i) => `PC${i + 1}`),
      axisTick: { show: false },
      axisLine: AXIS_LINE,
      axisLabel: { ...AXIS_LABEL, interval: 0 },
    },
    yAxis: {
      type: "value",
      axisLabel: { ...AXIS_LABEL, formatter: "{value}%" },
      splitLine: SPLIT_LINE,
    },
    tooltip: {
      ...TOOLTIP,
      trigger: "item",
      formatter: ({ dataIndex }: { dataIndex: number }) =>
        tooltipHtml({
          title: `PC${dataIndex + 1}`,
          rows: [["Variance explained", formatPercent(shares[dataIndex] ?? null)]],
        }),
    },
    series: [
      {
        type: "bar",
        barMaxWidth: 28,
        data: shares.map((share, i) => ({
          value: share === null ? null : share * 100,
          itemStyle: { color: chosen(i + 1) ? INK : SAME, borderRadius: [3, 3, 0, 0] },
          label: {
            show: chosen(i + 1),
            position: "top",
            formatter: formatPercent(share),
            color: INK,
            fontFamily: FONT_FAMILY,
            fontSize: 12,
          },
        })),
      },
    ],
  };
}

/** One row per trait, in the given order, with its test and its FDR on each of PCs 1–5. */
export function associationRows(
  pca: PcaResult,
  traits: string[],
): { trait: string; test: string; fdr: (number | null)[] }[] {
  const table = pca.associations;
  return traits.flatMap((trait) => {
    const rows = table.trait.flatMap((name, i) => (name === trait ? [i] : []));
    if (rows.length === 0) return [];
    const fdr: (number | null)[] = Array(ASSOCIATION_PCS).fill(null);
    for (const i of rows) {
      if (table.pc[i] >= 1 && table.pc[i] <= ASSOCIATION_PCS) fdr[table.pc[i] - 1] = table.fdr[i];
    }
    return [{ trait, test: table.test[rows[0]], fdr }];
  });
}
