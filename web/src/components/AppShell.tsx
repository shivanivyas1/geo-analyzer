import { lazy, type ReactNode, Suspense, useEffect, useState } from "react";
import { type Manifest, useManifest } from "../data/bundle";
import { knownOut, resolveComparison } from "../data/comparison";
import {
  comparisons,
  pickComparison,
  prefetchJson,
  storedPathways,
  useJson,
} from "../data/results";
import { useOpening } from "../data/series";
import type { Samples } from "../data/types";
import { python } from "../python";
import { prefetchPython } from "../python/results";
import { startSelfCheck } from "../python/selfCheck";
import { type Route, toHash } from "../route";
import { log2Cutoff, type Settings } from "../settings";
import { STEPS, stepById } from "../steps/steps";
import { loadGenePanel } from "./genePanelLoader";
import { SeriesGate } from "./SeriesGate";
import { StepErrorBoundary } from "./StepErrorBoundary";
import { TopBar } from "./TopBar";

type StepRoute = Extract<Route, { kind: "step" }>;

// The panel draws a chart, so its code comes with ECharts, apart from the steps' code. It
// starts loading a moment after a step opens (and when the gene search gets focus), so the
// panel opens at once.
const GenePanel = lazy(() => loadGenePanel().then((module) => ({ default: module.GenePanel })));
const PRELOAD_MS = 1_000;

const FOCUS = "focus-visible:outline-2 focus-visible:outline-ink";

/** Steps opened during this visit, as "accession/step". They get a check in the step list. */
const seen = new Set<string>();

/** The frame around every step: the top bar, the step list on the left, the step on the right.
 *  Below 768 px the step list folds behind a button. */
export function AppShell({ route, children }: { route: StepRoute; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const current = stepById(route.step);
  useEffect(() => {
    seen.add(`${route.accession}/${route.step}`);
  }, [route.accession, route.step]);
  useEffect(() => {
    // A failed download shows when a panel opens, where the step's error boundary explains it.
    const timer = window.setTimeout(() => loadGenePanel().catch(() => {}), PRELOAD_MS);
    return () => window.clearTimeout(timer);
  }, []);
  usePrefetch(route);
  useStartSelfCheck(route.accession);
  const opened = useOpening(route.accession).state === "open";

  return (
    <>
      <TopBar accession={route.accession} />
      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="border-b border-line bg-side md:w-[216px] md:shrink-0 md:border-r md:border-b-0 print:hidden">
          <div className="md:sticky md:top-15 md:max-h-[calc(100vh-3.75rem)] md:overflow-y-auto">
            <button
              type="button"
              className={`flex w-full items-center justify-between px-4 py-3 text-left font-semibold text-ink focus-visible:-outline-offset-2 md:hidden ${FOCUS}`}
              aria-expanded={menuOpen}
              aria-controls="step-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              Step {current.number} of {STEPS.length}: {current.title}
              <svg
                viewBox="0 0 20 20"
                aria-hidden="true"
                className={`size-5 text-ink-2 motion-safe:transition ${menuOpen ? "rotate-180" : ""}`}
              >
                <path
                  d="M5 8l5 5 5-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <div
              id="step-menu"
              className={`${menuOpen ? "block" : "hidden"} px-3 pb-4 md:block md:pt-5 md:pb-6`}
            >
              <a
                href="#/"
                className={`mb-2.5 inline-block rounded-ctl px-2.5 py-1.5 text-[13px] text-ink-2 hover:text-ink ${FOCUS}`}
              >
                Change dataset
              </a>
              <nav aria-label="Steps">
                <ol className="grid gap-0.5">
                  {STEPS.map((step) => {
                    const isCurrent = step.id === route.step;
                    const isDone = !isCurrent && seen.has(`${route.accession}/${step.id}`);
                    return (
                      <li key={step.id}>
                        <a
                          href={toHash({ ...route, step: step.id })}
                          aria-current={isCurrent ? "page" : undefined}
                          onClick={() => setMenuOpen(false)}
                          className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-[15px] ${FOCUS} ${
                            isCurrent
                              ? "font-[650] text-ink"
                              : `font-medium hover:bg-white hover:text-ink ${isDone ? "text-ink" : "text-ink-2"}`
                          }`}
                        >
                          <span
                            className={`grid size-6 shrink-0 place-items-center rounded-full border text-xs font-[650] ${
                              isCurrent
                                ? "border-ink bg-ink text-white"
                                : isDone
                                  ? "border-transparent text-ink-2"
                                  : "border-line-strong"
                            }`}
                          >
                            {isDone ? <Check /> : step.number}
                          </span>
                          {step.title}
                          {isDone && <span className="sr-only"> (done)</span>}
                        </a>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 pt-6 pb-12 sm:px-8 md:px-9 md:pt-7 print:p-0">
          {/* Keyed by step, so moving to another step clears an error. */}
          <StepErrorBoundary key={route.step} step={current}>
            <SeriesGate accession={route.accession}>{children}</SeriesGate>
            {/* Inside the boundary, so a panel that can't load after a deploy offers a reload. */}
            {route.settings.gene && opened && (
              <Suspense fallback={null}>
                <GenePanel
                  key={route.settings.gene}
                  accession={route.accession}
                  geneId={route.settings.gene}
                />
              </Suspense>
            )}
          </StepErrorBoundary>
        </main>
      </div>
    </>
  );
}

/** Once the manifest is in, starts downloading what the steps draw from, so each step opens
 *  with its results ready: the gene and sample tables, the stored quality and map results, and
 *  the comparison in the link (the default one when the link names none). When the link names
 *  groups or left-out samples, Python starts on the later steps' results too. */
function usePrefetch(route: StepRoute) {
  const { accession, settings } = route;
  const { manifest } = useManifest(accession);
  const samples = useJson<Samples>(accession, "samples.json");
  const plan = manifest && samples.data ? pythonPlan(manifest, settings, samples.data) : "[]";
  useEffect(() => {
    if (python.snapshot.state === "error") return;
    for (const [name, kwargs] of JSON.parse(plan) as [string, Record<string, unknown>][])
      prefetchPython(accession, name, kwargs);
  }, [accession, plan]);
  const comparisonId = settings.comparison;
  useEffect(() => {
    if (!manifest) return;
    const files = ["genes.json", "samples.json", "qc.json", "pca.json"];
    // A dataset with no stored comparisons still has its other steps.
    if (comparisons(manifest).length > 0) {
      const comparison = pickComparison(manifest, comparisonId);
      const pathways = manifest.results
        .filter((record) => record.function === "pathways" && record.id === comparison.id)
        .map((record) => record.file);
      files.push(comparison.file, ...pathways);
    }
    prefetchJson(manifest.accession, files);
  }, [manifest, comparisonId]);
}

/** What Python will be asked for by the later steps, in step order (sample map, Compare,
 *  Pathways), as JSON so an unchanged plan starts nothing new. "[]" when the link names no
 *  groups, left-out samples or moderated t-test. The arguments are written as each step
 *  writes them, so the step finds the answer waiting. */
function pythonPlan(manifest: Manifest, settings: Settings, samples: Samples): string {
  if (comparisons(manifest).length === 0) return "[]";
  const { groups, out, method } = settings;
  if (groups === null && out.length === 0 && method === "welch") return "[]";
  const resolved = resolveComparison(manifest, settings, samples);
  if (!resolved) return "[]";
  const calls: [string, Record<string, unknown>][] = [];
  const known = knownOut(settings.out, samples);
  if (known.length > 0) calls.push(["pca", { excluded: known }]);
  if (!resolved.stored) calls.push(["compare", { ...resolved.kwargs }]);
  const log2fc = log2Cutoff(settings.fold);
  const sets = resolved.stored
    ? storedPathways(manifest, resolved.stored.id, settings.fdr, log2fc)
    : null;
  if (!sets) calls.push(["pathways", { comparison: resolved.kwargs, fdr: settings.fdr, log2fc }]);
  return JSON.stringify(calls);
}

/** Starts Python's self-check for the dataset; it runs once per dataset. */
function useStartSelfCheck(accession: string) {
  const { manifest } = useManifest(accession);
  useEffect(() => {
    if (manifest) startSelfCheck(manifest);
  }, [manifest]);
}

function Check() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5">
      <path
        d="M3.5 8.5l3 3 6-7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
