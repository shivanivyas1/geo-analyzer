import { hasNavigated } from "../route";
import { STEPS, type Step } from "../steps/steps";

/** Moves focus to a step's heading after a navigation, so keyboard and screen-reader users
 *  land on the new step. On the first page load focus stays where the browser put it. */
function focusAfterNavigation(heading: HTMLHeadingElement | null) {
  if (heading && hasNavigated()) heading.focus();
}

export function StepHeader({ step }: { step: Step }) {
  return (
    <header className="mb-8">
      <p className="text-sm font-medium text-blue-700">
        Step {step.number} of {STEPS.length}
      </p>
      {/* The key gives each step a new h1, so the ref runs again when the step changes. */}
      <h1
        key={step.id}
        ref={focusAfterNavigation}
        tabIndex={-1}
        className="mt-1 text-3xl font-semibold tracking-tight text-slate-900 focus:outline-none"
      >
        {step.title}
      </h1>
      <p className="mt-2 text-lg text-slate-600">{step.question}</p>
    </header>
  );
}
