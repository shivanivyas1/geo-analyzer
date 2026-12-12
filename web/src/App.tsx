import { useEffect } from "react";
import { AppShell } from "./components/AppShell";
import { NotFound } from "./components/NotFound";
import { StartPage } from "./components/StartPage";
import { TopBar } from "./components/TopBar";
import { type Route, useRoute } from "./route";
import { DataStep } from "./steps/DataStep";
import { StepPlaceholder } from "./steps/StepPlaceholder";
import { stepById } from "./steps/steps";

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
          {route.step === "data" ? (
            <DataStep accession={route.accession} />
          ) : (
            <StepPlaceholder step={stepById(route.step)} />
          )}
        </AppShell>
      )}
    </div>
  );
}
