/** The choices a person makes across the steps. They live in the link after "?", so a shared
 *  link opens with the same comparison, cutoffs, map axes, coloring and gene. */

export type Direction = "up" | "down" | "all";

/** How each gene is tested: Welch's t-test (or the paired t-test), or limma's moderated
 *  t-test, which Python always recalculates. */
export type Method = "welch" | "moderated";

/** A comparison of one's own: two groups of one trait. */
export interface Groups {
  trait: string;
  /** The reference group: log2 fold changes are B minus A. */
  groupA: string;
  groupB: string;
  /** Only the samples with this value of another trait; null means all samples. */
  subset: { trait: string; value: string } | null;
  paired: boolean;
}

export interface Settings {
  /** A stored comparison's id; null means the dataset's default. */
  comparison: string | null;
  /** A comparison of one's own; when set, it wins over `comparison`. */
  groups: Groups | null;
  /** The test, for whichever comparison is shown. */
  method: Method;
  /** The samples left out of the analysis: sorted, without repeats. */
  out: string[];
  fdr: number;
  fold: number;
  pcX: number;
  pcY: number;
  /** The trait the sample map colors by; null means the dataset's first trait. */
  color: string | null;
  direction: Direction;
  /** An Entrez Gene ID whose panel is open. */
  gene: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
  comparison: null,
  groups: null,
  method: "welch",
  out: [],
  fdr: 0.05,
  fold: 2,
  pcX: 1,
  pcY: 2,
  color: null,
  direction: "all",
  gene: null,
};

export const FDR_CHOICES = [0.001, 0.01, 0.05, 0.1] as const;

/** Each fold cutoff with its log2, written out so Python gets exactly the values it computes
 *  itself (math.log2), whatever the browser's Math.log2 rounds to. */
export const FOLD_CHOICES = [
  { fold: 1.5, log2: 0.5849625007211562 },
  { fold: 2, log2: 1 },
  { fold: 3, log2: 1.584962500721156 },
  { fold: 4, log2: 2 },
] as const;

const DIRECTIONS: readonly Direction[] = ["up", "down", "all"];
const MAX_PC = 10;
/** A sample field: the demo's traits, or any field a GEO series lists ("Smoking Status"). */
const TRAIT = /^.{1,100}$/;
const GROUP = /^.{1,100}$/;
const SAMPLE = /^[A-Za-z0-9_.-]{1,40}$/;

export function log2Cutoff(fold: number): number {
  return FOLD_CHOICES.find((choice) => choice.fold === fold)?.log2 ?? Math.log2(fold);
}

function matching(value: string | null, pattern: RegExp): string | null {
  return value !== null && pattern.test(value) ? value : null;
}

function choice<T extends number>(value: string | null, choices: readonly T[]): T | null {
  if (value === null || value === "") return null;
  const number = Number(value);
  return choices.find((allowed) => allowed === number) ?? null;
}

function pc(value: string | null, fallback: number): number | null {
  if (value === null) return fallback;
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_PC
    ? Number(value)
    : null;
}

/** `trait=…&b=…&a=…`, with `within=trait:value` and `paired=1` when they apply; null unless
 *  the trait and both groups can be read. */
function groupsOf(params: URLSearchParams): Groups | null {
  const trait = matching(params.get("trait"), TRAIT);
  const groupA = matching(params.get("a"), GROUP);
  const groupB = matching(params.get("b"), GROUP);
  if (trait === null || groupA === null || groupB === null) return null;
  const within = params.get("within") ?? "";
  const colon = within.indexOf(":");
  const subsetTrait = within.slice(0, colon);
  const subsetValue = within.slice(colon + 1);
  const subset =
    colon > 0 && TRAIT.test(subsetTrait) && GROUP.test(subsetValue)
      ? { trait: subsetTrait, value: subsetValue }
      : null;
  return { trait, groupA, groupB, subset, paired: params.get("paired") === "1" };
}

/** The left-out samples with `id` added: sorted, without repeats. */
export function addOut(out: readonly string[], id: string): string[] {
  return [...new Set([...out, id])].sort();
}

export function removeOut(out: readonly string[], id: string): string[] {
  return out.filter((sample) => sample !== id);
}

/** Reads the part of the link after "?". A value that isn't allowed gets its default. */
export function parseSettings(query: string): Settings {
  const params = new URLSearchParams(query);
  const groups = groupsOf(params);
  let pcX = pc(params.get("x"), DEFAULT_SETTINGS.pcX);
  let pcY = pc(params.get("y"), DEFAULT_SETTINGS.pcY);
  if (pcX === null || pcY === null || pcX === pcY) {
    pcX = DEFAULT_SETTINGS.pcX;
    pcY = DEFAULT_SETTINGS.pcY;
  }
  const direction = params.get("dir");
  return {
    comparison: groups ? null : matching(params.get("c"), /^[a-z0-9-]+$/),
    groups,
    method: params.get("method") === "moderated" ? "moderated" : "welch",
    out: [...new Set(params.getAll("out").filter((id) => SAMPLE.test(id)))].sort(),
    fdr: choice(params.get("fdr"), FDR_CHOICES) ?? DEFAULT_SETTINGS.fdr,
    fold:
      choice(
        params.get("fc"),
        FOLD_CHOICES.map((option) => option.fold),
      ) ?? DEFAULT_SETTINGS.fold,
    pcX,
    pcY,
    color: matching(params.get("color"), TRAIT),
    direction: DIRECTIONS.find((allowed) => allowed === direction) ?? DEFAULT_SETTINGS.direction,
    gene: matching(params.get("gene"), /^\d+$/),
  };
}

/** Writes the settings that differ from the defaults, in a fixed order; "" when none do. */
export function formatSettings(settings: Settings): string {
  const { groups } = settings;
  const entries: [string, string | number | null][] = [
    ["c", settings.comparison],
    ["trait", groups?.trait ?? null],
    ["b", groups?.groupB ?? null],
    ["a", groups?.groupA ?? null],
    ["within", groups?.subset ? `${groups.subset.trait}:${groups.subset.value}` : null],
    ["paired", groups?.paired ? 1 : null],
    ["method", settings.method === "moderated" ? "moderated" : null],
    ...settings.out.map((id): [string, string] => ["out", id]),
    ["fdr", settings.fdr === DEFAULT_SETTINGS.fdr ? null : settings.fdr],
    ["fc", settings.fold === DEFAULT_SETTINGS.fold ? null : settings.fold],
    ["x", settings.pcX === DEFAULT_SETTINGS.pcX ? null : settings.pcX],
    ["y", settings.pcY === DEFAULT_SETTINGS.pcY ? null : settings.pcY],
    ["color", settings.color],
    ["dir", settings.direction === DEFAULT_SETTINGS.direction ? null : settings.direction],
    ["gene", settings.gene],
  ];
  const params = new URLSearchParams();
  for (const [key, value] of entries) if (value !== null) params.append(key, String(value));
  return params.toString();
}
