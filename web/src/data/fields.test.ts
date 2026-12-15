import { expect, test } from "vitest";
import type { Manifest } from "./bundle";
import { fieldSummary, fieldText, patientsText } from "./fields";
import type { Samples } from "./types";

const samples = {
  sample_id: ["1", "2", "3", "4"],
  patient_id: ["S1", "S1", "S2", "S2"],
  "source name": ["Lung tumor", "Normal lung", "Lung tumor", "Normal lung"],
  stage: ["IA", "n/a", "IA", null],
  age: [61, 61, 70, 70],
} as Samples;

test("fields read as their values and counts, or a range of numbers", () => {
  expect(fieldText(fieldSummary(samples, "source name"))).toBe("Lung tumor (2), Normal lung (2)");
  expect(fieldText(fieldSummary(samples, "stage"))).toBe("IA (2), n/a (1); 1 missing");
  expect(fieldText(fieldSummary(samples, "age"))).toBe("Numbers, 61 to 70");
  expect(fieldText(fieldSummary(samples, "source name", 1))).toBe(
    "Lung tumor (2), and 1 more value",
  );
});

test("the patients sentence counts patients in both default groups", () => {
  const manifest = {
    patient_field: "subject",
    default_comparison: "c",
    results: [
      {
        id: "c",
        function: "compare",
        kwargs: { trait: "source name", group_a: "Normal lung", group_b: "Lung tumor" },
      },
    ],
  } as unknown as Manifest;
  expect(patientsText(manifest, samples)).toBe(
    "Linked by the field subject: 2 patients, 2 with samples in both default groups.",
  );
  expect(patientsText({ ...manifest, patient_field: null }, samples)).toMatch(/^No sample field/);
});
