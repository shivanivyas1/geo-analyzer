import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { DOWN, GRID, INK, INK_2, INK_3, LINE, LINE_STRONG, OK, SAME, SIDE, UP } from "./colors";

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
