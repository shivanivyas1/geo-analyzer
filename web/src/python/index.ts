import { useSyncExternalStore } from "react";
import { PythonClient } from "./client";
import type { PythonState } from "./protocol";

/** The app's one Python worker. main.tsx starts it right after the first paint. */
export const python = new PythonClient(
  () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
);

const subscribe = (listener: () => void) => python.subscribe(listener);
const getSnapshot = () => python.snapshot;

export function usePythonStatus(): { state: PythonState; detail: string } {
  return useSyncExternalStore(subscribe, getSnapshot);
}
