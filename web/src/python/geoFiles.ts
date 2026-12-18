/** Where a GEO series' files are on NCBI, and the messages for what can go wrong. */

export const GEO_BASE = "https://ftp.ncbi.nlm.nih.gov/geo";
/** The largest compressed series matrix the browser opens (MB = 1,000,000 bytes). Set from
 *  the memory GSE32863 uses in Pyodide (npm run check:geo). */
export const MAX_SERIES_BYTES = 100_000_000;
export const SERIES_ACCESSION = /^GSE\d+$/;
/** NCBI's list of human genes, used to match the rows of the user's own table to genes. */
export const GENE_INFO_URL =
  "https://ftp.ncbi.nlm.nih.gov/gene/DATA/GENE_INFO/Mammalia/Homo_sapiens.gene_info.gz";
export const GENE_INFO_FILE = "Homo_sapiens.gene_info.gz";

/** NCBI's folder for an accession: GSE32863 → GSE32nnn, GSE123 → GSEnnn, GPL570 → GPLnnn. */
export function geoFolder(accession: string): string {
  const prefix = accession.match(/^[A-Z]+/)?.[0] ?? "";
  const digits = accession.slice(prefix.length);
  return `${prefix}${digits.length > 3 ? digits.slice(0, -3) : ""}nnn`;
}

export function seriesFolderUrl(accession: string): string {
  return `${GEO_BASE}/series/${geoFolder(accession)}/${accession}/matrix/`;
}

export function annotationUrl(platform: string): string {
  return `${GEO_BASE}/platforms/${geoFolder(platform)}/${platform}/annot/${platform}.annot.gz`;
}

/** The series matrix files in an NCBI folder listing, each once, in order. */
export function matrixFiles(listingHtml: string): string[] {
  const names = [...listingHtml.matchAll(/href="([^"/]+_series_matrix\.txt\.gz)"/g)].map(
    (match) => match[1],
  );
  return [...new Set(names)];
}

/** The platforms named in per-platform file names (GSE5-GPL570_series_matrix.txt.gz). */
export function platformsOf(files: string[]): string[] {
  return files.flatMap((file) => file.match(/-(GPL\d+)_series_matrix/)?.[1] ?? []);
}

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** An HTTP date (a Last-Modified header) as "17 Dec 2026"; "" when there is none. */
export function shortDate(httpDate: string | null): string {
  const time = httpDate ? Date.parse(httpDate) : Number.NaN;
  if (Number.isNaN(time)) return "";
  const date = new Date(time);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function megabytes(bytes: number, digits: number): string {
  return (bytes / 1_000_000).toFixed(digits);
}

export const messages = {
  noSeries: (acc: string) => `GEO has no series ${acc}. Check the number.`,
  noMatrix: (acc: string) => `${acc} has no series matrix file on GEO.`,
  severalPlatforms: (acc: string, platforms: string[]) =>
    `${acc} has a separate file for each platform (${platforms.join(", ")}). Series with several platforms aren't supported yet.`,
  tooLarge: (acc: string, bytes: number) =>
    `${acc}'s series matrix is ${megabytes(bytes, 0)} MB. The browser can open series up to ${megabytes(MAX_SERIES_BYTES, 0)} MB.`,
  fileTooLarge: (name: string, bytes: number) =>
    `${name} is ${megabytes(bytes, 0)} MB. The browser can open files up to ${megabytes(MAX_SERIES_BYTES, 0)} MB.`,
  noAnnotation: (platform: string) =>
    `Platform ${platform} has no NCBI annotation file, so its probes can't be matched to genes. It isn't supported yet.`,
  downloadFailed: (file: string, reason: string) =>
    `Couldn't download ${file} from NCBI (${reason}). Check the connection and try again.`,
  geneSetsFailed: (reason: string) =>
    `Couldn't download the gene sets (${reason}). Check the connection and try again.`,
  pandasFailed:
    "Couldn't download pandas from cdn.jsdelivr.net. The network or a content blocker may be stopping it.",
};
