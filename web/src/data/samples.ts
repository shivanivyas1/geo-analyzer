import type { Cell } from "../table";
import type { Samples } from "./types";

/** Each sample's value of a trait, in the order of sampleIds (null when unknown). */
export function traitValues(sampleIds: string[], samples: Samples, trait: string): Cell[] {
  const column = samples[trait];
  const row = new Map(samples.sample_id.map((id, index) => [id, index]));
  return sampleIds.map((id) => {
    const index = row.get(id);
    return column && index !== undefined ? (column[index] ?? null) : null;
  });
}
