import { InlineSelect } from "../components/InlineSelect";
import type { Manifest } from "../data/bundle";
import {
  groupsForTrait,
  groupsOf,
  linkSettings,
  type ResolvedComparison,
} from "../data/comparison";
import { groupTraits, keptRows, levelCounts, sharedPatients, traitLevels } from "../data/groups";
import type { Samples } from "../data/types";
import type { Groups, Settings } from "../settings";

const ALL = "all";
const PAIRING = [
  { value: "unpaired", label: "unpaired" },
  { value: "paired", label: "paired by patient" },
] as const;

/** The first part of Compare's sentence: "Compare [tissue]: [tumor] vs [normal], [all samples],
 *  [unpaired]". Each group shows how many samples it has after the subset and the left-out
 *  samples. Pairing is offered when at least 3 patients have a sample in both groups. */
export function ComparisonPicker({
  manifest,
  samples,
  resolved,
  change,
}: {
  manifest: Manifest;
  samples: Samples;
  resolved: ResolvedComparison;
  change: (update: Partial<Settings>) => void;
}) {
  const groups = groupsOf(resolved.kwargs);
  const { trait, groupA, groupB, subset, paired } = groups;
  const out = resolved.kwargs.excluded;
  const kept = keptRows(samples, out, subset);
  const counts = levelCounts(samples, trait, kept);
  const levels = traitLevels(samples, trait).map((level) => ({
    value: level,
    label: `${level} (${counts.get(level) ?? 0})`,
  }));
  const traits = groupTraits(manifest, samples);
  const notOut = keptRows(samples, out, null);
  const subsets = [
    { value: ALL, label: "all samples" },
    ...traits
      .filter((other) => other !== trait)
      .flatMap((other) => {
        const otherCounts = levelCounts(samples, other, notOut);
        return traitLevels(samples, other).map((value) => ({
          value: `${other}:${value}`,
          label: `${value} samples only (${otherCounts.get(value) ?? 0})`,
        }));
      }),
  ];
  const canPair = paired || sharedPatients(samples, trait, groupA, groupB, kept) >= 3;

  const choose = (next: Groups) => change(linkSettings(manifest, next));
  /** Picking the other side's group swaps the two. */
  const pick = (side: "groupA" | "groupB", value: string) => {
    const other = side === "groupA" ? "groupB" : "groupA";
    choose(
      value === groups[other]
        ? { ...groups, [side]: value, [other]: groups[side] }
        : { ...groups, [side]: value },
    );
  };
  const pickSubset = (value: string) => {
    const colon = value.indexOf(":");
    choose({
      ...groups,
      subset:
        value === ALL ? null : { trait: value.slice(0, colon), value: value.slice(colon + 1) },
    });
  };

  return (
    <>
      Compare{" "}
      <InlineSelect
        label="Trait"
        value={trait}
        options={traits.map((name) => ({ value: name, label: name }))}
        onChange={(next) => choose(groupsForTrait(manifest, samples, next))}
      />
      :{" "}
      <InlineSelect
        label="Group B"
        value={groupB}
        options={levels}
        onChange={(value) => pick("groupB", value)}
      />{" "}
      vs{" "}
      <InlineSelect
        label="Group A"
        value={groupA}
        options={levels}
        onChange={(value) => pick("groupA", value)}
      />
      ,{" "}
      <InlineSelect
        label="Samples"
        value={subset ? `${subset.trait}:${subset.value}` : ALL}
        options={subsets}
        onChange={pickSubset}
      />
      {canPair && (
        <>
          ,{" "}
          <InlineSelect
            label="Pairing"
            value={paired ? "paired" : "unpaired"}
            options={PAIRING}
            onChange={(value) => choose({ ...groups, paired: value === "paired" })}
          />
        </>
      )}
    </>
  );
}
