import { useEffect, useState } from "react";
import { python } from ".";
import type { BundleInfo } from "./protocol";

/** geo_analyzer.qc.sample_quartiles, one entry per sample, in bundle order. */
export type SampleQuartiles = { sample_id: string[] } & Record<
  "min" | "q1" | "median" | "q3" | "max",
  (number | null)[]
>;

export type SampleQuartilesState =
  | { status: "loading" }
  | { status: "ready"; result: SampleQuartiles; info: BundleInfo }
  | { status: "error"; message: string };

const LOADING: SampleQuartilesState = { status: "loading" };

/** Loads the dataset into Python, then asks Python for each sample's quartiles. */
export function useSampleQuartiles(accession: string): SampleQuartilesState {
  const [state, setState] = useState<{ accession: string; value: SampleQuartilesState }>({
    accession,
    value: LOADING,
  });

  useEffect(() => {
    let active = true; // results that arrive after unmount are ignored
    const calculate = async () => {
      try {
        const info = await python.loadBundle(accession);
        const result = await python.call<SampleQuartiles>("sample_quartiles");
        if (active) setState({ accession, value: { status: "ready", result, info } });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (active) setState({ accession, value: { status: "error", message } });
      }
    };
    void calculate();
    return () => {
      active = false;
    };
  }, [accession]);

  return state.accession === accession ? state.value : LOADING;
}
