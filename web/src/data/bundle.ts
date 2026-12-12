import { useEffect, useState } from "react";
import { assetUrl } from "../assetUrl";

/** The bundle format this version reads (geo_analyzer.bundle.BUNDLE_FORMAT_VERSION). */
export const BUNDLE_FORMAT_VERSION = 2;

/** manifest.json of a data bundle, as geo_analyzer.export writes it. */
export interface Manifest {
  format_version: 2;
  accession: string;
  title: string;
  platform: string;
  pubmed_ids: string[];
  n_genes: number;
  n_samples: number;
  patients: number;
  complete_pairs: number;
  tissue_counts: Record<string, number>;
  files: Record<string, { bytes: number; sha256: string }>;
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

// One request per dataset per page load, shared by every component that needs it.
const requests = new Map<string, Promise<Manifest>>();

function requestManifest(accession: string): Promise<Manifest> {
  let request = requests.get(accession);
  if (!request) {
    request = fetchManifest(accession);
    requests.set(accession, request);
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
