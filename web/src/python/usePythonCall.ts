import { useEffect, useState } from "react";
import { python } from ".";
import { pythonResults } from "./results";

export type PythonCall<T> =
  | { status: "idle" }
  | { status: "waiting" }
  | { status: "ready"; value: T }
  | { status: "error"; message: string; pythonDown: boolean };

const IDLE = { status: "idle" } as const;
const WAITING = { status: "waiting" } as const;

/** Asks Python to run one of geo_analyzer.analyses.FUNCTIONS on the dataset. Null kwargs means
 *  nothing to ask yet. A new call replaces the last one; an answer that arrives late is dropped.
 *  Answers are kept for the visit (pythonResults), so a question asked before answers at once. */
export function usePythonCall<T>(
  accession: string,
  name: string,
  kwargs: Record<string, unknown> | null,
): PythonCall<T> {
  const args = kwargs === null ? null : JSON.stringify(kwargs);
  const key = args === null ? null : `${accession}|${name}|${args}`;
  const [state, setState] = useState<{ key: string | null; value: PythonCall<T> }>({
    key: null,
    value: IDLE,
  });

  useEffect(() => {
    if (args === null) return;
    let active = true;
    const key = `${accession}|${name}|${args}`;
    pythonResults.get<T>(accession, name, JSON.parse(args)).then(
      (value) => {
        if (active) setState({ key, value: { status: "ready", value } });
      },
      (error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        const pythonDown = python.snapshot.state === "error";
        setState({ key, value: { status: "error", message, pythonDown } });
      },
    );
    return () => {
      active = false;
    };
  }, [accession, name, args]);

  if (key === null || args === null) return IDLE;
  if (state.key === key) return state.value;
  const value = pythonResults.finished<T>(accession, name, JSON.parse(args));
  return value === undefined ? WAITING : { status: "ready", value };
}
