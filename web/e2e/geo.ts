/** A stand-in for NCBI's GEO folders and gene list, serving the made-up files in tests/fixtures. */
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import type { BrowserContext } from "@playwright/test";

const FIXTURES = new URL("../../tests/fixtures/", import.meta.url);
const SERIES = readFileSync(new URL("gse900001_series_matrix.txt", FIXTURES), "utf8");
const ANNOTATION = readFileSync(new URL("gpl900001.annot", FIXTURES), "utf8");
const GENE_INFO = readFileSync(new URL("gene_info_mini.tsv", FIXTURES));
export const GENE_INFO_URL =
  "https://ftp.ncbi.nlm.nih.gov/gene/DATA/GENE_INFO/Mammalia/Homo_sapiens.gene_info.gz";
const CORS = { "Access-Control-Allow-Origin": "*" };

/** Each test series: the fixture with one change, under its own accession. */
const VARIANTS: Record<string, (text: string) => string> = {
  GSE900001: (text) => text,
  GSE900002: (text) => text.replaceAll("Homo sapiens", "Mus musculus"),
  GSE900003: (text) => text.replace('!Sample_channel_count\t"1"', '!Sample_channel_count\t"2"'),
  GSE900006: (text) => text.replaceAll("GPL900001", "GPL900099"),
  GSE900009: (text) =>
    text
      .replaceAll(/"(Lung tumor|Normal lung)"/g, '"Lung"')
      .replaceAll(/: (tumor|normal|never|current|B1|B2|IA|n\/a)"/g, ': same"'),
};

function seriesText(accession: string): string | undefined {
  const change = VARIANTS[accession];
  return change?.(SERIES).replaceAll("GSE900001", accession);
}

/** Answers every request to NCBI from the fixtures; anything unknown is a 404, as on NCBI.
 *  GSE900005 lists one file per platform; GSE900007 doesn't exist. Returns a count of
 *  series matrix downloads. */
export async function routeGeo(
  context: BrowserContext,
  { abortFirstMatrix = false }: { abortFirstMatrix?: boolean } = {},
): Promise<{ matrixRequests: () => number }> {
  let matrices = 0;
  await context.route("https://ftp.ncbi.nlm.nih.gov/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const listing = /^\/geo\/series\/GSE\d*nnn\/(GSE\d+)\/matrix\/$/.exec(path);
    const matrix = /\/(GSE\d+)_series_matrix\.txt\.gz$/.exec(path);
    const annotation = /\/(GPL\d+)\.annot\.gz$/.exec(path);
    if (listing && listing[1] === "GSE900005") {
      const files = ["GSE900005-GPL570", "GSE900005-GPL96"].map(
        (name) => `<a href="${name}_series_matrix.txt.gz">${name}_series_matrix.txt.gz</a>`,
      );
      return route.fulfill({ headers: CORS, contentType: "text/html", body: files.join("\n") });
    }
    if (listing && seriesText(listing[1])) {
      const file = `${listing[1]}_series_matrix.txt.gz`;
      return route.fulfill({
        headers: CORS,
        contentType: "text/html",
        body: `<a href="${file}">${file}</a>  2026-10-05 11:47   1K`,
      });
    }
    if (matrix && seriesText(matrix[1])) {
      matrices += 1;
      if (abortFirstMatrix && matrices === 1) return route.abort();
      return route.fulfill({
        headers: CORS,
        contentType: "application/x-gzip",
        body: gzipSync(seriesText(matrix[1]) as string),
      });
    }
    if (route.request().url() === GENE_INFO_URL) {
      return route.fulfill({
        headers: { ...CORS, "Last-Modified": "Thu, 17 Dec 2026 10:00:00 GMT" },
        contentType: "application/x-gzip",
        body: gzipSync(GENE_INFO),
      });
    }
    if (annotation && annotation[1] === "GPL900001") {
      return route.fulfill({
        headers: CORS,
        contentType: "application/x-gzip",
        body: gzipSync(ANNOTATION),
      });
    }
    return route.fulfill({ status: 404, headers: CORS, body: "Not found" });
  });
  return { matrixRequests: () => matrices };
}
