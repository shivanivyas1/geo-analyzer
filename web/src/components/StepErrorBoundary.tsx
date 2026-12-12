import { Component, type ReactNode } from "react";
import type { Step } from "../steps/steps";
import { StepHeader } from "./StepHeader";

type Props = { step: Step; children: ReactNode };
type State = { failed: boolean };

/** Catches an error while a step loads or draws, so the top bar and the step list stay usable
 *  instead of the whole page going blank. The usual cause is a tab left open across a deploy:
 *  it asks for code files that the new deploy no longer has, and a reload fixes it. */
export class StepErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <>
        <StepHeader step={this.props.step} />
        <div
          role="alert"
          className="max-w-3xl rounded-xl border border-red-200 bg-red-50 p-6 text-red-900"
        >
          <p className="font-medium">This step couldn't load.</p>
          <p className="mt-1">
            The site may have been updated since you opened it. Reloading the page gets the latest
            version.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
          >
            Reload the page
          </button>
        </div>
      </>
    );
  }
}
