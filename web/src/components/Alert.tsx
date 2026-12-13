import type { ReactNode } from "react";

/** A problem the reader should know about: an ink-only box with a warning sign. */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex max-w-3xl gap-3 rounded-r-ctl border-l-2 border-ink bg-side px-4 py-3 text-ink"
    >
      <svg viewBox="0 0 20 20" aria-hidden="true" className="mt-0.5 size-5 shrink-0">
        <path
          d="M10 3.2 17.4 16H2.6L10 3.2Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M10 8.2v3.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="10" cy="13.9" r="0.95" fill="currentColor" />
      </svg>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
