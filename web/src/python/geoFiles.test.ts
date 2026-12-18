import { expect, test } from "vitest";
import {
  annotationUrl,
  matrixFiles,
  messages,
  platformsOf,
  seriesFolderUrl,
  shortDate,
} from "./geoFiles";

test("NCBI folders are named by the accession without its last three digits", () => {
  expect(seriesFolderUrl("GSE32863")).toBe(
    "https://ftp.ncbi.nlm.nih.gov/geo/series/GSE32nnn/GSE32863/matrix/",
  );
  expect(seriesFolderUrl("GSE123")).toBe(
    "https://ftp.ncbi.nlm.nih.gov/geo/series/GSEnnn/GSE123/matrix/",
  );
  expect(annotationUrl("GPL570")).toBe(
    "https://ftp.ncbi.nlm.nih.gov/geo/platforms/GPLnnn/GPL570/annot/GPL570.annot.gz",
  );
});

test("a folder listing gives its matrix files and their platforms", () => {
  const html = `<a href="GSE5-GPL570_series_matrix.txt.gz">GSE5-GPL570_series_matrix.txt.gz</a>  2026-10-05 11:47   28M
<a href="GSE5-GPL96_series_matrix.txt.gz">x</a> <a href="/geo/series/">Parent</a>`;
  const files = matrixFiles(html);
  expect(files).toEqual(["GSE5-GPL570_series_matrix.txt.gz", "GSE5-GPL96_series_matrix.txt.gz"]);
  expect(platformsOf(files)).toEqual(["GPL570", "GPL96"]);
});

test("a too-large series names its size and the limit", () => {
  expect(messages.tooLarge("GSE8", 101_000_000)).toBe(
    "GSE8's series matrix is 101 MB. The browser can open series up to 100 MB.",
  );
});

test("shortDate writes NCBI's Last-Modified header as a day", () => {
  expect(shortDate("Thu, 17 Dec 2026 10:00:00 GMT")).toBe("17 Dec 2026");
  expect(shortDate(null)).toBe("");
});
