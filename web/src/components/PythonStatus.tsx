import { usePythonStatus } from "../python";
import type { PythonState } from "../python/protocol";

const RING = "border-[1.5px] border-ink-3";

const LOOK: Record<PythonState, { text: string; dot: string }> = {
  loading: { text: "Python loading…", dot: RING },
  ready: { text: "Python ready", dot: "bg-ok" },
  working: { text: "Python working…", dot: "bg-ok motion-safe:animate-pulse" },
  error: { text: "Python unavailable", dot: RING },
};

/** Whether Python is loading, ready, working or unavailable. Hover for the detail. On phones
 *  only the dot shows, to leave the top bar room for the gene search. */
export function PythonStatus() {
  const { state, detail } = usePythonStatus();
  const look = LOOK[state];
  return (
    <span
      data-testid="python-status"
      role="status"
      title={detail}
      className="inline-flex items-center gap-2 text-[13px] whitespace-nowrap text-ink-2"
    >
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${look.dot}`} />
      <span className="max-sm:sr-only">{look.text}</span>
    </span>
  );
}
