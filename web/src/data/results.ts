import { useEffect, useState } from "react";
import { assetUrl } from "../assetUrl";
import type { CompareKwargs, Manifest } from "./bundle";
import { isDownloaded, seriesStore } from "./series";

/** Downloads one of a bundle's JSON files. */
export async function fetchJson<T>(
  accession: string,
  file: string,
  fetchFn: typeof fetch = fetch,
): Promise<T> {
  // Revalidate, like the manifest, so a page and its data stay in step right after a deploy.
  const response = await fetchFn(assetUrl(`data/${accession}/${file}`), { cache: "no-cache" });
  if (!response.ok) throw new Error(`Couldn't load ${file} (HTTP ${response.status}).`);
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error(`${file} is damaged.`);
  }
}

// One request per file, shared by every component that needs it. A failed request is
// forgotten, so a later visit tries again. Finished files are also kept by value, so a step
// that opens again draws at once.
const requests = new Map<string, Promise<unknown>>();
const finished = new Map<string, unknown>();
seriesStore.onForget((accession) => {
  for (const map of [requests, finished]) {
    for (const key of [...map.keys()]) if (key.startsWith(`${accession}/`)) map.delete(key);
  }
});

/** A file of a GEO series opened on this page. */
async function seriesFile<T>(accession: string, file: string): Promise<T> {
  const { files } = await seriesStore.open(accession);
  if (!(file in files)) throw new Error(`Couldn't load ${file}.`);
  return files[file] as T;
}

/** A bundle file, downloaded once and shared. */
export function loadJson<T>(accession: string, file: string): Promise<T> {
  const key = `${accession}/${file}`;
  let pending = requests.get(key);
  if (!pending) {
    const started = isDownloaded(accession)
      ? seriesFile<T>(accession, file)
      : fetchJson<T>(accession, file);
    started.then(
      (value) => finished.set(key, value),
      () => {
        if (requests.get(key) === started) requests.delete(key);
      },
    );
    requests.set(key, started);
    pending = started;
  }
  return pending as Promise<T>;
}

/** Starts downloading files a later step will need. */
export function prefetchJson(accession: string, files: string[]): void {
  for (const file of files) loadJson(accession, file).catch(() => {});
}

/** A bundle file once it has arrived, or why it couldn't be loaded. A null file waits. */
export function useJson<T>(accession: string, file: string | null): { data?: T; error?: string } {
  const key = file === null ? null : `${accession}/${file}`;
  const [state, setState] = useState<{ key: string | null; data?: T; error?: string }>({
    key: null,
  });
  useEffect(() => {
    if (file === null) return;
    let active = true;
    const key = `${accession}/${file}`;
    loadJson<T>(accession, file).then(
      (data) => {
        if (active) setState({ key, data });
      },
      (error: unknown) => {
        if (active)
          setState({ key, error: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [accession, file]);
  if (key === null) return {};
  if (finished.has(key)) return { data: finished.get(key) as T };
  return state.key === key ? state : {};
}

/** A stored comparison: its id, its result file, and the call that made it. */
export interface Comparison {
  id: string;
  file: string;
  kwargs: CompareKwargs;
}

/** The dataset's stored comparisons, in manifest order. */
export function comparisons(manifest: Manifest): Comparison[] {
  return manifest.results
    .filter((record) => record.function === "compare")
    .map((record) => ({
      id: record.id,
      file: record.file,
      kwargs: record.kwargs as unknown as CompareKwargs,
    }));
}

/** The comparison with this id, or else the dataset's default. */
export function pickComparison(manifest: Manifest, id: string | null): Comparison {
  const stored = comparisons(manifest);
  const picked =
    stored.find((comparison) => comparison.id === id) ??
    stored.find((comparison) => comparison.id === manifest.default_comparison) ??
    stored[0];
  if (!picked) throw new Error(`${manifest.accession} has no stored comparisons.`);
  return picked;
}

/** The stored pathways file for a comparison at exactly these cutoffs, if there is one. */
export function storedPathways(
  manifest: Manifest,
  comparisonId: string,
  fdr: number,
  log2fc: number,
): string | null {
  const record = manifest.results.find(
    (candidate) =>
      candidate.function === "pathways" &&
      candidate.id === comparisonId &&
      candidate.kwargs.fdr === fdr &&
      candidate.kwargs.log2fc === log2fc,
  );
  return record?.file ?? null;
}
