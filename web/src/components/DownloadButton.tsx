/** A button that saves a file, with a download arrow. */
export function DownloadButton({
  label,
  onClick,
  className = "",
}: {
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-ctl border border-line-strong bg-white px-3 py-1.5 text-[14px] font-semibold text-ink hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink ${className}`}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0 text-ink-2">
        <path
          d="M8 2.5v7.5M4.75 7 8 10.25 11.25 7M3 13h10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {label}
    </button>
  );
}
