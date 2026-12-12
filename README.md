# GEO Analyzer

GEO Analyzer is a tested, reproducible Python pipeline for finding and validating gene-expression changes in public NCBI GEO data. It will also become a static website that runs entirely in your browser.

**Case study:** lung adenocarcinoma vs non-tumor lung tissue, and the effect of smoking ([GSE10072](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE10072)).

> **Status: Milestone 1 (data layer) in progress.**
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

## Statistics in the browser (prototype)

`web/stlite_spike/` is a small page that runs Python (NumPy, pandas, SciPy, Plotly) inside the browser through WebAssembly. All the computing happens in your browser, not on a server. It runs a t-test, an FDR correction and a volcano plot on synthetic data.

To try it on your computer, first start a small local file server. Opening `index.html` directly as a file does not work, because browsers won't let the page load `app.py` from your disk. From the project folder, run:

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory web
# Leave this running, then open http://localhost:8000/stlite_spike/  (the first load takes ~30 s).
# Press Ctrl+C in this terminal to stop the server.
```

## Project layout

```text
src/geo_analyzer/   analysis library + command line (python -m geo_analyzer)
tests/              pytest suite; tests/fixtures/ holds tiny synthetic GEO files
web/                browser prototype (stlite)
docs/               analysis decision log
data/               downloaded and processed data (not committed; recreate with the commands above)
```

## Data and citation

GSE10072 is from Landi MT et al. (2008), *Gene expression signature of cigarette smoking and its role in lung adenocarcinoma development and survival*, PLoS ONE (PMID 18297132). It was retrieved from the NCBI Gene Expression Omnibus.

This is an educational research project, not a clinical or diagnostic tool.
