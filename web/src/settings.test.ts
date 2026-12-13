import { describe, expect, test } from "vitest";
import {
  DEFAULT_SETTINGS,
  FOLD_CHOICES,
  formatSettings,
  log2Cutoff,
  parseSettings,
} from "./settings";

describe("settings in the link", () => {
  test("no settings means the defaults", () => {
    expect(parseSettings("")).toEqual(DEFAULT_SETTINGS);
  });
  test("every setting survives a round trip", () => {
    const query = "c=tumor-vs-normal-paired&fdr=0.01&fc=1.5&x=2&y=3&color=smoking&dir=up&gene=7157";
    expect(formatSettings(parseSettings(query))).toBe(query);
    expect(parseSettings(query)).toEqual({
      comparison: "tumor-vs-normal-paired",
      fdr: 0.01,
      fold: 1.5,
      pcX: 2,
      pcY: 3,
      color: "smoking",
      direction: "up",
      gene: "7157",
    });
  });
  test("only settings that differ from the defaults are written", () => {
    expect(formatSettings(DEFAULT_SETTINGS)).toBe("");
    expect(formatSettings({ ...DEFAULT_SETTINGS, fold: 1.5 })).toBe("fc=1.5");
  });
  test("values that aren't allowed fall back to the defaults", () => {
    expect(parseSettings("fdr=0.2&fc=7&x=0&y=11&dir=sideways&gene=TP53&c=Bad%20Id")).toEqual(
      DEFAULT_SETTINGS,
    );
  });
  test("the two map axes must differ", () => {
    expect(parseSettings("x=3&y=3")).toMatchObject({ pcX: 1, pcY: 2 });
  });
});

test("fold cutoffs carry their exact log2 values", () => {
  for (const { fold, log2 } of FOLD_CHOICES)
    expect(Math.abs(log2 - Math.log2(fold))).toBeLessThan(1e-15);
  expect(log2Cutoff(2)).toBe(1);
});
