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

type ZoomWindow = { start: number; end: number };

/** Each zoom's window, in percent of its axis; empty for a chart without zoom. */
function zoomWindows(instance: EChartsType): ZoomWindow[] {
  const option = instance.getOption() as { dataZoom?: Partial<ZoomWindow>[] } | undefined;
  return (option?.dataZoom ?? []).map(({ start = 0, end = 100 }) => ({ start, end }));
}

/** Writes the zoom onto the chart's element as data-zoom, such as "0-100;0-100" (one window per
 *  axis), so it can be read without looking at the canvas. */
function showZoom(element: HTMLElement, instance: EChartsType) {
  const windows = zoomWindows(instance);
  if (windows.length === 0) element.removeAttribute("data-zoom");
  else
    element.setAttribute(
      "data-zoom",
      windows.map(({ start, end }) => `${Math.round(start)}-${Math.round(end)}`).join(";"),
    );
}

type Props = {
  option: EChartsCoreOption;
  /** Pixels, or a CSS length such as "100%". */
  height: number | string;
  /** What the chart shows, for screen readers. */
  label: string;
  /** Called when a data item (a dot, bar or cell) is clicked. */
  onItemClick?: (item: ItemClick) => void;
  /** While this stays the same, a new option keeps the reader's zoom; a new key starts
   *  unzoomed. Without it, every new option starts unzoomed. */
  zoomKey?: string;
} & Omit<HTMLAttributes<HTMLDivElement>, "role" | "style">;

/** An Apache ECharts chart that resizes with its container. */
export function EChart({ option, height, label, onItemClick, zoomKey, ...rest }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType | null>(null);
  const click = useRef(onItemClick);
  const drawnFor = useRef<string | undefined>(undefined);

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
    instance.on("datazoom", () => showZoom(element, instance));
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
    const element = container.current;
    if (!instance || !element) return;
    const draw = (keepZoom: boolean) => {
      const windows = keepZoom ? zoomWindows(instance) : [];
      instance.setOption(option, true);
      if (windows.length > 0)
        instance.dispatchAction({
          type: "dataZoom",
          batch: windows.map((zoom, dataZoomIndex) => ({ dataZoomIndex, ...zoom })),
        });
      showZoom(element, instance);
    };
    draw(zoomKey !== undefined && zoomKey === drawnFor.current);
    drawnFor.current = zoomKey;
    // A canvas keeps whatever font it drew with. If the app's fonts are still on their way,
    // draw once more when they arrive, keeping any zoom made meanwhile.
    if (document.fonts.status === "loaded") return;
    let active = true;
    void document.fonts.ready.then(() => {
      if (active && chart.current === instance) draw(true);
    });
    return () => {
      active = false;
    };
  }, [option, zoomKey]);

  return <div ref={container} role="img" aria-label={label} style={{ height }} {...rest} />;
}
