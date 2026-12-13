import { expect, test } from "vitest";
import { toCsv } from "./csv";

test("toCsv quotes fields with commas or quotes and leaves a missing value empty", () => {
  expect(
    toCsv(
      ["a", "b"],
      [
        ["x,y", 'say "hi"'],
        [null, 0.30000000000000004],
      ],
    ),
  ).toBe('a,b\n"x,y","say ""hi"""\n,0.30000000000000004\n');
});

test("toCsv quotes a field that spans lines", () => {
  expect(toCsv(["a", "b"], [["two\nlines", true]])).toBe('a,b\n"two\nlines",true\n');
});
