import { expect, test } from "vitest";
import { groupTraits, keptRows, levelCounts, sharedPatients, traitLevels } from "./groups";
import { MANIFEST_FIXTURE as M, SAMPLES_FIXTURE as S } from "./samples.fixture";

test("groupTraits leaves out traits that hold numbers", () => {
  expect(groupTraits(M, S)).toEqual(["tissue", "smoking", "sex", "stage"]);
});

test("traitLevels sorts stages naturally", () => {
  expect(traitLevels(S, "stage")).toEqual(["IA", "IB", "IIA"]);
  expect(traitLevels(S, "sex")).toEqual(["female", "male"]);
});

test("traitLevels follows the usual order of a known trait, as the sample map does", () => {
  expect(traitLevels(S, "smoking")).toEqual(["never", "current"]);
});

test("levelCounts counts only the kept samples", () => {
  expect(levelCounts(S, "tissue", keptRows(S, ["s1"], null))).toEqual(
    new Map([
      ["tumor", 3],
      ["normal", 4],
    ]),
  );
  const tumors = keptRows(S, [], { trait: "tissue", value: "tumor" });
  expect(levelCounts(S, "smoking", tumors)).toEqual(
    new Map([
      ["current", 2],
      ["never", 2],
    ]),
  );
});

test("sharedPatients counts the patients with a kept sample in both groups", () => {
  expect(sharedPatients(S, "tissue", "normal", "tumor", keptRows(S, [], null))).toBe(3);
  expect(sharedPatients(S, "tissue", "normal", "tumor", keptRows(S, ["s1"], null))).toBe(2);
  expect(sharedPatients(S, "sex", "female", "male", keptRows(S, [], null))).toBe(0);
});
