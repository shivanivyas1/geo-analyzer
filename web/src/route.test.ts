import { describe, expect, test } from "vitest";
import { DEMO_ACCESSION, normalizeAccession, parseHash, toHash } from "./route";
import { DEFAULT_SETTINGS } from "./settings";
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
      settings: DEFAULT_SETTINGS,
    });
  });
  test("a dataset without a step opens its first step", () => {
    expect(parseHash("#/GSE10072")).toEqual({
      kind: "step",
      accession: "GSE10072",
      step: "data",
      settings: DEFAULT_SETTINGS,
    });
  });
  test("settings after '?' do not change the step", () => {
    expect(parseHash("#/GSE10072/compare?fdr=0.05")).toMatchObject({
      kind: "step",
      step: "compare",
    });
  });
  test("settings after '?' are read", () => {
    expect(parseHash("#/GSE10072/compare?fc=1.5")).toMatchObject({
      kind: "step",
      step: "compare",
      settings: { ...DEFAULT_SETTINGS, fold: 1.5 },
    });
  });
  test("any GEO series accession is a dataset; a lower-case or other name isn't", () => {
    expect(parseHash("#/GSE32863/data")).toMatchObject({ kind: "step", accession: "GSE32863" });
    expect(parseHash("#/file/compare")).toMatchObject({ kind: "step", accession: "file" });
    expect(normalizeAccession(" gse32863 ")).toBe("GSE32863");
    expect(normalizeAccession("GDS123")).toBeNull();
  });
  test("unknown steps, odd datasets and extra parts are not found", () => {
    for (const hash of [
      "#/GSE10072/qualty",
      "#/gse32863/data",
      "#/XYZ/data",
      "#/GSE10072/data/extra",
      "#/about",
    ]) {
      expect(parseHash(hash)).toEqual({ kind: "not-found" });
    }
  });
});

test("every step's link parses back to the same step", () => {
  for (const step of STEPS) {
    const route = {
      kind: "step",
      accession: DEMO_ACCESSION,
      step: step.id,
      settings: DEFAULT_SETTINGS,
    } as const;
    expect(parseHash(toHash(route))).toEqual(route);
  }
});

test("a link writes only the settings that differ from the defaults", () => {
  const route = { kind: "step", accession: "GSE10072", step: "pathways" } as const;
  expect(toHash({ ...route, settings: { ...DEFAULT_SETTINGS, fold: 1.5 } })).toBe(
    "#/GSE10072/pathways?fc=1.5",
  );
  expect(toHash({ ...route, settings: DEFAULT_SETTINGS })).toBe("#/GSE10072/pathways");
});
