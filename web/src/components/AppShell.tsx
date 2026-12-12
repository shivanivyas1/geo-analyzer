import { type ReactNode, useState } from "react";
import { type Route, toHash } from "../route";
import { STEPS, stepById } from "../steps/steps";
import { StepErrorBoundary } from "./StepErrorBoundary";
import { TopBar } from "./TopBar";

type StepRoute = Extract<Route, { kind: "step" }>;

/** The frame around every step: the top bar, the step list on the left, the step on the right.
 *  Below 768 px the step list folds behind a button. */
export function AppShell({ route, children }: { route: StepRoute; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const current = stepById(route.step);

  return (
    <>
      <TopBar accession={route.accession} />
      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="border-b border-slate-200 bg-white md:w-64 md:shrink-0 md:border-r md:border-b-0">
          <div className="md:sticky md:top-14 md:max-h-[calc(100vh-3.5rem)] md:overflow-y-auto">
            <button
              type="button"
              className="flex w-full items-center justify-between px-4 py-3 text-left font-medium text-slate-900 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 md:hidden"
              aria-expanded={menuOpen}
              aria-controls="step-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              Step {current.number} of {STEPS.length}: {current.title}
              <svg
                viewBox="0 0 20 20"
                aria-hidden="true"
                className={`size-5 text-slate-600 transition ${menuOpen ? "rotate-180" : ""}`}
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
              className={`${menuOpen ? "block" : "hidden"} px-3 pb-4 md:block md:py-6`}
            >
              <a
                href="#/"
                className="mb-4 inline-flex rounded-md px-3 py-1 text-sm text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                ← Change dataset
              </a>
              <nav aria-label="Steps">
                <ol className="space-y-1">
                  {STEPS.map((step) => {
                    const isCurrent = step.id === route.step;
                    return (
                      <li key={step.id}>
                        <a
                          href={toHash({ kind: "step", accession: route.accession, step: step.id })}
                          aria-current={isCurrent ? "page" : undefined}
                          onClick={() => setMenuOpen(false)}
                          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
                            isCurrent
                              ? "bg-blue-50 text-blue-800"
                              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                        >
                          <span
                            className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                              isCurrent
                                ? "bg-blue-600 text-white"
                                : "border border-slate-300 text-slate-600"
                            }`}
                          >
                            {step.number}
                          </span>{" "}
                          {step.title}
                        </a>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-8 sm:px-8 md:py-10 lg:px-12">
          {/* Keyed by step, so moving to another step clears an error. */}
          <StepErrorBoundary key={route.step} step={current}>
            {children}
          </StepErrorBoundary>
        </main>
      </div>
    </>
  );
}
