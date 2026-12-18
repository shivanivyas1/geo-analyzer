import {
  type BundleInfo,
  FILE_DATASET,
  type FileInput,
  type OpenedSeries,
  type OpeningProgress,
  type PythonState,
  type WorkerLike,
  type WorkerMessage,
  type WorkerRequest,
} from "./protocol";

type Snapshot = { state: PythonState; detail: string };
type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: OpeningProgress) => void;
};
type NewRequest =
  | { type: "load-bundle"; accession: string }
  | { type: "open-geo"; accession: string }
  | { type: "open-files"; input: FileInput }
  | { type: "forget"; accession: string }
  | { type: "call"; accession: string; name: string; kwargs: Record<string, unknown> };

/** A request the worker answered with a failure; `retry` says whether trying again may help. */
export class WorkerFailure extends Error {
  constructor(
    message: string,
    readonly retry: boolean,
  ) {
    super(message);
  }
}

/** Python couldn't start, so no request can be answered. */
export class PythonUnavailable extends Error {
  constructor(readonly detail: string) {
    super(`Python is unavailable: ${detail}`);
  }
}

/** The page's side of the Python worker: it sends requests, matches replies to them, and
 *  tracks whether Python is loading, ready, working or unavailable. */
export class PythonClient {
  private worker: WorkerLike | undefined;
  private loaded: "loading" | "ready" | "error" = "loading";
  private detail = "";
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly bundles = new Map<string, Promise<BundleInfo>>();
  private readonly listeners = new Set<() => void>();
  private current: Snapshot = { state: "loading", detail: "" };

  constructor(private readonly createWorker: () => WorkerLike) {}

  /** Creates the worker, once. A request made earlier starts it too. */
  start(): void {
    if (this.worker) return;
    const worker = this.createWorker();
    worker.addEventListener("message", (event) => this.receive(event.data));
    worker.addEventListener("error", (event) =>
      this.fail(`The Python worker stopped: ${event.message}`),
    );
    this.worker = worker;
  }

  /** The same object until something changes, as useSyncExternalStore needs. */
  get snapshot(): Snapshot {
    return this.current;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Downloads a dataset's bundle into Python. One request per dataset; retried after a failure. */
  loadBundle(accession: string): Promise<BundleInfo> {
    let request = this.bundles.get(accession);
    if (!request) {
      const sent = this.send<BundleInfo>({ type: "load-bundle", accession });
      sent.catch(() => {
        if (this.bundles.get(accession) === sent) this.bundles.delete(accession);
      });
      this.bundles.set(accession, sent);
      request = sent;
    }
    return request;
  }

  /** Downloads a GEO series from NCBI and prepares it in Python. Once it has opened,
   *  loadBundle(accession) answers without asking the worker. */
  openGeo(
    accession: string,
    onProgress: (progress: OpeningProgress) => void,
  ): Promise<OpenedSeries> {
    const sent = this.send<OpenedSeries>({ type: "open-geo", accession }, onProgress);
    sent.then(
      ({ manifest }) =>
        this.bundles.set(
          accession,
          Promise.resolve({ accession, n_genes: manifest.n_genes, n_samples: manifest.n_samples }),
        ),
      () => {},
    );
    return sent;
  }

  /** Prepares the user's own files in Python, under the dataset id "file". */
  openFiles(
    input: FileInput,
    onProgress: (progress: OpeningProgress) => void,
  ): Promise<OpenedSeries> {
    const sent = this.send<OpenedSeries>({ type: "open-files", input }, onProgress);
    this.bundles.delete(FILE_DATASET);
    sent.then(
      ({ manifest }) =>
        this.bundles.set(
          FILE_DATASET,
          Promise.resolve({
            accession: FILE_DATASET,
            n_genes: manifest.n_genes,
            n_samples: manifest.n_samples,
          }),
        ),
      () => {},
    );
    return sent;
  }

  /** Drops a dataset here and in Python, to free its memory. */
  forget(accession: string): void {
    this.bundles.delete(accession);
    if (this.worker && this.loaded !== "error") {
      this.send({ type: "forget", accession }).catch(() => {});
    }
  }

  /** Runs one of geo_analyzer.analyses.FUNCTIONS on a loaded dataset. */
  call<T>(accession: string, name: string, kwargs: Record<string, unknown> = {}): Promise<T> {
    return this.send<T>({ type: "call", accession, name, kwargs });
  }

  private send<T>(
    request: NewRequest,
    onProgress?: (progress: OpeningProgress) => void,
  ): Promise<T> {
    if (this.loaded === "error") return Promise.reject(this.unavailable());
    this.start();
    const id = this.nextId++;
    const result = new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, onProgress });
    });
    this.worker?.postMessage({ ...request, id } as WorkerRequest);
    this.update();
    return result;
  }

  private receive(message: WorkerMessage): void {
    if (message.type === "status") {
      if (message.state === "error") {
        this.fail(message.detail);
      } else if (this.loaded !== "error") {
        this.loaded = message.state;
        this.detail = message.detail;
        this.update();
      }
      return;
    }
    const pending = this.pending.get(message.id);
    if (!pending) return; // already rejected, when Python became unavailable
    if (message.type === "progress") {
      pending.onProgress?.(message.progress);
      return;
    }
    this.pending.delete(message.id);
    if (message.type === "result") pending.resolve(message.value);
    else pending.reject(new WorkerFailure(message.message, message.retry ?? false));
    this.update();
  }

  private fail(detail: string): void {
    if (this.loaded === "error") return;
    this.loaded = "error";
    this.detail = detail;
    const pending = [...this.pending.values()];
    this.pending.clear();
    for (const request of pending) request.reject(this.unavailable());
    this.update();
  }

  private unavailable(): Error {
    return new PythonUnavailable(this.detail);
  }

  private update(): void {
    const state: PythonState =
      this.loaded === "ready" && this.pending.size > 0 ? "working" : this.loaded;
    if (state === this.current.state && this.detail === this.current.detail) return;
    this.current = { state, detail: this.detail };
    for (const listener of this.listeners) listener();
  }
}
