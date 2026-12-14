import { usePythonCall } from "../python/usePythonCall";
import { useJson } from "./results";

export interface PythonRequest {
  name: string;
  kwargs: Record<string, unknown>;
}

export interface ResultState<T> {
  data?: T;
  error?: string;
  /** The error is that Python couldn't load, so only stored results can be shown. */
  pythonDown: boolean;
  waiting: boolean;
}

/** A stored result file when there is one; otherwise Python's answer to `call`. */
export function useResult<T>(
  accession: string,
  stored: string | null,
  call: PythonRequest | null,
): ResultState<T> {
  const file = useJson<T>(accession, stored);
  const answer = usePythonCall<T>(
    accession,
    call?.name ?? "",
    stored === null && call !== null ? call.kwargs : null,
  );
  if (stored !== null)
    return { ...file, pythonDown: false, waiting: file.data === undefined && !file.error };
  switch (answer.status) {
    case "ready":
      return { data: answer.value, pythonDown: false, waiting: false };
    case "error":
      return { error: answer.message, pythonDown: answer.pythonDown, waiting: false };
    case "waiting":
      return { pythonDown: false, waiting: true };
    default:
      return { pythonDown: false, waiting: false };
  }
}
