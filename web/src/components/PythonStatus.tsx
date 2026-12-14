import { usePythonStatus } from "../python";
import type { PythonState } from "../python/protocol";
import { type SelfCheck, statusText, useSelfCheck } from "../python/selfCheck";

const RING = "border-[1.5px] border-ink-3";

function dot(state: PythonState, check: SelfCheck): string {
  if (state === "working") return "bg-ok motion-safe:animate-pulse";
  if (state === "ready" && check.state !== "failed") return "bg-ok";
  return RING;
}

/** Whether Python is loading, ready, working or unavailable, and whether its self-check matched
 *  the pipeline. Hover for the detail. On phones only the dot shows, to leave the top bar room
 *  for the gene search. */
export function PythonStatus() {
  const { state, detail } = usePythonStatus();
  const check = useSelfCheck();
  const { text, title } = statusText(state, check);
  return (
    <span
      data-testid="python-status"
      role="status"
      title={title ?? detail}
      className="inline-flex items-center gap-2 text-[13px] whitespace-nowrap text-ink-2"
    >
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot(state, check)}`} />
      <span className="max-sm:sr-only">{text}</span>
    </span>
  );
}
