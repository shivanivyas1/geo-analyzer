import { BarChart, BoxplotChart, HeatmapChart, ScatterChart } from "echarts/charts";
import {
  DataZoomInsideComponent,
  GridComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
} from "echarts/components";
import { type EChartsCoreOption, type EChartsType, init, use } from "echarts/core";
import { LabelLayout } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";
import { type HTMLAttributes, useEffect, useRef } from "react";

// Only what the charts use, so the download stays small.
use([
  BarChart,
  BoxplotChart,
  HeatmapChart,
  ScatterChart,
  DataZoomInsideComponent,
  GridComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapContinuousComponent,
  LabelLayout,
  CanvasRenderer,
]);

/** Which data item was clicked: its series' id, its place in that series' data, and its value. */
export type ItemClick = { seriesId?: string; dataIndex: number; value?: unknown };

type Props = {
  option: EChartsCoreOption;
  /** Pixels, or a CSS length such as "100%". */
  height: number | string;
  /** What the chart shows, for screen readers. */
  label: string;
  /** Called when a data item (a dot, bar or cell) is clicked. */
  onItemClick?: (item: ItemClick) => void;
} & Omit<HTMLAttributes<HTMLDivElement>, "role" | "style">;

/** An Apache ECharts chart that resizes with its container. */
export function EChart({ option, height, label, onItemClick, ...rest }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType | null>(null);
  const click = useRef(onItemClick);

  useEffect(() => {
    click.current = onItemClick;
  }, [onItemClick]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const instance = init(element);
    chart.current = instance;
    instance.on("click", (params) => {
      if (params.componentType !== "series" || typeof params.dataIndex !== "number") return;
      click.current?.({
        seriesId: params.seriesId,
        dataIndex: params.dataIndex,
        value: params.value,
      });
    });
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(element);
    // ECharts' zoom takes every wheel event over the plot, even when it only zooms with ctrl
    // held. A plain wheel goes to the page instead; ctrl + wheel (a trackpad pinch) still zooms.
    const passWheel = (event: Event) => {
      if (!(event as WheelEvent).ctrlKey) event.stopPropagation();
    };
    for (const name of ["wheel", "mousewheel"]) element.addEventListener(name, passWheel, true);
    return () => {
      for (const name of ["wheel", "mousewheel"]) {
        element.removeEventListener(name, passWheel, true);
      }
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
