import { usePythonStatus } from "../python";
import type { PythonState } from "../python/protocol";

const LOOK: Record<PythonState, { text: string; badge: string; dot: string }> = {
  loading: {
    text: "Python loading…",
    badge: "bg-slate-100 text-slate-700",
    dot: "bg-slate-500 animate-pulse",
  },
  ready: { text: "Python ready", badge: "bg-blue-50 text-blue-800", dot: "bg-blue-600" },
  working: {
    text: "Python working…",
    badge: "bg-blue-50 text-blue-800",
    dot: "bg-blue-600 animate-pulse",
  },
  error: { text: "Python unavailable", badge: "bg-amber-50 text-amber-900", dot: "bg-amber-600" },
};

/** Whether Python is loading, ready, working or unavailable. Hover for the detail. */
export function PythonStatus() {
  const { state, detail } = usePythonStatus();
  const look = LOOK[state];
  return (
    <span
      data-testid="python-status"
      role="status"
      title={detail}
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap ${look.badge}`}
    >
      <span aria-hidden="true" className={`size-2 rounded-full ${look.dot}`} />
      {look.text}
    </span>
  );
}
