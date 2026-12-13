/** A sentence that holds inline choices, such as "Plot [PC1] against [PC2]". */
export const SENTENCE = "max-w-[76ch] font-serif text-[16.5px] leading-[2] text-ink";

/** A choice inside a sentence: bold, underlined in ink, with a small chevron.
 *  A native select, so keyboards, screen readers and phones handle it as usual. */
export function InlineSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  testId?: string;
}) {
  return (
    <span className="relative inline-flex items-baseline">
      <select
        aria-label={label}
        data-testid={testId}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className="cursor-pointer appearance-none rounded-none border-0 border-b-[1.5px] border-ink bg-transparent py-0 pr-4 pl-px font-sans text-[15.5px] leading-[1.3] font-[650] text-ink [field-sizing:content] focus-visible:rounded-ctl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <svg
        viewBox="0 0 12 12"
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-0.5 size-3 -translate-y-1/2 text-ink-2"
      >
        <path
          d="M3 4.5l3 3 3-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
