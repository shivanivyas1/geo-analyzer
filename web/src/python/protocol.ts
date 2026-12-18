/** The messages between the page and the Python worker. */
import type { Manifest } from "../data/bundle";

/** Written once, here. A unit test keeps it equal to the pyodide npm package (types only). */
export const PYODIDE_VERSION = "314.0.8";

export type PythonState = "loading" | "ready" | "working" | "error";

/** What geo_analyzer.browser.load_bundle returns. */
export interface BundleInfo {
  accession: string;
  n_genes: number;
  n_samples: number;
}

/** One file's download: bytes so far, and the size when the server says it. */
export interface Transfer {
  received: number;
  total: number | null;
  done: boolean;
}

/** How far opening a GEO series has got. For the user's own files, `series` is reading
 *  them and `annotation` is the gene_info or platform annotation download (platform "" for
 *  gene_info). */
export interface OpeningProgress {
  python: boolean;
  series: Transfer | null;
  annotation: (Transfer & { platform: string }) | null;
  stage: "downloading" | "reading" | "results";
}

/** The dataset id of the user's own files, in links like #/file/compare. */
export const FILE_DATASET = "file";

/** What the rows of an expression table are. */
export type RowsKind = "symbol" | "entrez" | "probe";

/** The user's own files, as picked on the start page. They go to the worker and no further. */
export interface FileInput {
  table: File;
  sheet: File;
  rows: RowsKind;
  /** The GEO platform, when the rows are its probe IDs. */
  platform: string | null;
}

/** A GEO series prepared in the worker: its manifest and the JSON files the page reads. */
export interface OpenedSeries {
  manifest: Manifest;
  files: Record<string, unknown>;
}

export type WorkerRequest =
  | { type: "load-bundle"; id: number; accession: string }
  | { type: "open-geo"; id: number; accession: string }
  | { type: "open-files"; id: number; input: FileInput }
  | { type: "forget"; id: number; accession: string }
  | { type: "call"; id: number; accession: string; name: string; kwargs: Record<string, unknown> };

export type WorkerMessage =
  | { type: "status"; state: "loading" | "ready" | "error"; detail: string }
  | { type: "result"; id: number; value: unknown }
  | { type: "progress"; id: number; progress: OpeningProgress }
  | { type: "failure"; id: number; message: string; retry?: boolean };

/** The part of a Worker the client uses, so tests can stand in a fake one. */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  addEventListener(type: "message", listener: (event: MessageEvent<WorkerMessage>) => void): void;
  addEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
}
