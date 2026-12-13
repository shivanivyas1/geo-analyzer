/** Comma-separated text for spreadsheets, and saving text as a file. */

export type CsvField = string | number | boolean | null;

function field(value: CsvField): string {
  if (value === null) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** One line per row, each ending in "\n". A field holding a comma, quote or line break is
 *  quoted, with its quotes doubled; a missing value is an empty field. */
export function toCsv(header: string[], rows: CsvField[][]): string {
  return [header, ...rows].map((row) => `${row.map(field).join(",")}\n`).join("");
}

/** Hands text to the browser as a file download. */
export function downloadText(filename: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // The download has started by then; the browser can let the text go.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
