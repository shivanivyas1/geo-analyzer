# M7: open any GEO series by accession

Milestone 7 lets someone type a GEO series accession on the start page. The browser
downloads the series from NCBI, prepares it with the same Python code that built the demo,
and opens the same six steps on it. M7 is done when GSE10072, GSE32863 (Illumina) and
GSE19804 (Affymetrix) open and compare tumor with normal, and series the app can't handle
get a clear message (PRD M7 row).

Why: the demo shows the method on one dataset; this makes it a tool a reviewer can try on
another one.

## Decided by the user

- **The user picks the groups** (option A). The app never relabels samples (D6). It shows
  each series' own sample fields, and the Compare menus choose from them. The menus start
  on a default comparison (below), which the user can change.
- **The existing pipeline runs in the browser** (approach 1, below).
- Everything else is my call. Each call is marked *(my call)*.

## Approaches

1. **Run the existing pipeline in the browser (chosen).** The worker downloads the series
   matrix and the platform annotation, loads pandas (4.9 MB, as PRD section 6 planned), and
   runs M1's parsing and probe-to-gene code and M2's export, all in memory. The app then
   reads the resulting files just as it reads the demo's. Measured under Pyodide 314.0.8 on
   GSE32863: parsing and probe-to-gene mapping take 1.9 s and 650 MB of memory. The demo's
   analyses take 0.7 s in all.
2. A separate NumPy-only reader for the browser. It saves the pandas download but copies the
   parsing and probe-to-gene code, which breaks "one Python package, two runtimes".
3. Ship ready-made bundles for the two new series. Each is about 7 MB gzipped, against an
   8 MB data budget the demo already nearly fills (7.45 MB). Downloading would never be
   tested, and any other accession would still need approach 1.

## What the user sees

The start page's "Load a GEO dataset" card becomes a form:

```text
┌ Open a GEO series ───────────────────────┐
│ [ GSE32863           ]  [ Open ]          │
│ Human, one-colour microarrays. Your       │
│ browser downloads the files from NCBI.    │
└──────────────────────────────────────────┘
```

- Input is trimmed and upper-cased. Anything other than `GSE` followed by digits gets
  "A GEO series accession looks like GSE32863." "Open" goes to `#/<accession>/data`.
- Typing GSE10072 opens the demo, with its precomputed results and its checked sample
  mapping *(my call)*.
- Any `#/GSE<digits>/<step>` link works, so a link to a GEO series can be shared.
  Opening the link downloads the series again.

While it opens, the main area shows the progress. The step list stays visible.

```text
Opening GSE32863
✓ Python ready
● Downloading the series matrix ............ 12.4 of 29.8 MB
○ Downloading the platform annotation (GPL6884)
○ Reading samples and values, matching probes to genes
○ First results
```

Then the step from the link opens. Every step works as on the demo, with these
differences:

- **Data:** the sample table shows the title and every sample field. The "samples per
  group" card becomes a list of the fields with their values and counts, so the user can
  see what there is to compare. Patients: "Linked by the field *subject*: 59 patients, 57
  with samples in both default groups", or "No sample field links a patient's samples, so
  the paired test isn't offered."
- **Quality, Sample map:** the fields are the traits for coloring and for "which traits
  line up with each axis".
- **Compare:** the menus list the fields; they start on the default comparison.
- **Report:** the citation is the series title and its PubMed IDs. The methods name the
  downloaded files with their sizes and SHA-256 checksums.
- The "✓ browser matches pipeline" self-check shows only for the demo. A downloaded series
  has no build-time results to check against.

Going back to one of the last three series opened in the same visit doesn't download it
again *(my call)*. Nothing is kept between visits.

## How a series is prepared

**Sample fields.** The fields are the source name (`source_name_ch1`, shown as "source
name") and every characteristic, named as GEO writes them. Values are kept exactly as
written: "n/a" stays a value, and an empty cell is missing. A field is a number field when
every value is a number. *(my call)*

- The parser must keep characteristics apart from GEO's own fields. Today a characteristic
  named like a GEO field is refused: GSE32863's "type" clashes with GEO's `type`.
- **Traits** (menus, colors, PCA tests) are the fields with at least two values, except
  text fields where every sample has its own value (GSE32863's "sample id") and the patient
  field. Constant fields show on the Data step only.

**Patient field** *(my call)*. A field identifies patients when at least 3 of its values
are each shared by exactly 2 samples and no value is shared by more. If several fields
qualify, the one with the most shared values wins; ties go to file order. Its values become
`patient_id`, so pairing works as on the demo. This rule matches no keywords.

- GSE32863: "subject", 57 complete pairs.
- GSE19804: none, because the patient is named only in the title ("Lung Cancer 2T"). It
  runs unpaired.

**Default comparison** *(my call)*. The first field, source name first, with exactly two
values and at least 3 samples in each. The reference group (A) is the value containing
"normal", "control", "healthy", "adjacent" or "non-tumor" (any case), if exactly one value
does. Otherwise it is the alphabetically first value. Welch, unpaired.

- GSE32863: source name, "Adjacent non-tumor lung" (58) vs "Lung adenocarcinoma" (58).
- GSE19804: source name, "frozen tissue of adjacent normal" (60) vs "frozen tissue of
  primary tumor" (60).
- With no such field there is no default comparison. Compare says "No sample field splits
  these samples into two groups of at least 3." The other steps still work.

**The rest is M1 and M2 unchanged:** the scale check and log2 transform (D2), Entrez IDs
from the annotation (D3, D4), one probe per gene (D5), the validation report (D7). Then
qc, pca, and the default comparison's compare and pathways are computed in memory, as the
export computes them. The demo's export and the browser share one function that turns a
prepared dataset into the bundle's files. The CLI export keeps writing them to disk.

**Gene sets.** The build writes a shared copy of the Hallmark `gene_sets.json` to
`data/gene_sets.json`, the same bytes as in the demo bundle. The worker downloads it.

## Series the app doesn't support

Each case is caught as early as possible: the folder listing comes first, then the series
header, then the annotation. The messages, with the accession filled in:

| Case | How it's found | Message |
|---|---|---|
| No such series | matrix folder returns 404 | GEO has no series GSE…. Check the number. |
| Several platforms (incl. SuperSeries) | more than one `*_series_matrix.txt.gz` in the folder | GSE… has a separate file for each platform (GPL…, GPL…). Series with several platforms aren't supported yet. |
| Too large | the download's `Content-Length`, before the body is read (the listing rounds sizes) | GSE…'s series matrix is 85 MB. The browser can open series up to 60 MB. |
| Not human | `organism_ch1` | GSE… is from *Mus musculus*. Only human series are supported, because the pathway gene sets are human. |
| Two-colour arrays | `channel_count` = 2 | GSE… uses two-colour arrays, which measure ratios between samples. Only one-colour arrays are supported. |
| No values (e.g. RNA-seq) | empty table | GSE… has no expression values in its series matrix. RNA-seq series usually keep them in separate files, which this app can't read yet. |
| Platform without annotation | `.annot.gz` returns 404 | Platform GPL… has no NCBI annotation file, so its probes can't be matched to genes. It isn't supported yet. |
| Probes not in the annotation | fewer than half found | Only N of M probes of GSE… are in GPL…'s annotation, so the series can't be matched to genes. |
| Validation errors (D7) | validation report | The report's own messages. |
| Download fails | network error or HTTP error | Couldn't download <file> from NCBI (<reason>). Check the connection and try again. A **Try again** button repeats it. |
| No Python | worker failed to start | Opening a GEO series needs Python, which couldn't load: <reason>. |

A folder with exactly one matrix file is used whatever the file is called. The 60 MB limit
is on the compressed file, and it is a starting value. The builder measures peak memory on the largest test
series and sets the limit so opening stays under 2 GB.

## Constraints

- Static site, no server: the browser downloads from `ftp.ncbi.nlm.nih.gov`, which sends
  `Access-Control-Allow-Origin: *` on files, folder listings and 404s (checked).
- Python does every calculation. JavaScript may count rows for menus and the Data step,
  as it already does.
- Core Python takes bytes, never URLs (PRD section 4). The worker downloads, and Python
  parses.
- Python results always belong to the dataset on screen: each request names its
  accession, and a late result for another dataset is ignored.
- The demo is unchanged: the same files, results and bundle budget. The app's own code
  stays under its size budget.

## Checks

- **Python (CPython), on the real files:**
  - GSE32863: 116 samples, 48,803 probes → 19,405 genes. Default groups 58 / 58; patient
    field "subject", 57 pairs.
  - GSE19804: 120 samples, 60 / 60, no patient field. The gene count is recorded when
    first run.
  - GSE10072 through the generic path gives the demo's 12,502 × 107 float32 matrix
    byte for byte.
  - The shared export function gives the demo bundle's files byte for byte.
  - CI downloads the two new series with the existing `fetch` command and caches them like
    GSE10072.
- **Pyodide check** (beside `check:pyodide`): opens all three series from local files
  through the worker's entry point and checks the same counts.
- **End to end:** Playwright routes the NCBI requests to small made-up fixture files, so CI
  never depends on NCBI. It covers the form, the progress, the six steps, one test per
  unsupported case, and Try again.
- **By hand, once, against real NCBI:** all three series in Chromium and WebKit.

## Non-goals

- RNA-seq, two-colour arrays, non-human series, multi-platform series and platforms
  without an NCBI annotation file. Each gets its message.
- Pairing from sample titles (GSE19804 runs unpaired).
- Keeping downloads between visits, and choosing which fields count as traits.
- Reading platform tables from SOFT files.

## Anti-goals

- Relabeling or guessing sample labels. The app shows GEO's values as written.
- Anything that sends data anywhere except requests to NCBI for public files.
- A downloaded series that silently differs from what the build would make from the same
  files.

## Left to the builder

- The worker's message protocol, and how the app's data layer reads in-memory files
  through the same function that reads the demo's.
- Whether the annotation downloads alongside the series matrix or after it.
- The bundle format version, if the manifest's required fields change.
- The exact layout of the Data step's field list and of the progress panel, in the
  existing "Figure" style.
