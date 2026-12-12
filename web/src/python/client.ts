import type { BundleInfo, PythonState, WorkerLike, WorkerMessage, WorkerRequest } from "./protocol";

type Snapshot = { state: PythonState; detail: string };
type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };
type NewRequest =
  | { type: "load-bundle"; accession: string }
  | { type: "call"; name: string; kwargs: Record<string, unknown> };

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

  /** Runs one of geo_analyzer.analyses.FUNCTIONS on the loaded dataset. */
  call<T>(name: string, kwargs: Record<string, unknown> = {}): Promise<T> {
    return this.send<T>({ type: "call", name, kwargs });
  }

  private send<T>(request: NewRequest): Promise<T> {
    if (this.loaded === "error") return Promise.reject(this.unavailable());
    this.start();
    const id = this.nextId++;
    const result = new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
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
    this.pending.delete(message.id);
    if (message.type === "result") pending.resolve(message.value);
    else pending.reject(new Error(message.message));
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
    return new Error(`Python is unavailable: ${this.detail}`);
  }

  private update(): void {
    const state: PythonState =
      this.loaded === "ready" && this.pending.size > 0 ? "working" : this.loaded;
    if (state === this.current.state && this.detail === this.current.detail) return;
    this.current = { state, detail: this.detail };
    for (const listener of this.listeners) listener();
  }
}
