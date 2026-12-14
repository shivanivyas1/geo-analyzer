/** Shared classes for the controls added with recalculation. */
export const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/** An outlined button that fills with ink on hover. */
export const BUTTON = `rounded-ctl border-[1.5px] border-ink bg-white px-3 py-1.5 text-sm font-semibold text-ink hover:bg-ink hover:text-white disabled:cursor-not-allowed disabled:border-ink-3 disabled:text-ink-3 disabled:hover:bg-white ${FOCUS}`;
