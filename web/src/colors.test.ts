import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  DOWN,
  GRID,
  INK,
  INK_2,
  INK_3,
  LEVEL_ORDER,
  LINE,
  LINE_STRONG,
  OK,
  ORDINAL_RAMP,
  OTHER_COLOR,
  SAME,
  SIDE,
  TRAIT_COLORS,
  traitScale,
  UP,
} from "./colors";

const CONSTANTS: Record<string, string> = {
  INK,
  INK_2,
  INK_3,
  LINE,
  LINE_STRONG,
  SIDE,
  GRID,
  OK,
  UP,
  DOWN,
  SAME,
};

test("chart colors match the CSS tokens", () => {
  const css = readFileSync(new URL("./index.css", import.meta.url), "utf8");
  const tokens = [...css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6});/g)];
  expect(tokens.map(([, name]) => name.toUpperCase().replace(/-/g, "_")).sort()).toEqual(
    Object.keys(CONSTANTS).sort(),
  );
  for (const [, name, value] of tokens) {
    const constant = name.toUpperCase().replace(/-/g, "_");
    expect(CONSTANTS[constant], `--color-${name}`).toBe(value.toUpperCase());
  }
});

describe("traitScale", () => {
  test("tissue takes the first two trait colors, normal first", () => {
    expect(traitScale("tissue", ["tumor", "normal"])).toEqual({
      kind: "levels",
      levels: [
        { value: "normal", color: "#B85C00" },
        { value: "tumor", color: "#008A7A" },
      ],
    });
  });
  test("smoking levels take the trait colors in their usual order", () => {
    const scale = traitScale("smoking", ["current", "never", "former", "never"]);
    expect(scale).toEqual({
      kind: "levels",
      levels: ["never", "former", "current"].map((value, i) => ({ value, color: TRAIT_COLORS[i] })),
    });
  });
  test("stage spreads its seven levels over the ordinal ramp", () => {
    expect(traitScale("stage", [...LEVEL_ORDER.stage].reverse())).toEqual({
      kind: "levels",
      levels: LEVEL_ORDER.stage.map((value, i) => ({ value, color: ORDINAL_RAMP[i] })),
    });
  });
  test("numbers give a range", () => {
    expect(traitScale("age", [45, 81, 60, null])).toMatchObject({
      kind: "range",
      min: 45,
      max: 81,
    });
  });
  test("a fourth level and missing values are gray", () => {
    const scale = traitScale("smoking", ["never", "former", "current", "occasional", null]);
    expect(scale.kind === "levels" && scale.levels.slice(3)).toEqual([
      { value: "occasional", color: OTHER_COLOR },
      { value: "unknown", color: OTHER_COLOR },
    ]);
  });
});
