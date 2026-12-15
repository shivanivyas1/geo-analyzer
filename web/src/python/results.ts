import { isDownloaded, seriesStore } from "../data/series";
import { python } from ".";

/** What the cache needs from the worker's client. */
export interface PythonLike {
  loadBundle(accession: string): Promise<unknown>;
  call<T>(accession: string, name: string, kwargs?: Record<string, unknown>): Promise<T>;
}

/** Python's answers, kept for the visit and keyed by their arguments, so going back to an
 *  earlier choice is instant. One call per question, shared by every component that asks;
 *  a failed call is forgotten, so a later ask tries again. Past `limit` answers, the one used
 *  longest ago is dropped: each can hold a whole comparison. */
export function createResultCache(
  client: PythonLike,
  limit = 24,
  /** Resolves once Python holds the dataset: the demo's bundle loaded, or a series opened. */
  ready: (accession: string) => Promise<unknown> = (accession) => client.loadBundle(accession),
) {
  const pending = new Map<string, Promise<unknown>>();
  const answers = new Map<string, unknown>();
  const keyOf = (accession: string, name: string, kwargs: Record<string, unknown>) =>
    `${accession}|${name}|${JSON.stringify(kwargs)}`;

  const remember = (key: string, value: unknown) => {
    answers.delete(key);
    answers.set(key, value);
    for (const oldest of answers.keys()) {
      if (answers.size <= limit) break;
      answers.delete(oldest);
    }
  };

  return {
    get<T>(accession: string, name: string, kwargs: Record<string, unknown>): Promise<T> {
      const key = keyOf(accession, name, kwargs);
      if (answers.has(key)) {
        const value = answers.get(key);
        remember(key, value);
        return Promise.resolve(value as T);
      }
      let started = pending.get(key);
      if (!started) {
        const call = (async () => {
          await ready(accession);
          return client.call<T>(accession, name, kwargs);
        })();
        call.then(
          (value) => remember(key, value),
          () => {},
        );
        call.finally(() => pending.delete(key)).catch(() => {});
        pending.set(key, call);
        started = call;
      }
      return started as Promise<T>;
    },

    /** Drops a dataset's answers, when Python has dropped the dataset. */
    forget(accession: string): void {
      for (const map of [pending, answers]) {
        for (const key of [...map.keys()]) if (key.startsWith(`${accession}|`)) map.delete(key);
      }
    },

    /** The answer, if it has arrived. */
    finished<T>(accession: string, name: string, kwargs: Record<string, unknown>): T | undefined {
      return answers.get(keyOf(accession, name, kwargs)) as T | undefined;
    },
  };
}

/** The app's answers from its one Python worker. */
export const pythonResults = createResultCache(python, 24, (accession) =>
  isDownloaded(accession) ? seriesStore.open(accession) : python.loadBundle(accession),
);
seriesStore.onForget((accession) => pythonResults.forget(accession));

/** Starts a calculation a later step will need; its answer waits in the cache. */
export function prefetchPython(
  accession: string,
  name: string,
  kwargs: Record<string, unknown>,
): void {
  pythonResults.get(accession, name, kwargs).catch(() => {});
}
