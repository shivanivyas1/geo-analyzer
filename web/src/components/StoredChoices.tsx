import type { Manifest } from "../data/bundle";
import { comparisons, pickComparison } from "../data/results";
import { usePythonStatus } from "../python";
import type { Settings } from "../settings";
import { comparisonLabel } from "../steps/compare";
import { Alert } from "./Alert";
import { BUTTON } from "./controls";

/** When Python can't load, a choice it would have to calculate can't be shown: say so, and
 *  offer the stored comparisons, which need no Python (Welch's t-test, nothing left out). */
export function StoredChoices({
  manifest,
  message,
  change,
}: {
  manifest: Manifest;
  message: string;
  change: (update: Partial<Settings>) => void;
}) {
  const python = usePythonStatus();
  const defaultId = pickComparison(manifest, null).id;
  return (
    <Alert>
      <p>{message}</p>
      {python.detail && <p className="mt-1 text-ink-2">{python.detail}</p>}
      <p className="mt-3">These are stored, so they show without Python:</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {comparisons(manifest).map(({ id, kwargs }) => (
          <button
            key={id}
            type="button"
            className={BUTTON}
            onClick={() =>
              change({
                comparison: id === defaultId ? null : id,
                groups: null,
                out: [],
                method: "welch",
              })
            }
          >
            {comparisonLabel(kwargs)}
          </button>
        ))}
      </div>
    </Alert>
  );
}
