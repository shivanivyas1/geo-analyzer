import { format } from "echarts/core";
import { GRID, INK, INK_2, INK_3, LINE_STRONG } from "../colors";

/** What every chart shares, so they read as one figure style: the app's sans-serif in ink,
 *  quiet axes, and a white tooltip with a thin border. */

export const FONT_FAMILY = '"Source Sans 3", system-ui, -apple-system, "Segoe UI", sans-serif';

export const BASE_OPTION = {
  animation: false,
  textStyle: { fontFamily: FONT_FAMILY, color: INK_2, fontSize: 12 },
};

export const AXIS_LABEL = { color: INK_2, fontFamily: FONT_FAMILY, fontSize: 12 };
export const AXIS_NAME = { color: INK_2, fontFamily: FONT_FAMILY, fontSize: 12.5 };
export const AXIS_LINE = { lineStyle: { color: INK_3 } };
export const SPLIT_LINE = { lineStyle: { color: GRID } };

/** A numeric axis along the plot's edge (never through zero), named along its middle. */
export const valueAxis = (name: string, nameGap: number) => ({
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

export const TOOLTIP = {
  backgroundColor: "#FFFFFF",
  borderColor: LINE_STRONG,
  borderWidth: 1,
  padding: [8, 10],
  textStyle: { color: INK, fontFamily: FONT_FAMILY, fontSize: 12.5 },
  extraCssText:
    "border-radius: 4px; box-shadow: 0 6px 18px rgba(26, 29, 33, 0.12); font-variant-numeric: tabular-nums;",
};

/** A tooltip's HTML: a title, then label and value rows, then an optional note. Every piece of
 *  text is escaped here, because ECharts shows tooltips as HTML. */
export function tooltipHtml({
  title,
  italic = false,
  rows,
  note,
}: {
  title: string;
  italic?: boolean;
  rows: [string, string][];
  note?: string;
}): string {
  const encode = format.encodeHTML;
  const head = `<div style="font-weight:650;${italic ? "font-style:italic;" : ""}margin-bottom:2px">${encode(title)}</div>`;
  const body = rows
    .map(
      ([label, value]) =>
        `<div style="display:flex;justify-content:space-between;gap:18px"><span style="color:${INK_2}">${encode(label)}</span><span>${encode(value)}</span></div>`,
    )
    .join("");
  const tail = note ? `<div style="margin-top:2px;color:${INK_2}">${encode(note)}</div>` : "";
  return head + body + tail;
}
