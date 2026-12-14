import { LEVEL_ORDER } from "../colors";
import type { Groups } from "../settings";
import type { Manifest } from "./bundle";
import type { Samples } from "./types";

/** Counting samples for the comparison menus. These are counts of rows, not statistics. */

const NATURAL = new Intl.Collator("en", { numeric: true });

/** The trait's values, each once: in the trait's usual order when it has one (the sample map's
 *  order), then the rest in natural order ("IA", "IB", "IIA"). */
export function traitLevels(samples: Samples, trait: string): string[] {
  const levels = new Set<string>();
  for (const value of samples[trait] ?? []) if (typeof value === "string") levels.add(value);
  const usual = LEVEL_ORDER[trait] ?? [];
  const rank = (level: string) => (usual.includes(level) ? usual.indexOf(level) : usual.length);
  return [...levels].sort((a, b) => rank(a) - rank(b) || NATURAL.compare(a, b));
}

/** The traits a comparison can use: those whose values are groups (text), with at least two. */
export function groupTraits(manifest: Manifest, samples: Samples): string[] {
  return manifest.traits.filter(
    (trait) =>
      !samples[trait]?.some((value) => typeof value === "number") &&
      traitLevels(samples, trait).length >= 2,
  );
}

/** Whether a row's sample counts: not left out, and in the subset when there is one. */
export function keptRows(
  samples: Samples,
  out: readonly string[],
  subset: Groups["subset"],
): (row: number) => boolean {
  const left = new Set(out);
  const column = subset ? samples[subset.trait] : undefined;
  return (row) =>
    !left.has(samples.sample_id[row]) && (subset === null || column?.[row] === subset.value);
}

/** How many kept samples have each value of the trait. */
export function levelCounts(
  samples: Samples,
  trait: string,
  kept: (row: number) => boolean,
): Map<string, number> {
  const counts = new Map<string, number>();
  (samples[trait] ?? []).forEach((value, row) => {
    if (typeof value === "string" && kept(row)) counts.set(value, (counts.get(value) ?? 0) + 1);
  });
  return counts;
}

/** The groups after the reader picks `value` for one side. Picking the other side's group
 *  swaps the two. Pairing stays on only while at least 3 patients have a sample in both
 *  groups, so the menus never ask for pairs that don't exist. */
export function pickGroup(
  samples: Samples,
  groups: Groups,
  side: "groupA" | "groupB",
  value: string,
): Groups {
  const other = side === "groupA" ? "groupB" : "groupA";
  const next =
    value === groups[other]
      ? { ...groups, [side]: value, [other]: groups[side] }
      : { ...groups, [side]: value };
  const pairs = sharedPatients(samples, next.trait, next.groupA, next.groupB, () => true);
  return next.paired && pairs < 3 ? { ...next, paired: false } : next;
}

/** How many patients have a kept sample in each of the two groups. Pairing needs 3. */
export function sharedPatients(
  samples: Samples,
  trait: string,
  groupA: string,
  groupB: string,
  kept: (row: number) => boolean,
): number {
  const patients = samples.patient_id ?? [];
  const inA = new Set<unknown>();
  const inB = new Set<unknown>();
  (samples[trait] ?? []).forEach((value, row) => {
    if (!kept(row) || patients[row] === null || patients[row] === undefined) return;
    if (value === groupA) inA.add(patients[row]);
    if (value === groupB) inB.add(patients[row]);
  });
  return [...inA].filter((patient) => inB.has(patient)).length;
}
