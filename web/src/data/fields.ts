import { formatCount } from "../format";
import type { Manifest } from "./bundle";
import type { Samples } from "./types";

/** What Compare, Pathways, Report and the gene panel say when a series has nothing to compare. */
export const NO_COMPARISON = "No sample field splits these samples into two groups of at least 3.";

export interface FieldSummary {
  kind: "text" | "numbers";
  values: { value: string; count: number }[];
  more: number;
  min?: number;
  max?: number;
  missing: number;
}

const natural = new Intl.Collator("en", { numeric: true }).compare;

/** One sample field: its values with how many samples have each, largest first. */
export function fieldSummary(samples: Samples, field: string, shown = 6): FieldSummary {
  const column = samples[field] ?? [];
  const present = column.filter((value) => value !== null);
  const missing = column.length - present.length;
  if (present.length > 0 && present.every((value) => typeof value === "number")) {
    const numbers = present as number[];
    return {
      kind: "numbers",
      values: [],
      more: 0,
      min: Math.min(...numbers),
      max: Math.max(...numbers),
      missing,
    };
  }
  const counts = new Map<string, number>();
  for (const value of present) counts.set(String(value), (counts.get(String(value)) ?? 0) + 1);
  const values = [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((x, y) => y.count - x.count || natural(x.value, y.value));
  return {
    kind: "text",
    values: values.slice(0, shown),
    more: Math.max(0, values.length - shown),
    missing,
  };
}

/** "Lung tumor (4), Normal lung (4)", or "Numbers, 61 to 70", with what's left out. */
export function fieldText(summary: FieldSummary): string {
  let text =
    summary.kind === "numbers"
      ? `Numbers, ${summary.min} to ${summary.max}`
      : summary.values.map(({ value, count }) => `${value} (${formatCount(count)})`).join(", ");
  if (summary.more > 0) {
    text += `, and ${formatCount(summary.more)} more ${summary.more === 1 ? "value" : "values"}`;
  }
  if (summary.missing > 0) text += `; ${formatCount(summary.missing)} missing`;
  return text;
}

/** How a downloaded series links a patient's samples, for the Data step. */
export function patientsText(manifest: Manifest, samples: Samples): string {
  const field = manifest.patient_field;
  const patients = samples.patient_id;
  if (!field || !patients) {
    return "No sample field links a patient's samples, so the paired test isn't offered.";
  }
  const count = new Set(patients.filter((p) => p !== null)).size;
  const record = manifest.results.find(
    (r) => r.function === "compare" && r.id === manifest.default_comparison,
  );
  if (!record) return `Linked by the field ${field}: ${formatCount(count)} patients.`;
  const { trait, group_a: a, group_b: b } = record.kwargs as Record<string, string>;
  const patientsIn = (group: string) =>
    new Set(patients.filter((p, i) => p !== null && samples[trait][i] === group));
  const inA = patientsIn(a);
  const both = [...patientsIn(b)].filter((p) => inA.has(p)).length;
  return `Linked by the field ${field}: ${formatCount(count)} patients, ${formatCount(both)} with samples in both default groups.`;
}
