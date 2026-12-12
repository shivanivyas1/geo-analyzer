import { lazy, Suspense, useEffect } from "react";
import { AppShell } from "./components/AppShell";
import { NotFound } from "./components/NotFound";
import { StartPage } from "./components/StartPage";
import { StepHeader } from "./components/StepHeader";
import { TopBar } from "./components/TopBar";
import { type Route, useRoute } from "./route";
import { DataStep } from "./steps/DataStep";
import { StepPlaceholder } from "./steps/StepPlaceholder";
import { type StepId, stepById } from "./steps/steps";

// ECharts downloads only when the Quality step opens.
const QualityStep = lazy(() =>
  import("./steps/QualityStep").then((module) => ({ default: module.QualityStep })),
);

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
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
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
  if (step === "quality") {
    return (
      <Suspense
        fallback={
          <>
            <StepHeader step={stepById("quality")} />
            <p className="text-slate-600">Loading this step…</p>
          </>
        }
      >
        <QualityStep accession={accession} />
      </Suspense>
    );
  }
  return <StepPlaceholder step={stepById(step)} />;
}
