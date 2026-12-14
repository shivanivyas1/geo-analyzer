import { expect, test } from "vitest";
import { formatCount, formatFixed, formatP, formatPercent, formatSigned, listText } from "./format";

test.each([
  [0.687352027556015, "0.687"],
  [0.001969546523257056, "0.00197"],
  [0.001, "0.00100"],
  [0.000999, "9.99 × 10⁻⁴"],
  [1.7825336487684016e-37, "1.78 × 10⁻³⁷"],
  [1.6893955387239432e-17, "1.69 × 10⁻¹⁷"],
  [0, "0"],
  [null, "—"],
])("formatP(%s) is %s", (p, expected) => {
  expect(formatP(p)).toBe(expected);
});

test("signed values use a true minus sign, and a value that rounds to zero has no sign", () => {
  expect(formatSigned(4.364415191916158)).toBe("+4.36");
  expect(formatSigned(-0.35017584210797814)).toBe("−0.35");
  expect(formatSigned(-0.001)).toBe("0.00");
  expect(formatSigned(null)).toBe("—");
});

test("fixed values, percentages and counts", () => {
  expect(formatFixed(-1.2)).toBe("−1.20");
  expect(formatFixed(null)).toBe("—");
  expect(formatPercent(0.2729)).toBe("27.3%");
  expect(formatCount(12502)).toBe("12,502");
});

test("listText joins words with commas and a final and", () => {
  expect(listText([])).toBe("");
  expect(listText(["a"])).toBe("a");
  expect(listText(["a", "b"])).toBe("a and b");
  expect(listText(["a", "b", "c"])).toBe("a, b and c");
});
