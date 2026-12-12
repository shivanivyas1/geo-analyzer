import { StepHeader } from "../components/StepHeader";
import type { Step } from "./steps";

/** Stands in for a step that a later milestone builds. */
export function StepPlaceholder({ step }: { step: Step }) {
  return (
    <>
      <StepHeader step={step} />
      <p className="max-w-3xl rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">
        Coming soon. This step will show: {step.shows}.
      </p>
    </>
  );
}
