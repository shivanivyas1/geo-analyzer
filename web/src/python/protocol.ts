/** The messages between the page and the Python worker. */

/** Written once, here. A unit test keeps it equal to the pyodide npm package (types only). */
export const PYODIDE_VERSION = "314.0.8";

export type PythonState = "loading" | "ready" | "working" | "error";

/** What geo_analyzer.browser.load_bundle returns. */
export interface BundleInfo {
  accession: string;
  n_genes: number;
  n_samples: number;
}

export type WorkerRequest =
  | { type: "load-bundle"; id: number; accession: string }
  | { type: "call"; id: number; name: string; kwargs: Record<string, unknown> };

export type WorkerMessage =
  | { type: "status"; state: "loading" | "ready" | "error"; detail: string }
  | { type: "result"; id: number; value: unknown }
  | { type: "failure"; id: number; message: string };

/** The part of a Worker the client uses, so tests can stand in a fake one. */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  addEventListener(type: "message", listener: (event: MessageEvent<WorkerMessage>) => void): void;
  addEventListener(type: "error", listener: (event: ErrorEvent) => void): void;
}
