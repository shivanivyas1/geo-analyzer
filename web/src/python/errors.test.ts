import { expect, test } from "vitest";
import { summarizePythonError } from "./errors";

test("keeps the last line of a Python traceback, without the error type", () => {
  const traceback =
    'Traceback (most recent call last):\n  File "<exec>", line 1, in <module>\n' +
    "ValueError: expression.f32 does not match manifest.json\n";
  expect(summarizePythonError(traceback)).toBe("expression.f32 does not match manifest.json");
});

test("leaves other messages as they are and never returns an empty one", () => {
  expect(summarizePythonError("Failed to fetch")).toBe("Failed to fetch");
  expect(summarizePythonError("  \n")).toBe("Unknown error");
});
