import { expect, test, vi } from "vitest";
import { PythonUnavailable, WorkerFailure } from "../python/client";
import type { OpenedSeries, OpeningProgress } from "../python/protocol";
import { createSeriesStore } from "./series";

function fakeClient() {
  const calls: { accession: string; onProgress: (p: OpeningProgress) => void }[] = [];
  const answers = new Map<
    string,
    { resolve: (v: OpenedSeries) => void; reject: (e: Error) => void }
  >();
  const client = {
    openGeo: (accession: string, onProgress: (p: OpeningProgress) => void) => {
      calls.push({ accession, onProgress });
      return new Promise<OpenedSeries>((resolve, reject) =>
        answers.set(accession, { resolve, reject }),
      );
    },
    forget: vi.fn(),
  };
  const opened = { manifest: {}, files: {} } as OpenedSeries;
  return { client, calls, answers, opened };
}

test("opening twice shares one request, and progress updates the state", () => {
  const { client, calls } = fakeClient();
  const store = createSeriesStore(client);
  store.open("GSE1");
  store.open("GSE1");
  expect(calls).toHaveLength(1);
  const progress = { python: true, series: null, annotation: null, stage: "reading" } as const;
  calls[0].onProgress(progress);
  expect(store.opening("GSE1")).toEqual({ state: "opening", progress });
});

test("a failure stays until Try again opens again", async () => {
  const { client, calls, answers } = fakeClient();
  const store = createSeriesStore(client);
  const first = store.open("GSE1");
  answers.get("GSE1")?.reject(new WorkerFailure("offline", true));
  await expect(first).rejects.toThrow("offline");
  expect(store.opening("GSE1")).toEqual({ state: "failed", message: "offline", retry: true });
  store.open("GSE1").catch(() => {});
  expect(calls).toHaveLength(1);
  store.retry("GSE1");
  expect(calls).toHaveLength(2);
});

test("without Python, opening says why", async () => {
  const { client, answers } = fakeClient();
  const store = createSeriesStore(client);
  const request = store.open("GSE1");
  answers.get("GSE1")?.reject(new PythonUnavailable("blocked"));
  await request.catch(() => {});
  expect(store.opening("GSE1")).toMatchObject({
    message: "Opening a GEO series needs Python, which couldn't load: blocked",
    retry: false,
  });
});

test("a fourth series forgets the first everywhere", async () => {
  const { client, answers, opened } = fakeClient();
  const store = createSeriesStore(client);
  const forgotten: string[] = [];
  store.onForget((accession) => forgotten.push(accession));
  for (const accession of ["GSE1", "GSE2", "GSE3", "GSE4"]) {
    const request = store.open(accession);
    answers.get(accession)?.resolve(opened);
    await request;
  }
  expect(client.forget).toHaveBeenCalledWith("GSE1");
  expect(forgotten).toEqual(["GSE1"]);
  expect(store.opening("GSE1")).toBeUndefined();
});
