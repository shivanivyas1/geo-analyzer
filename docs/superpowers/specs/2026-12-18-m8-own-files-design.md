# M8: Use your own files

PRD row: "Use your own file. Upload works; Playwright shows no network request carrying the file." PRD §4: "A user's own files never leave their device."

The user handed the choices in this design to me ("continue"); each is marked as my call so they can check it at the end.

## Why

The app so far analyzes public GEO data. M8 lets someone analyze their own expression table, such as lab data or a table they made from a study, with the same six steps, privately: the files are read by the page and never sent anywhere. For a portfolio, it shows the privacy promise kept and checked by a test.

## What the user does

On the start page, the third card becomes "Use your own files":

```
Use your own files
Your files stay on this computer.
Expression table   [Choose file]  expression.csv
Sample sheet       [Choose file]  samples.csv
Rows are           [Gene symbols ▾]   (Gene symbols | Entrez Gene IDs | Probe IDs of a GEO platform)
Platform           [GPL570    ]       (only for probe IDs)
                                   [Open]
```

Open goes to `#/file/data`, where the M7 opening panel shows: Reading your files; Loading Python; Downloading gene names from NCBI (or the platform annotation); Matching rows to genes; First results. Then the six steps run as on a GEO series: the sample sheet's columns are the sample fields, and Compare starts on a default comparison.

## The files (my calls)

- **Format:** CSV or TSV, optionally gzipped. The separator is a tab when the header line has one, otherwise a comma. Each file up to 100 MB, like a series.
- **Expression table:** the first column holds row IDs; the header holds sample IDs; the rest are numbers. Empty cells, NA, NaN and null are missing. Values that aren't on a log2 scale are log2-transformed (M1's check).
- **Sample sheet:** the first column holds sample IDs, matching the table's columns; every other column is a sample field, read with M7's rules (values as written, "" missing, numbers detected; patient field, traits and default comparison as in D21).
- **Rows are** (the user picks; default gene symbols):
  - Gene symbols or Entrez Gene IDs: the page downloads NCBI's Homo_sapiens.gene_info.gz (5.2 MB, updated daily) and matches each row to a gene. Symbols match the official symbol, ignoring case. Synonyms aren't used, since one synonym can name several genes. A symbol naming several genes, or no gene, is set aside and counted.
  - Probe IDs: the user names the GEO platform, and the page downloads its annotation from NCBI, as M7 does.
  - Several rows for one gene: the row with the highest mean is kept (M1's rule). The Data step counts what was set aside, as for probes.
- Only that one reference file is downloaded. The user's files are never sent.

## Refused, with these messages

| Case | Message |
|---|---|
| Whole numbers ≥ 0 with a maximum of at least 1,000 | "{table} looks like RNA-seq read counts (whole numbers up to {max}). Counts need normalization this app doesn't do yet. Open a table of normalized log2 values instead." |
| A table column with no sample-sheet row, or the reverse | "{sheet} has no row for these columns of {table}: T4." and "{table} has no column for these samples of {sheet}: …" |
| Symbols in mouse or rat case (Actb, Gapdh) | "The gene symbols in {table} look like mouse or rat symbols (Actb). Only human data is supported." |
| Fewer than half the rows match a gene | "Only {found} of {total} rows of {table} match a human gene {by symbol / by Entrez ID / in {GPL}'s annotation}. Check what the rows are." |
| Platform not given or no annotation | M7's noAnnotation message, or "Enter the platform, like GPL570." |
| Not a table (fewer than 2 columns, or no number) | "{file} isn't a table of numbers with one row per gene and one column per sample." |
| A file over 100 MB | "{file} is {n} MB. The browser can open files up to 100 MB." |

## Links

The dataset's id in links is `file`, as in `#/file/compare`. One file dataset is open at a time; opening new files replaces it everywhere (Python, the page's caches). The page keeps the files only in memory, not in browser storage, so a reload or a shared link shows: "This dataset came from files on your computer, which this page doesn't keep. Open them again on the start page." with a link there. (My call: storing them would keep private data on the device after the tab closes.)

## What the steps show

- Top bar and headings: "Your files" in place of an accession; the title is the table's file name.
- Data step: Source lists both files with size and SHA-256 and says "Read in your browser; never uploaded." The probe table says rows instead of probes.
- Report methods: which files, how rows were matched (gene_info's date and SHA-256, or the platform annotation), and that everything ran in the browser.
- No GEO or PubMed links, no citation.

## Approaches

1. **Chosen:** the page reads the files and hands their bytes to the worker; M7's Python prepares them in Pyodide; gene names come from NCBI when needed. Reuses M7's store, gate, steps and bundle code.
2. Ship a symbol-to-Entrez map with the site: about 0.5 MB gzipped, which nearly fills the 8 MB data budget, and it goes stale. Downloading gene_info keeps it current and records which version was used.
3. Upload to a server: ruled out. The site is static and the files must stay on the device.

## Checks

- Python tests on small made-up files: CSV, TSV and gzip; symbols, Entrez IDs and probes; repeated rows; each refusal.
- Browser tests: open the made-up files and reach the Data step and Compare; a refusal; the reload message; and the privacy test: while files are opened and analyzed, no request has a body, and every request goes to the site, the Pyodide CDN, or NCBI's gene_info and annotation files.
- The made-up files are the GSE900001 fixture, by symbol, so their results can be compared with that series.

## Non-goals

RNA-seq counts and their normalization; non-human data; Excel files; two-colour arrays; saving the files between visits.

## Anti-goals

Any request carrying the files or their contents; relabeling sample values; guessing gene names from synonyms.

## Left to the builder

Names and shapes of the Python and worker entry points, following M7's (`open_files` next to `open_geo`); the progress rows' exact copy beyond the five above; how the store replaces the previous file dataset.
