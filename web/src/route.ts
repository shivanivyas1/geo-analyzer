import { useCallback, useMemo, useSyncExternalStore } from "react";
import { DEFAULT_SETTINGS, formatSettings, parseSettings, type Settings } from "./settings";
import { STEPS, type StepId } from "./steps/steps";

/** The only dataset in M2. M7 lets people open others. */
export const DEMO_ACCESSION = "GSE10072";

/** What the location hash points at: "#/", or "#/<accession>/<step>" with optional "?settings". */
export type Route =
  | { kind: "start" }
  | { kind: "step"; accession: string; step: StepId; settings: Settings }
  | { kind: "not-found" };

/** Where a link can go. Without settings, a step opens with the defaults. */
export type LinkTarget =
  | { kind: "start" }
  | { kind: "step"; accession: string; step: StepId; settings?: Settings };

const STEP_IDS: ReadonlySet<string> = new Set(STEPS.map((step) => step.id));

function isStepId(value: string): value is StepId {
  return STEP_IDS.has(value);
}

export function parseHash(hash: string): Route {
  // Settings after "?" belong to the step; they never change which page opens.
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const parts = path.split("/").filter((part) => part !== "");
  if (parts.length === 0) return { kind: "start" };

  const [accession, step = "data", ...extra] = parts;
  if (accession !== DEMO_ACCESSION || extra.length > 0 || !isStepId(step)) {
    return { kind: "not-found" };
  }
  return { kind: "step", accession, step, settings: parseSettings(query) };
}

export function toHash(target: LinkTarget): string {
  if (target.kind === "start") return "#/";
  const query = formatSettings(target.settings ?? DEFAULT_SETTINGS);
  return `#/${target.accession}/${target.step}${query ? `?${query}` : ""}`;
}

let navigated = false;

/** True once the user has moved since the page loaded (a link, Back or Forward). */
export function hasNavigated(): boolean {
  return navigated;
}

/** Sent when a setting changes the link in place, without moving to another page. */
const SETTINGS_EVENT = "geo-settings";

function subscribe(onChange: () => void): () => void {
  const onHashChange = () => {
    navigated = true;
    onChange();
  };
  window.addEventListener("hashchange", onHashChange);
  window.addEventListener(SETTINGS_EVENT, onChange);
  return () => {
    window.removeEventListener("hashchange", onHashChange);
    window.removeEventListener(SETTINGS_EVENT, onChange);
  };
}

/** The current route; it updates when the hash changes (links, Back, Forward, settings). */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return useMemo(() => parseHash(hash), [hash]);
}

/** The settings in the link, and a way to change some of them. A change replaces the link
 *  rather than adding a history entry, so Back still goes to the previous step. */
export function useSettings(): [Settings, (change: Partial<Settings>) => void] {
  const route = useRoute();
  const settings = route.kind === "step" ? route.settings : DEFAULT_SETTINGS;
  const change = useCallback((update: Partial<Settings>) => {
    const current = parseHash(window.location.hash);
    if (current.kind !== "step") return;
    const next = toHash({ ...current, settings: { ...current.settings, ...update } });
    if (next === window.location.hash) return;
    window.history.replaceState(window.history.state, "", next);
    window.dispatchEvent(new Event(SETTINGS_EVENT));
  }, []);
  return [settings, change];
}
