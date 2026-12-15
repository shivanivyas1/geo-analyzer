import { describe, expect, test } from "vitest";
import {
  addOut,
  DEFAULT_SETTINGS,
  FOLD_CHOICES,
  formatSettings,
  log2Cutoff,
  parseSettings,
  removeOut,
} from "./settings";

describe("settings in the link", () => {
  test("no settings means the defaults", () => {
    expect(parseSettings("")).toEqual(DEFAULT_SETTINGS);
  });
  test("every setting survives a round trip", () => {
    const query =
      "c=tumor-vs-normal-paired&method=moderated&fdr=0.01&fc=1.5&x=2&y=3&color=smoking&dir=up&gene=7157";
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
      groups: null,
      method: "moderated",
      out: [],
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
  test("a comparison of one's own goes into the link and back", () => {
    const groups = {
      trait: "sex",
      groupA: "female",
      groupB: "male",
      subset: { trait: "tissue", value: "tumor" },
      paired: false,
    };
    const query = formatSettings({ ...DEFAULT_SETTINGS, groups });
    expect(query).toBe("trait=sex&b=male&a=female&within=tissue%3Atumor");
    expect(parseSettings(query).groups).toEqual(groups);
  });
  test("paired=1 pairs by patient", () => {
    expect(parseSettings("trait=tissue&b=tumor&a=normal&paired=1").groups?.paired).toBe(true);
    expect(
      formatSettings({
        ...DEFAULT_SETTINGS,
        groups: { trait: "tissue", groupA: "normal", groupB: "tumor", subset: null, paired: true },
      }),
    ).toBe("trait=tissue&b=tumor&a=normal&paired=1");
  });
  test("the trait form wins over c", () => {
    const settings = parseSettings("c=tumor-vs-normal-paired&trait=sex&b=male&a=female");
    expect(settings.comparison).toBeNull();
    expect(settings.groups?.trait).toBe("sex");
  });
  test("a comparison missing a group is ignored", () => {
    expect(parseSettings("trait=sex&b=male").groups).toBeNull();
    expect(parseSettings("trait=sex&b=male&a=female&within=tumor").groups?.subset).toBeNull();
  });
  test("a series' own field names, with spaces and capitals, survive the link", () => {
    const settings = parseSettings("trait=Smoking+Status&b=current&a=never&color=Smoking+Status");
    expect(settings.groups).toMatchObject({
      trait: "Smoking Status",
      groupA: "never",
      groupB: "current",
    });
    expect(settings.color).toBe("Smoking Status");
    expect(parseSettings(formatSettings(settings))).toEqual(settings);
  });
  test("left-out samples are listed one by one, sorted and without repeats", () => {
    expect(parseSettings("out=GSM3&out=GSM1&out=GSM3").out).toEqual(["GSM1", "GSM3"]);
    expect(formatSettings({ ...DEFAULT_SETTINGS, out: ["GSM1", "GSM3"] })).toBe(
      "out=GSM1&out=GSM3",
    );
    expect(parseSettings("out=GSM1&out=%3Cb%3E").out).toEqual(["GSM1"]);
  });
  test("method=moderated picks the moderated t-test; Welch's, the default, isn't written", () => {
    expect(parseSettings("method=moderated").method).toBe("moderated");
    expect(parseSettings("method=student").method).toBe("welch");
    expect(formatSettings({ ...DEFAULT_SETTINGS, method: "welch" })).toBe("");
    expect(
      formatSettings({
        ...DEFAULT_SETTINGS,
        groups: { trait: "tissue", groupA: "normal", groupB: "tumor", subset: null, paired: true },
        method: "moderated",
        out: ["GSM2"],
      }),
    ).toBe("trait=tissue&b=tumor&a=normal&paired=1&method=moderated&out=GSM2");
  });
  test("the comparison comes first in the link, then the left-out samples, then the rest", () => {
    expect(
      formatSettings({
        ...DEFAULT_SETTINGS,
        groups: { trait: "sex", groupA: "female", groupB: "male", subset: null, paired: false },
        out: ["GSM2"],
        fold: 1.5,
      }),
    ).toBe("trait=sex&b=male&a=female&out=GSM2&fc=1.5");
  });
});

test("addOut and removeOut keep the list sorted and without repeats", () => {
  expect(addOut(["GSM2"], "GSM1")).toEqual(["GSM1", "GSM2"]);
  expect(addOut(["GSM1"], "GSM1")).toEqual(["GSM1"]);
  expect(removeOut(["GSM1", "GSM2"], "GSM1")).toEqual(["GSM2"]);
});

test("fold cutoffs carry their exact log2 values", () => {
  for (const { fold, log2 } of FOLD_CHOICES)
    expect(Math.abs(log2 - Math.log2(fold))).toBeLessThan(1e-15);
  expect(log2Cutoff(2)).toBe(1);
});
