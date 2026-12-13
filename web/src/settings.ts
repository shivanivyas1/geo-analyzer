/** The choices a person makes across the steps. They live in the link after "?", so a shared
 *  link opens with the same comparison, cutoffs, map axes, coloring and gene. */

export type Direction = "up" | "down" | "all";

export interface Settings {
  /** A stored comparison's id; null means the dataset's default. */
  comparison: string | null;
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

/** Reads the part of the link after "?". A value that isn't allowed gets its default. */
export function parseSettings(query: string): Settings {
  const params = new URLSearchParams(query);
  let pcX = pc(params.get("x"), DEFAULT_SETTINGS.pcX);
  let pcY = pc(params.get("y"), DEFAULT_SETTINGS.pcY);
  if (pcX === null || pcY === null || pcX === pcY) {
    pcX = DEFAULT_SETTINGS.pcX;
    pcY = DEFAULT_SETTINGS.pcY;
  }
  const direction = params.get("dir");
  return {
    comparison: matching(params.get("c"), /^[a-z0-9-]+$/),
    fdr: choice(params.get("fdr"), FDR_CHOICES) ?? DEFAULT_SETTINGS.fdr,
    fold:
      choice(
        params.get("fc"),
        FOLD_CHOICES.map((option) => option.fold),
      ) ?? DEFAULT_SETTINGS.fold,
    pcX,
    pcY,
    color: matching(params.get("color"), /^[a-z_]+$/),
    direction: DIRECTIONS.find((allowed) => allowed === direction) ?? DEFAULT_SETTINGS.direction,
    gene: matching(params.get("gene"), /^\d+$/),
  };
}

/** Writes the settings that differ from the defaults, in a fixed order; "" when none do. */
export function formatSettings(settings: Settings): string {
  const entries: [string, string | number | null][] = [
    ["c", settings.comparison],
    ["fdr", settings.fdr === DEFAULT_SETTINGS.fdr ? null : settings.fdr],
    ["fc", settings.fold === DEFAULT_SETTINGS.fold ? null : settings.fold],
    ["x", settings.pcX === DEFAULT_SETTINGS.pcX ? null : settings.pcX],
    ["y", settings.pcY === DEFAULT_SETTINGS.pcY ? null : settings.pcY],
    ["color", settings.color],
    ["dir", settings.direction === DEFAULT_SETTINGS.direction ? null : settings.direction],
    ["gene", settings.gene],
  ];
  const params = new URLSearchParams();
  for (const [key, value] of entries) if (value !== null) params.set(key, String(value));
  return params.toString();
}
