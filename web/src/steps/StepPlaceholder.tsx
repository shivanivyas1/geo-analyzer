import { StepHeader } from "../components/StepHeader";
import type { Step } from "./steps";

/** Stands in for a step that a later milestone builds. */
export function StepPlaceholder({ step }: { step: Step }) {
  return (
    <>
      <StepHeader step={step} />
      <p className="max-w-3xl rounded-ctl border border-dashed border-line-strong p-5 text-ink-2">
        Coming soon. This step will show: {step.shows}.
      </p>
    </>
  );
}
