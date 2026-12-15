import { describe, expect, test } from "vitest";
import { DEFAULT_SETTINGS, type Groups, type Settings } from "../settings";
import {
  comparisonSlug,
  groupsForTrait,
  groupsOf,
  linkSettings,
  resolveComparison,
  unknownOutNote,
  withoutMethod,
} from "./comparison";
import { pickComparison } from "./results";
import { MANIFEST_FIXTURE as M, SAMPLES_FIXTURE as S } from "./samples.fixture";

const SMOKING_IN_TUMORS: Groups = {
  trait: "smoking",
  groupA: "never",
  groupB: "current",
  subset: { trait: "tissue", value: "tumor" },
  paired: false,
};
const SEX: Groups = { trait: "sex", groupA: "female", groupB: "male", subset: null, paired: false };

const settings = (changes: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...changes });
const DEFAULT_NOTE = ", so the default comparison is shown.";

describe("resolveComparison", () => {
  test("with nothing chosen, the default stored comparison is used without the samples", () => {
    const resolved = resolveComparison(M, DEFAULT_SETTINGS, undefined);
    expect(resolved?.stored?.id).toBe("tumor-vs-normal");
    expect(resolved?.slug).toBe("tumor-vs-normal");
    expect(resolved?.note).toBeNull();
  });

  test("choices that match a stored comparison use it", () => {
    const resolved = resolveComparison(M, settings({ groups: SMOKING_IN_TUMORS }), S);
    expect(resolved?.stored?.id).toBe("current-vs-never-tumors");
    expect(resolved?.note).toBeNull();
  });

  test("the moderated t-test is never stored, needs no samples, and is named in files", () => {
    const resolved = resolveComparison(M, settings({ method: "moderated" }), undefined);
    expect(resolved?.stored).toBeNull();
    expect(resolved?.kwargs).toMatchObject({ trait: "tissue", method: "moderated", excluded: [] });
    expect(resolved?.slug).toBe("tumor-vs-normal-moderated");
  });

  test("groups with the moderated t-test are recalculated too", () => {
    const chosen = settings({ groups: SMOKING_IN_TUMORS, method: "moderated", out: ["s1"] });
    const resolved = resolveComparison(M, chosen, S);
    expect(resolved?.stored).toBeNull();
    expect(resolved?.kwargs).toMatchObject({ method: "moderated", excluded: ["s1"] });
    expect(resolved?.slug).toBe("current-vs-never-tumors-moderated");
  });

  test("a left-out sample makes it a recalculation, named after the stored comparison", () => {
    const resolved = resolveComparison(M, settings({ out: ["s1"] }), S);
    expect(resolved?.stored).toBeNull();
    expect(resolved?.kwargs).toMatchObject({ trait: "tissue", excluded: ["s1"] });
    expect(resolved?.slug).toBe("tumor-vs-normal");
  });

  test("a stored comparison chosen by id keeps it when samples are left out", () => {
    const resolved = resolveComparison(
      M,
      settings({ comparison: "tumor-vs-normal-paired", out: ["s1"] }),
      S,
    );
    expect(resolved?.kwargs).toMatchObject({ paired: true, excluded: ["s1"] });
    expect(resolved?.slug).toBe("tumor-vs-normal-paired");
  });

  test("groups that no stored comparison has are recalculated", () => {
    const resolved = resolveComparison(M, settings({ groups: SEX }), S);
    expect(resolved?.stored).toBeNull();
    expect(resolved?.kwargs).toEqual({
      trait: "sex",
      group_a: "female",
      group_b: "male",
      subset: null,
      paired: false,
      excluded: [],
    });
    expect(resolved?.slug).toBe("male-vs-female");
  });

  test("an unknown group falls back to the default, with a note", () => {
    const groups = { ...SMOKING_IN_TUMORS, groupB: "sometimes" };
    const resolved = resolveComparison(M, settings({ groups }), S);
    expect(resolved?.stored?.id).toBe("tumor-vs-normal");
    expect(resolved?.note).toBe(
      `This link's comparison has no smoking group "sometimes"${DEFAULT_NOTE}`,
    );
  });

  test("a trait that holds numbers, the same group twice, or a subset on the compared trait fall back with a note", () => {
    const note = (groups: Groups) => resolveComparison(M, settings({ groups }), S)?.note;
    expect(note({ ...SEX, trait: "age", groupA: "55", groupB: "60" })).toBe(
      `This link compares by age, but only tissue, smoking, sex and stage can be compared${DEFAULT_NOTE}`,
    );
    expect(note({ ...SEX, groupA: "male" })).toBe(
      `This link's comparison names the sex group "male" twice${DEFAULT_NOTE}`,
    );
    expect(note({ ...SMOKING_IN_TUMORS, subset: { trait: "smoking", value: "never" } })).toBe(
      `This link's comparison keeps only some smoking samples while comparing by smoking${DEFAULT_NOTE}`,
    );
    expect(note({ ...SMOKING_IN_TUMORS, subset: { trait: "tissue", value: "blood" } })).toBe(
      `This link's comparison keeps only tissue "blood" samples, and there are none${DEFAULT_NOTE}`,
    );
  });

  test("pairing groups that fewer than 3 patients have samples in falls back with a note", () => {
    const resolved = resolveComparison(M, settings({ groups: { ...SEX, paired: true } }), S);
    expect(resolved?.stored?.id).toBe("tumor-vs-normal");
    expect(resolved?.note).toBe(
      `This link pairs samples by patient, but fewer than 3 patients have a sample in both male and female${DEFAULT_NOTE}`,
    );
  });

  test("pairs that only a subset or left-out samples thin out are left to Python's message", () => {
    // p1-p3 pair tumor with normal; among women only p1 does.
    const groups: Groups = {
      trait: "tissue",
      groupA: "normal",
      groupB: "tumor",
      subset: { trait: "sex", value: "female" },
      paired: true,
    };
    const resolved = resolveComparison(M, settings({ groups }), S);
    expect(resolved?.note).toBeNull();
    expect(resolved?.kwargs).toMatchObject({ paired: true, subset: { sex: "female" } });
  });

  test("unknown left-out samples are left out of the arguments", () => {
    const resolved = resolveComparison(M, settings({ out: ["GSM999", "s1"] }), S);
    expect(resolved?.kwargs.excluded).toEqual(["s1"]);
  });

  test("a link naming groups or left-out samples waits for the samples", () => {
    expect(resolveComparison(M, settings({ groups: SEX }), undefined)).toBeNull();
    expect(resolveComparison(M, settings({ out: ["s1"] }), undefined)).toBeNull();
  });
});

test("unknownOutNote says which left-out samples the dataset doesn't have", () => {
  expect(unknownOutNote("GSE10072", ["GSM999", "s1"], S)).toBe(
    "GSM999 isn't in GSE10072, so it wasn't left out.",
  );
  expect(unknownOutNote("GSE10072", ["GSM998", "GSM999"], S)).toBe(
    "GSM998 and GSM999 aren't in GSE10072, so they weren't left out.",
  );
  expect(unknownOutNote("GSE10072", ["s1"], S)).toBeNull();
});

test("linkSettings writes c for a stored comparison and groups otherwise", () => {
  const paired = { ...groupsOf(pickComparison(M, null).kwargs), paired: true };
  expect(linkSettings(M, paired)).toEqual({ comparison: "tumor-vs-normal-paired", groups: null });
  expect(linkSettings(M, { ...paired, paired: false })).toEqual({ comparison: null, groups: null });
  expect(linkSettings(M, SEX)).toEqual({ comparison: null, groups: SEX });
});

test("groupsForTrait starts from a stored comparison when there is one", () => {
  expect(groupsForTrait(M, S, "smoking")).toEqual(SMOKING_IN_TUMORS);
  expect(groupsForTrait(M, S, "sex")).toEqual(SEX);
  expect(groupsForTrait(M, S, "stage")).toMatchObject({ groupA: "IA", groupB: "IB" });
});

test("comparisonSlug names a comparison for files", () => {
  const kwargs = {
    trait: "sex",
    group_a: "female",
    group_b: "male",
    subset: { tissue: "tumor" },
    paired: false,
    excluded: [],
  };
  expect(comparisonSlug(kwargs)).toBe("male-vs-female-tumor");
  expect(
    comparisonSlug({
      ...kwargs,
      trait: "stage",
      group_a: "IA",
      group_b: "IIIA",
      subset: null,
      paired: true,
    }),
  ).toBe("IIIA-vs-IA-paired");
  expect(
    comparisonSlug({
      ...kwargs,
      trait: "smoking",
      group_a: "never",
      group_b: "ex smoker",
      subset: null,
    }),
  ).toBe("ex-smoker-vs-never");
});

test("withoutMethod leaves the groups, for results that don't depend on the test", () => {
  const kwargs = pickComparison(M, null).kwargs;
  expect(withoutMethod({ ...kwargs, method: "moderated" })).toEqual(kwargs);
});
