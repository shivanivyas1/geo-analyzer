import { useEffect, useState } from "react";
import { assetUrl } from "../assetUrl";
import type { RowsKind } from "../python/protocol";
import type { Method } from "../settings";
import { isDownloaded, seriesStore } from "./series";

/** The bundle format this version reads (geo_analyzer.bundle.BUNDLE_FORMAT_VERSION). */
export const BUNDLE_FORMAT_VERSION = 4;

/** The arguments of geo_analyzer.analyses.compare, as a stored result records them. */
export interface CompareKwargs {
  trait: string;
  group_a: string;
  group_b: string;
  subset: Record<string, string> | null;
  paired: boolean;
  excluded: string[];
  /** Absent means Welch's t-test (or the paired t-test): stored results don't record it. */
  method?: Method;
}

/** One precomputed result file and the call that made it. */
export interface ResultRecord {
  id: string;
  function: "qc" | "pca" | "compare" | "pathways";
  kwargs: Record<string, unknown>;
  file: string;
  bytes: number;
  sha256: string;
}

type AnnotationCount =
  | "probes_total"
  | "probes_unique_gene"
  | "probes_multi_gene"
  | "probes_unannotated"
  | "probes_not_in_annotation"
  | "probes_control"
  | "probes_all_missing"
  | "probes_dropped_by_collapsing"
  | "genes";

/** How the data was prepared (M1's summary.json), for the Data step. */
export interface Preparation {
  annotation_file: { platform: string; title: string; date: string };
  log_scale: {
    needs_log2: boolean;
    transformed: boolean;
    non_positive_values_set_missing: number;
    quantiles: Record<"min" | "q25" | "median" | "q75" | "q99" | "max", number>;
    explanation: string;
  };
  collapse_method: string;
  annotation: Record<AnnotationCount, number>;
  validation_warnings: string[];
  smoking_by_tissue?: Record<string, Record<string, number>>;
}

/** The gene-set collection the pathways were tested against. */
export interface ManifestGeneSets {
  name: string;
  version: string;
  url: string;
  license: string;
  citation: string;
  /** The smallest and largest sets tested, counting only tested genes. Bundles made before
   *  M5 don't record them. */
  min_size?: number;
  max_size?: number;
}

/** A file from the user's computer: its name, size and checksum. */
export interface LocalFile {
  file: string;
  bytes: number;
  sha256: string;
}

/** Where a bundle's input file came from (series matrix, platform annotation, gene_info). */
export interface SourceFile extends LocalFile {
  url: string;
}

/** manifest.json of a data bundle, as geo_analyzer.export writes it. */
export interface Manifest {
  format_version: 4;
  /** "build": made by the pipeline and shipped with the site; "browser": a GEO series
   *  downloaded and prepared on this page; "file": the user's own files. */
  origin: "build" | "browser" | "file";
  /** What the rows of the user's table are; only for origin "file". */
  rows?: RowsKind;
  /** Every sample field shown on the Data step, in file order. */
  sample_fields: string[];
  /** The sample field that links a patient's samples, when the series has one. */
  patient_field?: string | null;
  /** A GEO series has its series matrix and annotation; the user's files have the table,
   *  the sample sheet, and gene_info or the annotation. */
  source: {
    series_matrix?: SourceFile;
    annotation?: Record<string, SourceFile>;
    table?: LocalFile;
    sample_sheet?: LocalFile;
    gene_info?: SourceFile;
  };
  accession: string;
  title: string;
  /** The array platform; null for the user's table of genes. */
  platform: string | null;
  pubmed_ids: string[];
  n_genes: number;
  n_samples: number;
  /** The demo's patients, complete pairs and samples per tissue; a GEO series opened on the
   *  page has its sample fields instead. */
  patients?: number;
  complete_pairs?: number;
  tissue_counts?: Record<string, number>;
  files: Record<string, { bytes: number; sha256: string }>;
  traits: string[];
  results: ResultRecord[];
  default_comparison: string | null;
  software: Record<string, string>;
  gene_sets: ManifestGeneSets;
  preparation: Preparation;
  citation: string | null;
}

export async function fetchManifest(
  accession: string,
  fetchFn: typeof fetch = fetch,
): Promise<Manifest> {
  // GitHub Pages lets browsers cache files for 10 minutes. Revalidating keeps the page
  // and its data in step right after a deploy.
  const response = await fetchFn(assetUrl(`data/${accession}/manifest.json`), {
    cache: "no-cache",
  });
  if (!response.ok) throw new Error(`No data bundle for ${accession} (HTTP ${response.status}).`);
  let manifest: { format_version?: unknown };
  try {
    manifest = await response.json();
  } catch {
    throw new Error(`The data bundle for ${accession} has a damaged manifest.json.`);
  }
  if (manifest.format_version !== BUNDLE_FORMAT_VERSION) {
    throw new Error(
      `This data bundle uses format ${manifest.format_version}; this version reads format ${BUNDLE_FORMAT_VERSION}.`,
    );
  }
  return manifest as Manifest;
}

// One request per dataset per page load, shared by every component that needs it. A GEO
// series' manifest comes from the series store; a failed one isn't kept, so Try again works.
const requests = new Map<string, Promise<Manifest>>();
seriesStore.onForget((accession) => requests.delete(accession));

function requestManifest(accession: string): Promise<Manifest> {
  let request = requests.get(accession);
  if (!request) {
    const started = isDownloaded(accession)
      ? seriesStore.open(accession).then((opened) => opened.manifest)
      : fetchManifest(accession);
    started.catch(() => {
      if (isDownloaded(accession) && requests.get(accession) === started) {
        requests.delete(accession);
      }
    });
    requests.set(accession, started);
    request = started;
  }
  return request;
}

/** The dataset's manifest once it has arrived, or why it could not be loaded. */
export function useManifest(accession: string): { manifest?: Manifest; error?: string } {
  const [state, setState] = useState<{ accession: string; manifest?: Manifest; error?: string }>({
    accession,
  });
  useEffect(() => {
    let active = true;
    requestManifest(accession).then(
      (manifest) => {
        if (active) setState({ accession, manifest });
      },
      (error: unknown) => {
        if (active)
          setState({ accession, error: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [accession]);
  // Never show one dataset's facts under another's name while the new one loads.
  return state.accession === accession ? state : {};
}
