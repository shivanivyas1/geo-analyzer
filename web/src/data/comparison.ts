import { listText } from "../format";
import { FILE_DATASET } from "../python/protocol";
import type { Groups, Settings } from "../settings";
import type { CompareKwargs, Manifest } from "./bundle";
import { groupTraits, sharedPatients, traitLevels } from "./groups";
import { type Comparison, comparisons, pickComparison } from "./results";
import type { Samples } from "./types";

/** What the link asks to compare, worked out once for every step. */
export interface ResolvedComparison {
  /** The arguments for Python's compare. */
  kwargs: CompareKwargs;
  /** The stored comparison with exactly these arguments, if there is one. */
  stored: Comparison | null;
  /** A name for files: the stored comparison's id, or one made from the groups. */
  slug: string;
  /** Why the link's comparison was set aside, if it was. */
  note: string | null;
}

/** The comparison the settings ask for. Stored when one matches exactly, so it shows at once;
 *  otherwise Python recalculates it. Null while a link that names groups or left-out samples
 *  waits for the samples. */
export function resolveComparison(
  manifest: Manifest,
  settings: Settings,
  samples: Samples | undefined,
): ResolvedComparison | null {
  const { groups, out, method } = settings;
  // Only Welch's results are stored; the moderated t-test's files say which test made them.
  const moderated = method === "moderated" ? { method } : {};
  const suffix = method === "moderated" ? "-moderated" : "";
  if (groups === null && out.length === 0) {
    const stored = pickComparison(manifest, settings.comparison);
    return {
      kwargs: { ...stored.kwargs, ...moderated },
      stored: method === "moderated" ? null : stored,
      slug: stored.id + suffix,
      note: null,
    };
  }
  if (samples === undefined) return null;
  const problem = groups && groupsProblem(manifest, samples, groups);
  const chosen =
    groups && !problem
      ? kwargsOf(groups)
      : pickComparison(manifest, groups ? null : settings.comparison).kwargs;
  const kwargs = { ...chosen, excluded: knownOut(out, samples), ...moderated };
  const same = storedMatch(manifest, { ...kwargs, excluded: [] });
  return {
    kwargs,
    stored: kwargs.excluded.length === 0 && method === "welch" ? same : null,
    slug: (same?.id ?? comparisonSlug(kwargs)) + suffix,
    note: problem ? `${problem}, so the default comparison is shown.` : null,
  };
}

/** What makes a link's groups unusable, or null when they can be compared. */
function groupsProblem(manifest: Manifest, samples: Samples, groups: Groups): string | null {
  const { trait, groupA, groupB, subset } = groups;
  const traits = groupTraits(manifest, samples);
  if (!traits.includes(trait))
    return `This link compares by ${trait}, but only ${listText(traits)} can be compared`;
  const levels = traitLevels(samples, trait);
  const missing = [groupB, groupA].find((group) => !levels.includes(group));
  if (missing !== undefined) return `This link's comparison has no ${trait} group "${missing}"`;
  if (groupA === groupB) return `This link's comparison names the ${trait} group "${groupA}" twice`;
  if (subset?.trait === trait)
    return `This link's comparison keeps only some ${trait} samples while comparing by ${trait}`;
  if (subset && !traitLevels(samples, subset.trait).includes(subset.value))
    return `This link's comparison keeps only ${subset.trait} "${subset.value}" samples, and there are none`;
  // The menus offer pairing only where patients pair, but a link can ask for it anywhere. When
  // only a subset or left-out samples thin the pairs out, Python's message says so instead.
  if (groups.paired && sharedPatients(samples, trait, groupA, groupB, () => true) < 3)
    return `This link pairs samples by patient, but fewer than 3 patients have a sample in both ${groupB} and ${groupA}`;
  return null;
}

/** The left-out samples the dataset has. */
export function knownOut(out: readonly string[], samples: Samples): string[] {
  const ids = new Set(samples.sample_id);
  return out.filter((id) => ids.has(id));
}

/** A note naming the left-out samples the dataset doesn't have; null when there are none. */
export function unknownOutNote(
  accession: string,
  out: readonly string[],
  samples: Samples,
): string | null {
  const ids = new Set(samples.sample_id);
  const unknown = out.filter((id) => !ids.has(id));
  if (unknown.length === 0) return null;
  const where = accession === FILE_DATASET ? "your files" : accession;
  return unknown.length === 1
    ? `${unknown[0]} isn't in ${where}, so it wasn't left out.`
    : `${listText(unknown)} aren't in ${where}, so they weren't left out.`;
}

/** Python's arguments for a comparison of one's own, with nothing left out. */
function kwargsOf(groups: Groups): CompareKwargs {
  return {
    trait: groups.trait,
    group_a: groups.groupA,
    group_b: groups.groupB,
    subset: groups.subset ? { [groups.subset.trait]: groups.subset.value } : null,
    paired: groups.paired,
    excluded: [],
  };
}

/** The arguments without the test, for results that don't depend on it (a gene's values). */
export function withoutMethod(kwargs: CompareKwargs): CompareKwargs {
  const { method: _, ...groups } = kwargs;
  return groups;
}

/** The menus' view of Python's arguments. */
export function groupsOf(kwargs: CompareKwargs): Groups {
  const [subset] = Object.entries(kwargs.subset ?? {});
  return {
    trait: kwargs.trait,
    groupA: kwargs.group_a,
    groupB: kwargs.group_b,
    subset: subset ? { trait: subset[0], value: subset[1] } : null,
    paired: kwargs.paired,
  };
}

const subsetKey = (subset: CompareKwargs["subset"]) =>
  JSON.stringify(Object.entries(subset ?? {}).sort());

/** The stored comparison with exactly these arguments, if there is one. */
function storedMatch(manifest: Manifest, kwargs: CompareKwargs): Comparison | null {
  return (
    comparisons(manifest).find(
      ({ kwargs: stored }) =>
        stored.trait === kwargs.trait &&
        stored.group_a === kwargs.group_a &&
        stored.group_b === kwargs.group_b &&
        stored.paired === kwargs.paired &&
        subsetKey(stored.subset) === subsetKey(kwargs.subset) &&
        stored.excluded.join() === kwargs.excluded.join(),
    ) ?? null
  );
}

/** How the link writes a choice of groups: `c=<id>` when a stored comparison matches (nothing
 *  for the default), otherwise the groups themselves. */
export function linkSettings(
  manifest: Manifest,
  groups: Groups,
): Pick<Settings, "comparison" | "groups"> {
  const stored = storedMatch(manifest, kwargsOf(groups));
  if (stored === null) return { comparison: null, groups };
  const isDefault = stored.id === pickComparison(manifest, null).id;
  return { comparison: isDefault ? null : stored.id, groups: null };
}

/** The groups to start from when the reader picks a trait: a stored comparison by that trait
 *  if there is one, so it shows at once; otherwise its first two values, unpaired. */
export function groupsForTrait(manifest: Manifest, samples: Samples, trait: string): Groups {
  const stored = comparisons(manifest).find((comparison) => comparison.kwargs.trait === trait);
  if (stored) return groupsOf(stored.kwargs);
  const [groupA = "", groupB = ""] = traitLevels(samples, trait);
  return { trait, groupA, groupB, subset: null, paired: false };
}

/** A name for a comparison in file names, such as "male-vs-female-tumor". */
export function comparisonSlug(kwargs: CompareKwargs): string {
  const parts = [kwargs.group_b, "vs", kwargs.group_a, ...Object.values(kwargs.subset ?? {})];
  if (kwargs.paired) parts.push("paired");
  return parts
    .join("-")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
