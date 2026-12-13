import { BarChart, BoxplotChart, HeatmapChart, ScatterChart } from "echarts/charts";
import { GridComponent, TooltipComponent, VisualMapContinuousComponent } from "echarts/components";
import { type EChartsCoreOption, type EChartsType, init, use } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { type HTMLAttributes, useEffect, useRef } from "react";

// Only what the charts use, so the download stays small.
use([
  BarChart,
  BoxplotChart,
  HeatmapChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
  CanvasRenderer,
]);

type Props = {
  option: EChartsCoreOption;
  /** Pixels, or a CSS length such as "100%". */
  height: number | string;
  /** What the chart shows, for screen readers. */
  label: string;
} & Omit<HTMLAttributes<HTMLDivElement>, "role" | "style">;

/** An Apache ECharts chart that resizes with its container. */
export function EChart({ option, height, label, ...rest }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType | null>(null);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const instance = init(element);
    chart.current = instance;
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(element);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = chart.current;
    if (!instance) return;
    instance.setOption(option, true);
    // A canvas keeps whatever font it drew with. If the app's fonts are still on their way,
    // draw once more when they arrive.
    if (document.fonts.status === "loaded") return;
    let active = true;
    void document.fonts.ready.then(() => {
      if (active && chart.current === instance) instance.setOption(option, true);
    });
    return () => {
      active = false;
    };
  }, [option]);

  return <div ref={container} role="img" aria-label={label} style={{ height }} {...rest} />;
}
