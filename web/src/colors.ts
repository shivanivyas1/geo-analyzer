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
