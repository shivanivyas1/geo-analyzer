import { DOWN, SAME, UP } from "../colors";

/** The colors of a comparison's genes: higher in group B, higher in group A, not changed. */
export const CHANGE_COLORS = { up: UP, down: DOWN, same: SAME };

export function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: color }}
    />
  );
}

export function ChangeLegend({ groupA, groupB }: { groupA: string; groupB: string }) {
  const items = [
    { color: CHANGE_COLORS.up, label: `higher in ${groupB}` },
    { color: CHANGE_COLORS.down, label: `higher in ${groupA}` },
    { color: CHANGE_COLORS.same, label: "not changed" },
  ];
  return (
    <ul aria-label="Colors" className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink">
      {items.map(({ color, label }) => (
        <li key={label} className="inline-flex items-center gap-1.5">
          <Dot color={color} />
          {label}
        </li>
      ))}
    </ul>
  );
}
