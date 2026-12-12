import { useMemo, useSyncExternalStore } from "react";
import { STEPS, type StepId } from "./steps/steps";

/** The only dataset in M2. M7 lets people open others. */
export const DEMO_ACCESSION = "GSE10072";

/** What the location hash points at: "#/", or "#/<accession>/<step>" with optional "?settings". */
export type Route =
  | { kind: "start" }
  | { kind: "step"; accession: string; step: StepId }
  | { kind: "not-found" };

const STEP_IDS: ReadonlySet<string> = new Set(STEPS.map((step) => step.id));

function isStepId(value: string): value is StepId {
  return STEP_IDS.has(value);
}

export function parseHash(hash: string): Route {
  // Settings after "?" belong to the step; they never change which page opens.
  const [path] = hash.replace(/^#/, "").split("?");
  const parts = path.split("/").filter((part) => part !== "");
  if (parts.length === 0) return { kind: "start" };

  const [accession, step = "data", ...extra] = parts;
  if (accession !== DEMO_ACCESSION || extra.length > 0 || !isStepId(step)) {
    return { kind: "not-found" };
  }
  return { kind: "step", accession, step };
}

export function toHash(route: Exclude<Route, { kind: "not-found" }>): string {
  return route.kind === "start" ? "#/" : `#/${route.accession}/${route.step}`;
}

let navigated = false;

/** True once the user has moved since the page loaded (a link, Back or Forward). */
export function hasNavigated(): boolean {
  return navigated;
}

function subscribe(onChange: () => void): () => void {
  const listener = () => {
    navigated = true;
    onChange();
  };
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

/** The current route; it updates when the hash changes (links, Back, Forward). */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return useMemo(() => parseHash(hash), [hash]);
}
