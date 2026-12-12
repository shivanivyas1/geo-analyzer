import { describe, expect, test } from "vitest";
import { DEMO_ACCESSION, parseHash, toHash } from "./route";
import { STEPS } from "./steps/steps";

describe("parseHash", () => {
  test("an empty hash is the start screen", () => {
    for (const hash of ["", "#", "#/"]) expect(parseHash(hash)).toEqual({ kind: "start" });
  });
  test("a dataset and a step open that step", () => {
    expect(parseHash("#/GSE10072/quality")).toEqual({
      kind: "step",
      accession: "GSE10072",
      step: "quality",
    });
  });
  test("a dataset without a step opens its first step", () => {
    expect(parseHash("#/GSE10072")).toEqual({ kind: "step", accession: "GSE10072", step: "data" });
  });
  test("settings after '?' do not change the step", () => {
    expect(parseHash("#/GSE10072/compare?fdr=0.05")).toMatchObject({
      kind: "step",
      step: "compare",
    });
  });
  test("unknown steps, other datasets and extra parts are not found", () => {
    for (const hash of [
      "#/GSE10072/qualty",
      "#/GSE99999/data",
      "#/GSE10072/data/extra",
      "#/about",
    ]) {
      expect(parseHash(hash)).toEqual({ kind: "not-found" });
    }
  });
});

test("every step's link parses back to the same step", () => {
  for (const step of STEPS) {
    const route = { kind: "step", accession: DEMO_ACCESSION, step: step.id } as const;
    expect(parseHash(toHash(route))).toEqual(route);
  }
});
