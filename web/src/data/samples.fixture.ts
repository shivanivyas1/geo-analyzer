import type { Manifest } from "./bundle";
import type { Samples } from "./types";

/** Eight samples from five patients. p1-p3 gave a tumor and a normal sample; the stages appear
 *  out of order on purpose. */
export const SAMPLES_FIXTURE: Samples = {
  sample_id: ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"],
  patient_id: ["p1", "p1", "p2", "p2", "p3", "p3", "p4", "p5"],
  tissue: ["tumor", "normal", "tumor", "normal", "tumor", "normal", "tumor", "normal"],
  smoking: ["current", "current", "never", "never", "current", "current", "never", "current"],
  sex: ["female", "female", "male", "male", "male", "male", "female", "male"],
  age: [60, 60, 55, 55, 70, 70, 65, 50],
  stage: ["IIA", "IIA", "IB", "IB", "IA", "IA", "IB", "IA"],
};

const TUMOR_VS_NORMAL = {
  trait: "tissue",
  group_a: "normal",
  group_b: "tumor",
  subset: null,
  paired: false,
  excluded: [],
};

const record = (id: string, kwargs: Record<string, unknown>) => ({
  id,
  function: "compare" as const,
  kwargs,
  file: `compare.${id}.json`,
  bytes: 1,
  sha256: "",
});

/** GSE10072's stored comparisons, with only the manifest fields the comparison code reads. */
export const MANIFEST_FIXTURE = {
  accession: "GSE10072",
  traits: ["tissue", "smoking", "sex", "age", "stage"],
  default_comparison: "tumor-vs-normal",
  results: [
    record("tumor-vs-normal", TUMOR_VS_NORMAL),
    record("tumor-vs-normal-paired", { ...TUMOR_VS_NORMAL, paired: true }),
    record("current-vs-never-tumors", {
      trait: "smoking",
      group_a: "never",
      group_b: "current",
      subset: { tissue: "tumor" },
      paired: false,
      excluded: [],
    }),
  ],
} as Manifest;
