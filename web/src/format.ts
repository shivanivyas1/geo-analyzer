/** How numbers are written everywhere in the app. A missing value shows "—"; negatives use
 *  a true minus sign. */

const MINUS = "−";
const MISSING = "—";
const SUPERSCRIPT: Record<string, string> = {
  "-": "⁻",
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};

const missing = (x: number | null): x is null => x === null || Number.isNaN(x);

/** 12502 → "12,502". */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

/** A p-value or FDR: three significant digits, and "1.78 × 10⁻³⁷" below 0.001. */
export function formatP(p: number | null): string {
  if (missing(p)) return MISSING;
  if (p === 0) return "0";
  if (p >= 0.001) return p.toPrecision(3);
  const [mantissa, exponent] = p.toExponential(2).split("e");
  const power = [...String(Number(exponent))].map((character) => SUPERSCRIPT[character]).join("");
  return `${mantissa} × 10${power}`;
}

/** "+4.36" or "−0.35"; a value that rounds to zero has no sign. */
export function formatSigned(x: number | null, digits = 2): string {
  if (missing(x)) return MISSING;
  const text = Math.abs(x).toFixed(digits);
  if (Number(text) === 0) return text;
  return `${x > 0 ? "+" : MINUS}${text}`;
}

/** "−1.20"; a value that rounds to zero has no sign. */
export function formatFixed(x: number | null, digits = 2): string {
  if (missing(x)) return MISSING;
  const text = Math.abs(x).toFixed(digits);
  return x < 0 && Number(text) !== 0 ? `${MINUS}${text}` : text;
}

/** 0.2729 → "27.3%". */
export function formatPercent(fraction: number | null): string {
  if (missing(fraction)) return MISSING;
  return `${(fraction * 100).toFixed(1)}%`;
}

/** "a, b and c" */
export function listText(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
