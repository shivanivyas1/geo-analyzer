import type { Cell } from "./table";

// The colors the charts draw with. The interface colors are the same values as the CSS tokens
// in index.css (colors.test.ts checks this). Every data palette below was checked with the
// dataviz palette validator on white; none of them reuses UP or DOWN.

export const INK = "#1A1D21";
export const INK_2 = "#59616B";
export const INK_3 = "#8B939D";
export const LINE = "#E3E6EA";
export const LINE_STRONG = "#C8CDD4";
export const SIDE = "#F6F7F9";
export const GRID = "#EEF0F3";
export const OK = "#2F855A";
/** Higher in group B. Nothing else uses it. */
export const UP = "#C42B3C";
/** Higher in group A. Nothing else uses it. */
export const DOWN = "#1F5BB5";
/** A gene that didn't pass the cutoffs. */
export const SAME = "#CDD2D8";

/** The first three levels of a trait, in this order. */
export const TRAIT_COLORS: readonly string[] = ["#B85C00", "#008A7A", "#8F3FBF"];
/** A fourth or later level, or a missing value. */
export const OTHER_COLOR = "#8B939D";
/** Tumor stage, IA to IV. */
export const ORDINAL_RAMP: readonly string[] = [
  "#4DC8BA",
  "#3DB0A4",
  "#2D998E",
  "#1B8278",
  "#056D64",
  "#005750",
  "#00433D",
];
/** Age, youngest to oldest. */
export const AGE_RAMP: readonly string[] = ["#4DC8BA", "#1B8278", "#00433D"];
/** The correlation heatmap, low to high. */
export const SEQUENTIAL_RAMP: readonly string[] = [
  "#E5F8F5",
  "#96DAD0",
  "#3FACA0",
  "#087970",
  "#004942",
];
/** The z-score heatmap, low to high, with a gray middle. */
export const DIVERGING_RAMP: readonly string[] = [
  "#764AA2",
  "#A583CC",
  "#D3C1EB",
  "#F0F0F0",
  "#EAC1A6",
  "#C98250",
  "#925019",
];

/** The usual order of each known trait's levels; the colors follow it. */
export const LEVEL_ORDER: Record<string, string[]> = {
  tissue: ["normal", "tumor"],
  smoking: ["never", "former", "current"],
  sex: ["female", "male"],
  stage: ["IA", "IB", "IIA", "IIB", "IIIA", "IIIB", "IV"],
};

/** Traits whose levels have an order, colored light to dark. */
export const ORDINAL_TRAITS: ReadonlySet<string> = new Set(["stage"]);

export type TraitScale =
  | { kind: "levels"; levels: { value: string; color: string }[] }
  | { kind: "range"; min: number; max: number; colors: readonly string[] };

const levelCollator = new Intl.Collator("en", { numeric: true });

/** How to color samples by a trait. Numbers get a light-to-dark range. Levels keep the same
 *  color whichever of them are present: known levels in their usual order, then others,
 *  sorted. The fourth level on, and missing values ("unknown"), are gray. */
export function traitScale(trait: string, values: readonly Cell[]): TraitScale {
  const present = values.filter((value) => value !== null);
  if (present.length > 0 && present.every((value) => typeof value === "number")) {
    const numbers = present as number[];
    return {
      kind: "range",
      min: Math.min(...numbers),
      max: Math.max(...numbers),
      colors: AGE_RAMP,
    };
  }
  const found = new Set(present.map(String));
  const known = LEVEL_ORDER[trait] ?? [];
  const all = [
    ...known,
    ...[...found].filter((value) => !known.includes(value)).sort(levelCollator.compare),
  ];
  const colorOf = (index: number): string => {
    if (!ORDINAL_TRAITS.has(trait)) return TRAIT_COLORS[index] ?? OTHER_COLOR;
    const step = (ORDINAL_RAMP.length - 1) / Math.max(all.length - 1, 1);
    return ORDINAL_RAMP[Math.round(index * step)];
  };
  const levels = all
    .map((value, index) => ({ value, color: colorOf(index) }))
    .filter(({ value }) => found.has(value));
  if (present.length < values.length) levels.push({ value: "unknown", color: OTHER_COLOR });
  return { kind: "levels", levels };
}
