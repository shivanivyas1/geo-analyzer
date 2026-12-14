import { hasNavigated } from "../route";
import { STEPS, type Step } from "../steps/steps";
import { LeftOutNote } from "./LeftOutNote";

/** Moves focus to a step's heading after a navigation, so keyboard and screen-reader users
 *  land on the new step. On the first page load focus stays where the browser put it. */
function focusAfterNavigation(heading: HTMLHeadingElement | null) {
  if (heading && hasNavigated()) heading.focus();
}

export function StepHeader({ step }: { step: Step }) {
  return (
    <header className="mb-6">
      <p className="text-[13px] text-ink-2">
        Step {step.number} of {STEPS.length}
      </p>
      {/* The key gives each step a new h1, so the ref runs again when the step changes. */}
      <h1
        key={step.id}
        ref={focusAfterNavigation}
        tabIndex={-1}
        className="mt-1 mb-1.5 font-serif text-[30px] leading-[1.12] font-semibold tracking-[-0.012em] text-ink focus:outline-none sm:text-[36px]"
      >
        {step.title}
      </h1>
      <p className="font-serif text-lg text-ink-2">{step.question}</p>
      <LeftOutNote />
    </header>
  );
}
