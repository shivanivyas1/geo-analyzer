import { expect, test } from "vitest";
import type { Groups } from "../settings";
import {
  groupTraits,
  keptRows,
  levelCounts,
  pickGroup,
  sharedPatients,
  traitLevels,
} from "./groups";
import { MANIFEST_FIXTURE as M, SAMPLES_FIXTURE as S } from "./samples.fixture";
import type { Samples } from "./types";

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

/** Three patients seen before and after; one more seen only later. */
const VISITS: Samples = {
  sample_id: ["v1", "v2", "v3", "v4", "v5", "v6", "v7"],
  patient_id: ["p1", "p1", "p2", "p2", "p3", "p3", "p4"],
  visit: ["before", "after", "before", "after", "before", "after", "later"],
};
const PAIRED: Groups = {
  trait: "visit",
  groupA: "before",
  groupB: "after",
  subset: null,
  paired: true,
};

test("picking the other side's group swaps the two and keeps the pairing", () => {
  expect(pickGroup(VISITS, PAIRED, "groupA", "after")).toEqual({
    ...PAIRED,
    groupA: "after",
    groupB: "before",
  });
});

test("picking a group that fewer than 3 patients pair with turns pairing off", () => {
  expect(pickGroup(VISITS, PAIRED, "groupB", "later")).toEqual({
    ...PAIRED,
    groupB: "later",
    paired: false,
  });
});
