import { describe, expect, test } from "vitest";
import type { Manifest } from "./bundle";
import { fetchJson, pickComparison, storedPathways } from "./results";

const fakeFetch = (body: string, status = 200) =>
  (async () => new Response(body, { status })) as unknown as typeof fetch;

describe("fetchJson", () => {
  test("a missing file says which file and the HTTP status", async () => {
    await expect(fetchJson("GSE10072", "qc.json", fakeFetch("", 404))).rejects.toThrow(
      "Couldn't load qc.json (HTTP 404).",
    );
  });
  test("a file that isn't JSON is damaged", async () => {
    await expect(fetchJson("GSE10072", "qc.json", fakeFetch("{not json"))).rejects.toThrow(
      "qc.json is damaged.",
    );
  });
  test("a good file is parsed", async () => {
    await expect(fetchJson("GSE10072", "qc.json", fakeFetch('{"a": 1}'))).resolves.toEqual({
      a: 1,
    });
  });
});

const tissue = {
  trait: "tissue",
  group_a: "normal",
  group_b: "tumor",
  subset: null,
  paired: false,
  excluded: [],
};
const record = (id: string, fn: string, kwargs: Record<string, unknown>) => ({
  id,
  function: fn,
  kwargs,
  file: `${fn}.${id}.json`,
  bytes: 1,
  sha256: "",
});
const manifest = {
  default_comparison: "tumor-vs-normal",
  results: [
    record("default", "qc", { excluded: [] }),
    record("tumor-vs-normal", "compare", tissue),
    record("tumor-vs-normal", "pathways", { comparison: tissue, fdr: 0.05, log2fc: 1.0 }),
    record("tumor-vs-normal-paired", "compare", { ...tissue, paired: true }),
  ],
} as unknown as Manifest;

describe("stored comparisons", () => {
  test("an unknown or missing comparison id gives the default", () => {
    expect(pickComparison(manifest, null).id).toBe("tumor-vs-normal");
    expect(pickComparison(manifest, "nope").id).toBe("tumor-vs-normal");
    expect(pickComparison(manifest, "tumor-vs-normal-paired")).toEqual({
      id: "tumor-vs-normal-paired",
      file: "compare.tumor-vs-normal-paired.json",
      kwargs: { ...tissue, paired: true },
    });
  });
  test("a stored pathways result is used only at exactly its cutoffs", () => {
    expect(storedPathways(manifest, "tumor-vs-normal", 0.05, 1)).toBe(
      "pathways.tumor-vs-normal.json",
    );
    expect(storedPathways(manifest, "tumor-vs-normal", 0.05, 0.5849625007211562)).toBeNull();
    expect(storedPathways(manifest, "tumor-vs-normal-paired", 0.05, 1)).toBeNull();
  });
});
