import { expect, test } from "vitest";
import { createResultCache, type PythonLike } from "./results";

/** A stand-in for the worker: answers with the call's arguments, and counts the calls. */
function fakeClient(failFirst = false) {
  const calls: string[] = [];
  const client: PythonLike = {
    loadBundle: async () => undefined,
    call: async <T>(_accession: string, name: string, kwargs: Record<string, unknown> = {}) => {
      calls.push(name);
      if (failFirst && calls.length === 1) throw new Error("Python couldn't load");
      return { name, kwargs } as T;
    },
  };
  return { client, calls };
}

test("the same question is asked once", async () => {
  const { client, calls } = fakeClient();
  const cache = createResultCache(client);
  const [first, second] = await Promise.all([
    cache.get("GSE1", "compare", { excluded: ["a"] }),
    cache.get("GSE1", "compare", { excluded: ["a"] }),
  ]);
  expect(calls).toHaveLength(1);
  expect(second).toBe(first);
  await cache.get("GSE1", "compare", { excluded: ["a"] });
  expect(calls).toHaveLength(1);
});

test("different arguments are different questions", async () => {
  const { client, calls } = fakeClient();
  const cache = createResultCache(client);
  const a = await cache.get("GSE1", "compare", { excluded: ["a"] });
  const b = await cache.get("GSE1", "compare", { excluded: ["b"] });
  expect(calls).toHaveLength(2);
  expect(a).toEqual({ name: "compare", kwargs: { excluded: ["a"] } });
  expect(b).toEqual({ name: "compare", kwargs: { excluded: ["b"] } });
});

test("a failure is forgotten, so the next ask tries again", async () => {
  const { client, calls } = fakeClient(true);
  const cache = createResultCache(client);
  await expect(cache.get("GSE1", "pca", {})).rejects.toThrow("Python couldn't load");
  await expect(cache.get("GSE1", "pca", {})).resolves.toEqual({ name: "pca", kwargs: {} });
  expect(calls).toHaveLength(2);
});

test("finished gives an answer only once it has arrived", async () => {
  const { client } = fakeClient();
  const cache = createResultCache(client);
  const pending = cache.get("GSE1", "pca", {});
  expect(cache.finished("GSE1", "pca", {})).toBeUndefined();
  await pending;
  expect(cache.finished("GSE1", "pca", {})).toEqual({ name: "pca", kwargs: {} });
});

test("past the limit, the answer used longest ago is forgotten", async () => {
  const { client, calls } = fakeClient();
  const cache = createResultCache(client, 2);
  await cache.get("GSE1", "pca", { excluded: ["a"] });
  await cache.get("GSE1", "pca", { excluded: ["b"] });
  await cache.get("GSE1", "pca", { excluded: ["a"] }); // used again, so "b" is now the oldest
  await cache.get("GSE1", "pca", { excluded: ["c"] });
  expect(cache.finished("GSE1", "pca", { excluded: ["b"] })).toBeUndefined();
  expect(cache.finished("GSE1", "pca", { excluded: ["a"] })).toBeDefined();
  expect(calls).toHaveLength(3);
});
