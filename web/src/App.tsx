import { type ComponentType, type LazyExoticComponent, lazy, Suspense, useEffect } from "react";
import { AppShell } from "./components/AppShell";
import { NotFound } from "./components/NotFound";
import { StartPage } from "./components/StartPage";
import { StepHeader } from "./components/StepHeader";
import { TopBar } from "./components/TopBar";
import { type Route, useRoute } from "./route";
import { DataStep } from "./steps/DataStep";
import { StepPlaceholder } from "./steps/StepPlaceholder";
import { type StepId, stepById } from "./steps/steps";

type StepComponent = ComponentType<{ accession: string }>;

// The steps with charts download when they first open, so ECharts never slows the first screen.
const LAZY_STEPS: Partial<Record<StepId, LazyExoticComponent<StepComponent>>> = {
  quality: lazy(() =>
    import("./steps/QualityStep").then((module) => ({ default: module.QualityStep })),
  ),
  "sample-map": lazy(() =>
    import("./steps/SampleMapStep").then((module) => ({ default: module.SampleMapStep })),
  ),
  compare: lazy(() =>
    import("./steps/CompareStep").then((module) => ({ default: module.CompareStep })),
  ),
  pathways: lazy(() =>
    import("./steps/PathwaysStep").then((module) => ({ default: module.PathwaysStep })),
  ),
};

function pageTitle(route: Route): string {
  if (route.kind !== "step") return "GEO Analyzer";
  return `${stepById(route.step).title} · ${route.accession} · GEO Analyzer`;
}

export function App() {
  const route = useRoute();
  const title = pageTitle(route);
  useEffect(() => {
    document.title = title;
  }, [title]);

  return (
    <div className="flex min-h-screen flex-col bg-white text-ink">
      {route.kind === "start" && (
        <>
          <TopBar />
          <StartPage />
        </>
      )}
      {route.kind === "not-found" && <NotFound />}
      {route.kind === "step" && (
        <AppShell route={route}>
          <StepPage accession={route.accession} step={route.step} />
        </AppShell>
      )}
    </div>
  );
}

function StepPage({ accession, step }: { accession: string; step: StepId }) {
  if (step === "data") return <DataStep accession={accession} />;
  const LazyStep = LAZY_STEPS[step];
  if (!LazyStep) return <StepPlaceholder step={stepById(step)} />;
  return (
    <Suspense
      fallback={
        <>
          <StepHeader step={stepById(step)} />
          <p className="text-ink-2">Loading this step…</p>
        </>
      }
    >
      <LazyStep accession={accession} />
    </Suspense>
  );
}
