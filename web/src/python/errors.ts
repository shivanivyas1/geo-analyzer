/** The line of an error worth showing to a person. For a Python traceback that is its last
 *  line, without the error type: "ValueError: expression.f32 does not match ..." becomes
 *  "expression.f32 does not match ...". */
export function summarizePythonError(message: string): string {
  const lines = message
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const last = lines.at(-1);
  if (!last) return "Unknown error";
  const typed = /^[A-Za-z_][\w.]*: (.+)$/.exec(last);
  return typed ? typed[1] : last;
}
