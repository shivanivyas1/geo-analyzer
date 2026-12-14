import { describe, expect, test } from "vitest";
import { filterRows, pageOf, sortRows } from "./table";

const same = <T>(x: T) => x;

describe("sortRows", () => {
  test("numbers sort by value and missing values go last both ways", () => {
    expect(sortRows([10, 9, null, 1], same, "ascending")).toEqual([1, 9, 10, null]);
    expect(sortRows([10, 9, null, 1], same, "descending")).toEqual([10, 9, 1, null]);
  });
  test("text with numbers sorts naturally", () => {
    expect(sortRows(["GT10", "GT9"], same, "ascending")).toEqual(["GT9", "GT10"]);
  });
  test("tumor stages sort in order", () => {
    expect(sortRows(["IV", "IA", "IIIB", "IIA"], same, "ascending")).toEqual([
      "IA",
      "IIA",
      "IIIB",
      "IV",
    ]);
  });
  test("rows with equal keys keep their order", () => {
    const rows = [
      { key: 1, name: "a" },
      { key: 0, name: "b" },
      { key: 1, name: "c" },
      { key: 0, name: "d" },
    ];
    const names = (sorted: typeof rows) => sorted.map((row) => row.name);
    expect(names(sortRows(rows, (row) => row.key, "ascending"))).toEqual(["b", "d", "a", "c"]);
    expect(names(sortRows(rows, (row) => row.key, "descending"))).toEqual(["a", "c", "b", "d"]);
  });
});

test("filterRows keeps rows that contain every word, ignoring case", () => {
  const rows = ["tumor never", "normal never", "tumor current"];
  expect(filterRows(rows, "Never  TUMOR", same)).toEqual(["tumor never"]);
  expect(filterRows(rows, "", same)).toEqual(rows);
});

test("filterRows matches each word from the start of a word, so male leaves out female", () => {
  const rows = ["female tumor IIA", "male tumor IA", "male normal IIIA"];
  expect(filterRows(rows, "male", same)).toEqual(["male tumor IA", "male normal IIIA"]);
  expect(filterRows(rows, "IA", same)).toEqual(["male tumor IA"]);
  expect(filterRows(rows, "tum", same)).toEqual(["female tumor IIA", "male tumor IA"]);
  expect(filterRows(["Lung Tumor_GT00006 (left)"], "gt00006 (left", same)).toHaveLength(1);
});

describe("pageOf", () => {
  const rows = Array.from({ length: 60 }, (_, index) => index + 1);
  test("the last page holds the remaining rows", () => {
    const page = pageOf(rows, 3);
    expect(page).toMatchObject({ page: 3, pages: 3, first: 51, last: 60 });
    expect(page.rows).toEqual(rows.slice(50));
  });
  test("a page past the end shows the last page", () => {
    expect(pageOf(rows, 9)).toMatchObject({ page: 3, first: 51, last: 60 });
  });
  test("no rows is one empty page", () => {
    expect(pageOf([], 1)).toEqual({ rows: [], page: 1, pages: 1, first: 0, last: 0 });
  });
});
