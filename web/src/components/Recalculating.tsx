import { usePythonStatus } from "../python";

/** "Python is recalculating …", and while Python is still loading, how far it has got. */
export function Recalculating({ what }: { what: string }) {
  const python = usePythonStatus();
  return (
    <p role="status" className="flex items-start gap-2.5 text-ink-2">
      <span
        aria-hidden="true"
        className="mt-2 size-2 shrink-0 rounded-full bg-ink-3 motion-safe:animate-pulse"
      />
      <span>
        Python is recalculating {what}…
        {python.state === "loading" && (
          <span className="block text-[14px]">
            Waiting for Python: {python.detail || "starting…"}
          </span>
        )}
      </span>
    </p>
  );
}
