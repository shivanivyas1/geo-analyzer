# GEO Analyzer: Product Requirements

**Version 3, 2026-12-12. Replaces all earlier drafts.** Unmarked decisions were made by the owner. *(proposed)* marks suggestions made during planning that the owner did not object to; they are easy to change.

## 1. What it is

GEO Analyzer is a guided tool for analyzing gene-expression data from NCBI GEO, entirely in the web browser. You walk through six steps (Data, Quality, Sample map, Compare groups, Pathways, Report), and each step explains itself in plain language.

The interface is JavaScript, and every calculation is Python. The Python runs ahead of time for the built-in demo, so its results appear instantly, and inside the browser (Pyodide) for anything new. The site is static files on GitHub Pages: there is no server, and nothing a user loads leaves their computer.

The first version ships one demo dataset, GSE10072 (lung adenocarcinoma vs non-tumor lung, 107 samples), through all six steps. Loading any GEO dataset and using your own file come later.

## 2. Why

- **Owner:** a portfolio project for bioinformatics and biotech internships. It must show real data handling, correct statistics the owner can explain, tested Python, and a polished product.
- **Users:** biologists and biotech students can analyze an expression dataset without writing code or installing anything, and understand each step.
- **Reviewers** (hiring managers, PIs) click "Try the demo", see real results within seconds, and can check the rigor: methods, tests and validation.

## 3. Goals, non-goals, anti-goals

**Goals for the first version**
1. The demo shows results within 2 seconds of opening.
2. All six steps work on GSE10072, including recalculation in the browser.
3. Every number comes from tested Python code, and the browser's recalculation matches the build-time results.
4. Every plot has a plain-language explanation.
5. The interface looks and feels like a finished product: consistent, fast and uncluttered.

**Later goals:** load any GEO dataset by accession; analyze your own file privately; a limma-style moderated t-test validated against limma.

**Non-goals:** accounts or login; any server or backend; saving work between visits (downloads only); analytics or trackers; raw sequencing reads (FASTQ, alignment); statistics written in JavaScript; phone-first design; clinical or diagnostic use; claims of new discoveries.

**Anti-goals** (failure even if everything technically works):
- A reviewer stares at a loading spinner before seeing anything.
- The browser and the pipeline give different numbers for the same analysis.
- A default the owner cannot explain in an interview.
- A cluttered interface.
- Any number typed in by hand or invented.

## 4. Constraints

- Static hosting on GitHub Pages. No server code anywhere.
- Python code must run on CPython 3.12+ and in Pyodide (currently Python 3.14). Core modules import only numpy, scipy, pandas and the standard library. They take bytes, text or arrays (never URLs) and use no threads or subprocesses.
- JavaScript never computes statistics. It sorts, filters, searches, highlights and draws results that Python produced.
- Browsers: current Chrome, Edge, Firefox and Safari. Desktop and laptop first; tablets work; on phones the step list folds into a menu.
- Data: GEO data is public, and the app shows the accession and citation of every dataset. A user's own files never leave their device.

## 5. User experience

### 5.1 Start screen

| Option | First version? |
|---|---|
| **Try the demo:** lung tumors vs normal lung (GSE10072, 107 samples). Opens instantly with results ready. | Yes |
| **Load a GEO dataset:** type an accession; the browser downloads it from NCBI and runs the same steps. | M7 |
| **Use your own file:** an expression table plus a sample sheet. It never leaves the computer. | M8 |

### 5.2 Layout

- **Top bar:** app name, current dataset, gene search, and the Python status ("loading", "ready" or "working").
- **Left:** the step list (1–6) with done and current marks, plus "Change dataset".
- **Main area:** the current step, with its settings above its results.
- The current step and its key settings are in the URL, so any view can be shared as a link.

### 5.3 The six steps

| Step | Question | Shows | User can |
|---|---|---|---|
| 1 Data | What's in this dataset? | Samples per group; patients and pairs; sample table (tissue, smoking, sex, age, stage); probes → genes, with how many were set aside and why; validation checks and warnings | Sort and filter the sample table |
| 2 Quality | Can we trust these samples? | Value distribution of every sample; sample-to-sample correlation heatmap; possible outliers, with the reason | Leave samples out; later steps recalculate |
| 3 Sample map | Which samples look alike? | PCA scatter (one dot per sample); variance explained per axis; which traits line up with each axis | Pick the axes; color by any trait; hover for sample details |
| 4 Compare groups | Which genes differ? | Volcano plot; results table (sort, search, download); heatmap of the top genes; MA plot; p-value histogram | Choose a trait and two of its values; optionally limit to a subset (for example tumors only); paired or not, when pairs exist; method; FDR and fold-change cutoffs; click a gene for details |
| 5 Pathways | What do the changed genes do together? | Over-represented gene sets, and the genes behind each | Up, down or all changed genes |
| 6 Report | What did I do, and what did I find? | All settings; key numbers and figures; a methods paragraph with software versions; the dataset citation | Print or save as PDF; download all tables (CSV) and the settings (JSON) |

**On every step:**
- Gene search, by symbol or Entrez ID. It opens a gene panel with the gene's values per group, its current statistics, the probe used, and a link to NCBI Gene.
- A "What am I looking at?" note under every plot, written for biologists.
- The Python status.

### 5.4 What responds instantly and what waits for Python

| Action | Handled by | Feel |
|---|---|---|
| Open the demo | Results computed at build time | Instant |
| Move a cutoff on the Compare step, sort, search, select a gene, recolor a plot | JavaScript, on existing results | Instant |
| Leave out samples; change the groups, subset, pairing or method; update Pathways after a cutoff change | Python, in the background | Seconds; only the affected steps show a spinner |

If Python cannot load (an old browser or a blocked network), the demo still works on its precomputed results, and the recalculation controls say why they are unavailable.

## 6. Architecture

```text
BUILD TIME (CPython: laptop or GitHub Actions)        BROWSER (static files from GitHub Pages)
geo_analyzer CLI                                       React app: start screen, six steps, ECharts
  fetch → prepare → analyze → export                     │ reads the demo bundle on startup
        │                                                 │ asks the worker for anything new
        ├─► demo bundle (web/public/data/GSE10072/)       ▼
        └─► geo_analyzer wheel (web/public/py/)        Web Worker: Pyodide + numpy + scipy (+ pandas
                                                         when parsing files) + the geo_analyzer wheel
```

- **One Python package, two runtimes.** The same `geo_analyzer` code makes the demo bundle at build time and does every recalculation in the browser.
- **Same format both ways.** The bundle's result files use exactly the format the worker returns, so the interface treats precomputed and live results the same way.
- **Startup order.** The first paint shows the start screen from static files. The worker starts loading Pyodide right after.
- **Self-check.** Once Python is ready, it recomputes the default comparison and compares it with the bundle. If t, p, FDR and log2FC all agree within 1e-6, the app shows "✓ browser matches pipeline". CI runs the same check.
- **Bundle contents:**
  - `manifest.json`: dataset info, the file list with SHA-256 checksums, and software versions
  - sample metadata and gene annotation
  - the gene × sample expression matrix as little-endian float32 binary (12,502 × 107, about 5.4 MB raw)
  - results for the precomputed comparisons

  Tables are stored column by column (one array per column), not one object per row.
- **Where the bundle is built** *(proposed)*: in CI, from the GEO files. The files are cached between runs and checked against their SHA-256. The bundle is not committed to git.
- **Precomputed comparisons for the demo** *(proposed)*:
  - tumor vs normal, all samples (the default)
  - tumor vs normal, paired
  - current vs never smokers, tumors only

  Anything else is computed live.
- **Python functions the worker exposes** *(proposed; names may change)*. Each takes plain values and arrays and returns columnar results:
  - `qc(excluded)`: per-sample statistics, correlation matrix, outlier flags
  - `pca(excluded)`: scores for PCs 1–10, variance explained, PC–trait table
  - `compare(trait, group_a, group_b, subset, paired, method, excluded)`: per-gene table
  - `pathways(comparison, fdr, log2fc)`: gene-set tables for the up, down and all changed genes, in one call
  - `gene(gene_id, comparison)`: values per group and statistics (comes in M4)
  - `versions()`: package versions for the report

## 7. Statistics

All methods live in Python and are checked against reference implementations in tests. Each default is recorded with its reason in `docs/analysis_decisions.md`.

| Step | Method | Default and notes |
|---|---|---|
| Scale | GEO2R's rule: log2 only if the 99th percentile > 100, or the range > 50 and the 25th percentile > 0 | Built (D2) |
| Probes → genes | Entrez Gene ID; drop control, unannotated and multi-gene probes; keep the probe with the highest mean across all samples | Built (D3–D5) |
| Quality | Per-sample quartiles; Pearson correlation between samples; flag a sample whose median correlation to the others is more than 3 scaled MADs below the median across samples | Flags are advice; samples are never removed automatically *(proposed)* |
| Sample map | PCA on all genes, centered per gene, not scaled; PCs 1–10; association of PCs 1–5 with each trait (Kruskal–Wallis for categories, Spearman for numbers), BH-adjusted | *(proposed)* |
| Compare | log2FC = mean(B) − mean(A) on log2 values (paired: the mean of within-patient differences). Welch's t-test (unpaired; the default) or a paired t-test on complete pairs only (33 in GSE10072). Paired is offered only when samples match one-to-one by patient across the two groups. Benjamini–Hochberg FDR across all tested genes. Genes with fewer than 3 values in a group, or zero variance in both groups, are reported as "not tested" | Default cutoffs: FDR < 0.05 and abs(log2FC) ≥ 1. Group A is the reference (normal), so a positive log2FC means higher in B (tumor) *(proposed)* |
| Moderated t (M6) | limma-style empirical Bayes | Must match limma on GSE10072: r ≥ 0.999 for t and log2FC, and the same top 100 genes |
| Pathways | Over-representation: a one-sided hypergeometric test of the changed genes (those passing the current cutoffs) against a background of all tested genes; sets of 10–500 genes; BH across sets | Gene sets: MSigDB Hallmark 2026.2.Hs (CC BY 4.0), matched by Entrez ID, committed in `data/genesets/` |

Reference checks in tests: SciPy (t-tests), statsmodels (BH), scikit-learn (PCA), limma (moderated t, M6).

## 8. Demo dataset facts (verified 2026-12-12)

| Item | Value |
|---|---|
| Study | GSE10072: Landi et al. 2008, PLoS ONE, PMID 18297132 |
| Platform | GPL96, Affymetrix HG-U133A, 22,283 probes; annotation dated Aug 09 2016 |
| Values | RMA, already log2 (range 3.7–15.2) |
| Samples | 107: 58 tumor and 49 normal, from 74 patients. 33 patients gave both; 25 tumor only; 16 normal only |
| Smoking (patients) | 28 current, 26 former, 20 never |
| Tumor samples by smoking | 24 current, 18 former, 16 never |
| Genes | 12,502 after mapping. Of the 22,283 probes: 19,923 match one gene; 1,223 multi-gene probes, 1,069 probes without a gene and 68 control probes are set aside; 7,421 extra probes for genes already covered are dropped |

## 9. Technology

| Purpose | Choice | Status |
|---|---|---|
| Interface | React + TypeScript, built with Vite | React: owner. TypeScript and Vite *(proposed)* |
| Charts | Apache ECharts | Owner |
| Styling and components | Tailwind CSS with accessible headless components | *(proposed)* |
| Big tables | TanStack Table with row virtualization | *(proposed)* |
| Python in the browser | Pyodide in a Web Worker, version pinned | Owner |
| Python libraries | numpy, scipy, pandas | Built in M1 |
| Tests | pytest, Vitest, and Playwright for end-to-end | pytest: built in M1. The others *(proposed)* |
| Lint | ruff (Python); ESLint or Biome (TypeScript) | Builder's choice for TypeScript |
| Hosting | GitHub Pages, deployed by GitHub Actions | Owner |

Removed from earlier drafts: Streamlit, stlite, Jinja2 and Plotly.

## 10. Performance budgets

On broadband, measured with Playwright in CI where possible.

| Item | Budget |
|---|---|
| Start screen and the demo's first step visible | < 2 s first visit; < 1 s repeat |
| App code and libraries (excluding data) | ≤ 600 KB compressed |
| Demo data download | ≤ 8 MB compressed |
| Python ready, in the background | ≤ 10 s first visit; ≤ 6 s repeat |
| A recalculation once Python is ready (12,502 genes × 107 samples) | ≤ 3 s |
| Slider, search or selection response | ≤ 100 ms |
| Volcano plot with 12,502 points | Hover and zoom without visible lag |

For reference, measured 2026-12-12 in headless Chrome:

| Design | First visit | Repeat visit | Downloaded |
|---|---|---|---|
| Pyodide with NumPy and SciPy (Python ready) | 7.4 s | 5.8 s | 24 MB |
| Plain JavaScript page with one chart | 2.2 s | 0.9 s | 1.1 MB |
| The old Streamlit design (stlite) | 16.2 s | 11.2 s | 54 MB |

## 11. Quality

- **Python:**
  - unit tests for every function
  - the reference checks in section 7
  - opt-in tests on real GEO downloads
  - the worker's functions also run under Pyodide in CI (at least `compare` on the demo)
- **JavaScript:** Vitest for loading, filtering and formatting. A Playwright test walks the demo through all six steps, moves a cutoff, leaves out a sample, waits for the recalculation, and confirms the self-check passes.
- **CI on every push:** ruff, pytest, type check, Vitest, build and Playwright. The `main` branch deploys to GitHub Pages.
- **Accessibility:** keyboard navigation, readable contrast, and a color-blind-safe palette (blue for down, red for up).
- **Integrity:** no number in the app or the docs is typed by hand. The app is labeled as an educational research tool, not for diagnosis.

## 12. Repository layout

```text
src/geo_analyzer/     Python package: loading, checks, statistics, bundle export (CPython + Pyodide)
tests/                pytest suite and small synthetic GEO fixtures
web/                  React app (Vite): src/, the worker, public/data/ and public/py/ (made by the pipeline)
docs/                 analysis_decisions.md: why each default was chosen
.github/workflows/    CI and Pages deployment
```

The old `web/stlite_spike/` prototype is deleted in M2.

## 13. Milestones

Each milestone ends with all tests passing. From M2 on, the live site updates.

| # | Delivers | Done when |
|---|---|---|
| M1 ✓ | GSE10072 data layer: download, parse, validate, map probes to genes; CLI; 85 tests; CI | Done 2026-12-12 |
| M2 ✓ | Skeleton: the React app in the chosen layout with empty steps; a minimal demo bundle (metadata and expression matrix) exported by the pipeline; the Pyodide worker loading in the background with the status badge; one real Python call on the GSE10072 matrix, shown on screen; deployed to GitHub Pages | Done 2026-12-12 |
| M3 ✓ | Python analysis: quality, PCA, compare (Welch, paired, BH), pathways (ORA), the bundle export command, and the worker functions | Done 2026-12-13 |
| M4 ✓ | The six steps on the demo: every plot and table, gene search, explanations, report download. The visual style (colors, fonts, light or dark) is chosen with the owner from mockups before the screens are built | Done 2026-12-13. Gzipped: app 517,162 bytes, data 7,451,473 bytes |
| M5 ✓ | Recalculation in the browser: leave out samples; change the groups, subset or pairing; self-check | Done 2026-12-14. Gzipped: app 525,618 bytes, data 7,451,487 bytes |
| M6 ✓ | Moderated t, validated against limma, with a menu to choose the method | Done 2026-12-15. Matches limma 4.1.4 on GSE10072: r = 1.000000 for t and log2FC, the same top 100 genes. Gzipped: app 529,648 bytes, data 7,451,487 bytes |
| M7 ✓ | Load any GEO dataset by accession | Done 2026-12-15. Opens GSE10072, GSE32863 (Illumina) and GSE19804 (Affymetrix) in the browser; GSE10072 opened this way matches the demo; unsupported series get a message saying why. Gzipped: app 540,145 bytes, data 7,470,236 bytes |
| M8 ✓ | Use your own file | Done 2026-12-18. Opens an expression table (gene symbols, Entrez IDs or probe IDs) and a sample sheet; rows matched with NCBI's gene list. Playwright shows no request carrying the files, and fails when one is planted. Gzipped: app 548,006 bytes, data 7,470,236 bytes |

Possible later: replication across cohorts, a smoking analysis, and GSEA.

## 14. Open items

- **GitHub repository:** the owner creates a public repository before M2's first deployment. GitHub Pages needs it, and only the owner can create it.
- **Visual style:** resolved 2026-12-13. The owner chose "Figure", light only, from three mockups; see `docs/superpowers/specs/2026-12-13-m4-six-steps-design.md`.
- **Gene-set license:** resolved. MSigDB Hallmark 2026.2.Hs is under CC BY 4.0; the file is committed in `data/genesets/` and credited in the README.
- **Code license:** the owner's choice. MIT is common for portfolio projects.
- **Name:** "GEO Analyzer" is a working name.

## 15. Left to the builder

- state management
- the routing mode on GitHub Pages (hash routing or a 404 fallback)
- how the worker and the page exchange messages
- bundle compression
- chart styling details
- TypeScript lint tooling

## 16. Decisions and alternatives

| Decision | Chosen | Rejected, and why |
|---|---|---|
| Where calculations run | Python for all calculations; JavaScript for the interface | All JavaScript: every method written twice and kept identical. Split by method: two engines, plus tests that they agree |
| Interactive app technology | React app | Streamlit in the browser (stlite): 16 s first load and 54 MB (measured) |
| What the product is | A guided analysis tool | A case-study site: a report people read, not a tool they use. Its findings live on in the demo's report |
| Layout | Step list on the left | One step at a time: going back is slow. One long scrolling page: long, and slow with many plots |
| Charts | ECharts | Plotly.js: four times larger (1.49 MB vs 0.37 MB compressed) |
                      