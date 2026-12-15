import { useSyncExternalStore } from "react";
import type { Manifest } from "../data/bundle";
import { comparisons, loadJson, pickComparison } from "../data/results";
import { formatCount } from "../format";
import { python } from ".";
import type { PythonState } from "./protocol";

/** Does the browser's Python reproduce the pipeline? Once per dataset, Python recomputes the
 *  default comparison and compares every value with the stored result (PRD §6). */
export type SelfCheck =
  | { state: "idle" }
  | { state: "running" }
  | { state: "passed"; comparison: string; genes: number }
  | { state: "failed"; comparison: string; differences: string[] }
  | { state: "error"; message: string };

interface Answer {
  comparison: string;
  genes: number;
  differences: string[];
}

let current: SelfCheck = { state: "idle" };
let checked: string | null = null;
const listeners = new Set<() => void>();

function set(next: SelfCheck): void {
  current = next;
  for (const listener of listeners) listener();
}

/** Starts the self-check for this dataset, unless it has already run. */
export function startSelfCheck(manifest: Manifest): void {
  const { accession } = manifest;
  if (checked === accession) return;
  checked = accession;
  // Only a bundle made by the pipeline has stored results to check the browser against.
  if (manifest.origin !== "build" || comparisons(manifest).length === 0) {
    set({ state: "idle" });
    return;
  }
  const { file } = pickComparison(manifest, null);
  set({ state: "running" });
  const run = async () => {
    const [stored] = await Promise.all([loadJson(accession, file), python.loadBundle(accession)]);
    // Not through the answer cache: its keys are the arguments, and this one is a whole result.
    return python.call<Answer>(accession, "self_check", { stored });
  };
  run().then(
    ({ comparison, genes, differences }) => {
      if (checked !== accession) return;
      set(
        differences.length === 0
          ? { state: "passed", comparison, genes }
          : { state: "failed", comparison, differences },
      );
    },
    (error: unknown) => {
      if (checked !== accession) return;
      set({ state: "error", message: error instanceof Error ? error.message : String(error) });
    },
  );
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useSelfCheck(): SelfCheck {
  return useSyncExternalStore(subscribe, () => current);
}

/** The top bar's words for Python's state and the self-check, and what hovering shows. */
export function statusText(state: PythonState, check: SelfCheck): { text: string; title?: string } {
  if (state === "loading") return { text: "Python loading…" };
  if (state === "error") return { text: "Python unavailable" };
  if (state === "working") return { text: "Python working…" };
  switch (check.state) {
    case "passed":
      return {
        text: "✓ Browser matches pipeline",
        title: `Python in this browser recomputed the ${check.comparison} comparison for all ${formatCount(check.genes)} genes, and every value matched the stored result within a relative difference of 1e-6.`,
      };
    case "failed":
      return {
        text: "Browser doesn't match pipeline",
        title: `Python in this browser recomputed the ${check.comparison} comparison, and some values differ from the stored result (this browser vs stored):\n${check.differences.slice(0, 5).join("\n")}`,
      };
    case "error":
      return { text: "Python ready", title: `The self-check couldn't run: ${check.message}` };
    default:
      return { text: "Python ready" };
  }
}
