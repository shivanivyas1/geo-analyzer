import type { ReactNode } from "react";

/** The class for a table's <caption>: a legend above the table, as in a paper. */
export const TABLE_CAPTION = "legend-text caption-top pb-2.5 text-left";

/** A plot with its legend below, as in a paper: a bold title sentence, then a plain
 *  explanation for biologists. */
export function Figure({
  title,
  caption,
  children,
  testId,
}: {
  title: string;
  caption: ReactNode;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <figure data-testid={testId} className="m-0 min-w-0">
      {children}
      <figcaption className="legend-text mt-3 max-w-[68ch]">
        <b className="font-semibold">{title}</b> {caption}
      </figcaption>
    </figure>
  );
}
