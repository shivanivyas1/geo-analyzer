import { type EChartsCoreOption, format } from "echarts/core";
import type { SampleQuartiles } from "../python/useSampleQuartiles";

const QUARTILE_KEYS = ["min", "q1", "median", "q3", "max"] as const;

/** One box per sample, in bundle order: q1 to q3, a line at the median, whiskers to the min
 *  and max. A sample without values keeps its slot (ECharts draws nothing for NaN). */
export function boxplotOption(result: SampleQuartiles): EChartsCoreOption {
  const boxes = result.sample_id.map((_, i) =>
    QUARTILE_KEYS.map((key) => result[key][i] ?? Number.NaN),
  );
  return {
    animation: false,
    grid: { left: 64, right: 16, top: 16, bottom: 16 },
    xAxis: {
      type: "category",
      data: result.sample_id,
      axisLabel: { show: false },
      axisTick: { show: false },
      axisLine: { lineStyle: { color: "#cbd5e1" } },
    },
    yAxis: {
      type: "value",
      name: "log2 expression",
      nameLocation: "middle",
      nameGap: 44,
      nameTextStyle: { color: "#475569" },
      scale: true,
      axisLabel: { color: "#475569" },
      splitLine: { lineStyle: { color: "#e2e8f0" } },
    },
    tooltip: {
      trigger: "item",
      formatter: ({ dataIndex }: { dataIndex: number }) => sampleTooltip(result, dataIndex),
    },
    series: [
      {
        type: "boxplot",
        data: boxes,
        boxWidth: [2, 14],
        itemStyle: { color: "#dbeafe", borderColor: "#2563eb", borderWidth: 1 },
        emphasis: { itemStyle: { color: "#bfdbfe", borderColor: "#1d4ed8" } },
      },
    ],
  };
}

/** The tooltip for sample i. ECharts shows it as HTML, so the sample name is escaped.
 *  JavaScript only formats these numbers; Python calculated them. */
export function sampleTooltip(result: SampleQuartiles, i: number): string {
  const name = format.encodeHTML(result.sample_id[i]);
  const [min, q1, median, q3, max] = QUARTILE_KEYS.map((key) => result[key][i]);
  if (min === null || q1 === null || median === null || q3 === null || max === null) {
    return `${name} · no values`;
  }
  const fixed = (value: number) => value.toFixed(2);
  return `${name} · median ${fixed(median)} · middle half ${fixed(q1)}–${fixed(q3)} · range ${fixed(min)}–${fixed(max)}`;
}
