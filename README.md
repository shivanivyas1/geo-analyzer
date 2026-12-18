# GEO Analyzer

**Live site: https://shivanivyas1.github.io/geo-analyzer/**

GEO Analyzer is a tested, reproducible Python pipeline for finding and validating gene-expression changes in public NCBI GEO data. It is also a static website: every calculation runs in Python, right in your browser.

**Case study:** lung adenocarcinoma vs non-tumor lung tissue, and the effect of smoking ([GSE10072](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE10072)).

> **Status: all eight milestones done. The last, Milestone 8, opens your own expression table and sample sheet, which never leave your computer.**
> - The plan is in [PRD.md](PRD.md).
> - Every analysis choice is explained in [docs/analysis_decisions.md](docs/analysis_decisions.md).

## Quick start

You need Python 3.12 or newer.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt -e .

pytest                    # fast tests, no internet needed
pytest --run-network      # also check the real GSE10072 download (~18 MB)

python -m geo_analyzer fetch GSE10072      # download from NCBI GEO into data/raw/GSE10072/
python -m geo_analyzer prepare GSE10072    # validate + annotate into data/processed/GSE10072/
python -m geo_analyzer export GSE10072 --out web/public/data/GSE10072   # the web app's data bundle
```

## What `prepare` produces

| File | Contents |
|---|---|
| `metadata.csv` | One row per sample: patient, tissue, smoking status, sex, age, stage |
| `expression_genes.csv.gz` | Genes × samples (log2); genes are identified by Entrez Gene ID |
| `expression_probes.csv.gz` | All microarray probes × samples (log2) |
| `genes.csv` | Each gene's symbol and name, and which probe was kept for it |
| `probes.csv` | Every probe, its gene, and whether it was kept (and why not) |
| `summary.json` | Study design counts, scale check, annotation counts, input checksums |

## Web app

`web/` is a React app. It draws the screens; every calculation runs in Python (this package) inside the browser, through Pyodide. The site is static, so GitHub Pages can host it.

The demo has six steps. The link keeps the analysis settings (comparison, left-out samples, cutoffs, map axes and colors, the open gene); table filters and sorting aren't kept.

1. **Data:** the samples and their traits.
2. **Quality:** each sample's spread of values; samples that correlate poorly with the others are flagged. Any sample can be left out of the later steps.
3. **Sample map:** the samples on their principal components, colored by a trait. Select a dot to see its sample or leave it out.
4. **Compare:** each gene's change between any two groups of a trait (within a subset, paired by patient where pairs exist), as a volcano plot and a table, at the cutoffs you choose.
5. **Pathways:** Hallmark gene sets over-represented among the changed genes.
6. **Report:** the findings, methods and citations, to print or save as PDF, with each table as CSV.

The stored comparisons show at once. Any other comparison, cutoff or left-out sample is recalculated by Python in the browser. Once Python is ready, it recomputes the default comparison and checks it against the stored result; the top bar then reads "✓ Browser matches pipeline".

The search box in the top bar opens any gene, with its values in each group.

```bash
source .venv/bin/activate && scripts/build_web_assets.sh   # data bundle + Python wheel → web/public/
cd web && npm install && npm run dev                       # open the link it prints
npm test                                                   # unit tests
npm run check:pyodide                                      # Pyodide recomputes the demo's results; they must match the pipeline's
npm run e2e                                                # browser tests (once: npx playwright install)
```

## Deploying

Pushes to `main` deploy the site to GitHub Pages, once every test passes (the CI workflow in `.github/workflows/ci.yml`). In the repository's Settings → Pages, the Source must be "GitHub Actions".

## Project layout

```text
src/geo_analyzer/   analysis library + command line (python -m geo_analyzer)
tests/              pytest suite; tests/fixtures/ holds tiny synthetic GEO files
web/                the React app (screens and charts; Python runs in a Web Worker)
scripts/            build_web_assets.sh: the demo data bundle and the Python wheel for web/
docs/               analysis decision log
data/               downloaded and processed data (not committed; recreate with the commands above)
data/genesets/      the MSigDB Hallmark gene sets (committed)
```

## Data and citation

GSE10072 is from Landi MT et al. (2008), *Gene expression signature of cigarette smoking and its role in lung adenocarcinoma development and survival*, PLoS ONE (PMID 18297132). It was retrieved from the NCBI Gene Expression Omnibus.

Pathway analysis uses the MSigDB Hallmark gene sets, version 2026.2.Hs (Liberzon et al. 2015, Cell Systems, PMID 26771021), under the [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) license. The file is in `data/genesets/`; the web app gets it converted to JSON. Copyright (c) 2004-2026 Broad Institute, Inc., Massachusetts Institute of Technology, and Regents of the University of California.

The web app uses the fonts Source Serif 4 and Source Sans 3 by Adobe, under the SIL Open Font License 1.1. The files (Latin subsets from Fontsource) and the license are in `web/src/assets/fonts/`; the site serves them itself.

This is an educational research project, not a clinical or diagnostic tool.
