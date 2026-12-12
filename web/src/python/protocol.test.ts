import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { PYODIDE_VERSION } from "./protocol";

test("the worker loads the Pyodide version whose types we compile against", () => {
  const installed = JSON.parse(readFileSync("node_modules/pyodide/package.json", "utf8")).version;
  expect(PYODIDE_VERSION).toBe(installed);
});
