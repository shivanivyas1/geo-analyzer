import { useEffect, useSyncExternalStore } from "react";
import { python } from "../python";
import { PythonUnavailable, WorkerFailure } from "../python/client";
import type { FileInput, OpenedSeries, OpeningProgress } from "../python/protocol";
import { DEMO_ACCESSION, FILE_DATASET } from "../route";

/** How many downloaded series a visit keeps; opening another drops the oldest. */
export const KEPT_SERIES = 3;

/** True for a series downloaded from NCBI on this page; the demo ships with the site. */
export function isDownloaded(accession: string): boolean {
  return accession !== DEMO_ACCESSION;
}

export type Opening =
  | { state: "opening"; progress: OpeningProgress }
  | { state: "open" }
  | { state: "failed"; message: string; retry: boolean };

const STARTING: Opening = {
  state: "opening",
  progress: { python: false, series: null, annotation: null, stage: "downloading" },
};
const OPEN: Opening = { state: "open" };

interface SeriesClient {
  openGeo(
    accession: string,
    onProgress: (progress: OpeningProgress) => void,
  ): Promise<OpenedSeries>;
  openFiles(
    input: FileInput,
    onProgress: (progress: OpeningProgress) => void,
  ): Promise<OpenedSeries>;
  forget(accession: string): void;
}

/** What a link to the user's files shows once the page no longer has them. */
export const FILES_GONE =
  "This dataset came from files on your computer, which this page doesn't keep. Open them again on the start page.";
const GONE: Opening = { state: "failed", message: FILES_GONE, retry: false };

/** The downloaded series of this visit, and the user's own files. One request per dataset,
 *  shared by every component that asks; a failure stays until `retry`. Past `keep` series,
 *  the oldest is forgotten everywhere (Python, the client, and whoever listens with
 *  onForget). The files are kept in memory only, so a reload has none; opening other files
 *  forgets the first ones. */
export function createSeriesStore(client: SeriesClient, keep = KEPT_SERIES) {
  const requests = new Map<string, Promise<OpenedSeries>>();
  const states = new Map<string, Opening>();
  const opened: string[] = [];
  const listeners = new Set<() => void>();
  const forgetListeners = new Set<(accession: string) => void>();
  let files: FileInput | undefined;

  const set = (accession: string, opening: Opening) => {
    states.set(accession, opening);
    for (const listener of listeners) listener();
  };

  const forget = (accession: string) => {
    requests.delete(accession);
    states.delete(accession);
    client.forget(accession);
    for (const listener of forgetListeners) listener(accession);
  };

  const start = (
    accession: string,
    send: (onProgress: (progress: OpeningProgress) => void) => Promise<OpenedSeries>,
  ): Promise<OpenedSeries> => {
    set(accession, STARTING);
    const request = send((progress) => {
      if (requests.get(accession) === request) set(accession, { state: "opening", progress });
    });
    requests.set(accession, request);
    request.then(
      () => {
        if (requests.get(accession) !== request) return;
        set(accession, OPEN);
        if (accession === FILE_DATASET) return;
        opened.push(accession);
        while (opened.length > keep) forget(opened.shift() as string);
      },
      (error: unknown) => {
        if (requests.get(accession) !== request) return;
        const what = accession === FILE_DATASET ? "your files" : "a GEO series";
        set(accession, {
          state: "failed",
          message:
            error instanceof PythonUnavailable
              ? `Opening ${what} needs Python, which couldn't load: ${error.detail}`
              : error instanceof Error
                ? error.message
                : String(error),
          retry: error instanceof WorkerFailure && error.retry,
        });
      },
    );
    return request;
  };

  const open = (accession: string): Promise<OpenedSeries> => {
    const existing = requests.get(accession);
    if (existing) return existing;
    if (accession !== FILE_DATASET) {
      return start(accession, (onProgress) => client.openGeo(accession, onProgress));
    }
    const input = files;
    if (!input) return Promise.reject(new Error(FILES_GONE));
    return start(accession, (onProgress) => client.openFiles(input, onProgress));
  };

  return {
    open,
    /** Opens the user's files as the dataset "file", in place of any opened before. */
    openFiles(input: FileInput): Promise<OpenedSeries> {
      if (states.has(FILE_DATASET)) forget(FILE_DATASET);
      files = input;
      return open(FILE_DATASET);
    },
    opening: (accession: string): Opening | undefined =>
      states.get(accession) ?? (accession === FILE_DATASET ? GONE : undefined),
    retry(accession: string): void {
      requests.delete(accession);
      open(accession).catch(() => {});
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onForget(listener: (accession: string) => void): void {
      forgetListeners.add(listener);
    },
  };
}

export const seriesStore = createSeriesStore(python);

/** Where opening this series has got; it starts opening if it hasn't. The demo is open. */
export function useOpening(accession: string): Opening {
  const downloaded = isDownloaded(accession);
  const opening = useSyncExternalStore(seriesStore.subscribe, () =>
    downloaded ? (seriesStore.opening(accession) ?? STARTING) : OPEN,
  );
  useEffect(() => {
    if (downloaded) seriesStore.open(accession).catch(() => {});
  }, [accession, downloaded]);
  return opening;
}
