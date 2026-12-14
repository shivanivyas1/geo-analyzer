import { expect, test } from "vitest";
import { type SelfCheck, statusText } from "./selfCheck";

const PASSED: SelfCheck = { state: "passed", comparison: "tumor-vs-normal", genes: 12502 };

test("statusText says what Python and the self-check found", () => {
  expect(statusText("loading", { state: "idle" }).text).toBe("Python loading…");
  expect(statusText("error", PASSED).text).toBe("Python unavailable");
  expect(statusText("working", PASSED).text).toBe("Python working…");
  expect(statusText("ready", { state: "idle" }).text).toBe("Python ready");
  expect(statusText("ready", { state: "running" }).text).toBe("Python ready");

  const passed = statusText("ready", PASSED);
  expect(passed.text).toBe("✓ Browser matches pipeline");
  expect(passed.title).toContain("tumor-vs-normal");
  expect(passed.title).toContain("12,502 genes");

  const failed = statusText("ready", {
    state: "failed",
    comparison: "tumor-vs-normal",
    differences: ["log2fc[3]: 1.2 vs 1.7", "t[3]: 2.0 vs 3.0"],
  });
  expect(failed.text).toBe("Browser doesn't match pipeline");
  expect(failed.title).toContain("log2fc[3]: 1.2 vs 1.7\nt[3]: 2.0 vs 3.0");

  const broken = statusText("ready", {
    state: "error",
    message: "Couldn't load compare.tumor-vs-normal.json (HTTP 404).",
  });
  expect(broken.text).toBe("Python ready");
  expect(broken.title).toContain("HTTP 404");
});
