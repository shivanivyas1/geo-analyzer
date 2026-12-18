import { expect, test, vi } from "vitest";
import { PythonUnavailable, WorkerFailure } from "../python/client";
import type { FileInput, OpenedSeries, OpeningProgress } from "../python/protocol";
import { createSeriesStore, FILES_GONE } from "./series";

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
    openFiles: (input: FileInput, onProgress: (p: OpeningProgress) => void) => {
      calls.push({ accession: `file:${input.table.name}`, onProgress });
      return new Promise<OpenedSeries>((resolve, reject) =>
        answers.set(`file:${input.table.name}`, { resolve, reject }),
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

const input = (name: string): FileInput => ({
  table: new File(["gene,S1"], name),
  sheet: new File(["sample"], "samples.csv"),
  rows: "symbol",
  platform: null,
});

test("without files, the file dataset says they aren't kept", async () => {
  const { client, calls } = fakeClient();
  const store = createSeriesStore(client);
  expect(store.opening("file")).toEqual({ state: "failed", message: FILES_GONE, retry: false });
  await expect(store.open("file")).rejects.toThrow(FILES_GONE);
  expect(calls).toHaveLength(0);
});

test("opening other files forgets the first ones everywhere; Try again reopens the same", async () => {
  const { client, calls, answers, opened } = fakeClient();
  const store = createSeriesStore(client);
  const forgotten: string[] = [];
  store.onForget((accession) => forgotten.push(accession));
  store.openFiles(input("a.csv"));
  answers.get("file:a.csv")?.resolve(opened);
  await expect(store.open("file")).resolves.toBe(opened);
  const second = store.openFiles(input("b.csv"));
  expect(forgotten).toEqual(["file"]);
  expect(store.open("file")).toBe(second);
  answers.get("file:b.csv")?.reject(new WorkerFailure("offline", true));
  await second.catch(() => {});
  store.retry("file");
  expect(calls.map((call) => call.accession)).toEqual(["file:a.csv", "file:b.csv", "file:b.csv"]);
});
