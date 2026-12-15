"""The moderated t-test against limma itself, on GSE10072 (PRD section 7; decision D20).

limma's values come from scripts/limma_reference.R. The PRD's check is r ≥ 0.999 for t and
log2FC and the same top 100 genes. A second test asks for limma's own numbers, since the
Python code follows limma's source: every t, log2FC and prior to a relative 1e-6.

These need the GSE10072 bundle (scripts/build_web_assets.sh); CI's web job builds it.
"""

import csv
import gzip
import json
from pathlib import Path

import numpy as np
import pytest

from geo_analyzer.analyses import run
from geo_analyzer.bundle import read_bundle

REPO = Path(__file__).parents[1]
BUNDLE = REPO / "web/public/data/GSE10072"
REFERENCE = REPO / "tests/reference/limma_gse10072.csv.gz"
PRIORS = REPO / "tests/reference/limma_gse10072.json"

pytestmark = pytest.mark.skipif(
    not (BUNDLE / "manifest.json").exists(),
    reason="needs the GSE10072 bundle: run scripts/build_web_assets.sh",
)

TUMOR_VS_NORMAL = {"trait": "tissue", "group_a": "normal", "group_b": "tumor"}
# Each comparison's columns in limma's file.
COMPARISONS = {
    "tumor-vs-normal": (False, "logFC", "t"),
    "tumor-vs-normal-paired": (True, "logFC_paired", "t_paired"),
}


@pytest.fixture(scope="module")
def bundle():
    return read_bundle({path.name: path.read_bytes() for path in BUNDLE.iterdir()})


@pytest.fixture(scope="module")
def limma():
    if not (REFERENCE.exists() and PRIORS.exists()):
        pytest.fail("limma's values are missing: run Rscript scripts/limma_reference.R")
    with gzip.open(REFERENCE, "rt", newline="") as file:
        rows = list(csv.DictReader(file))
    columns = {
        key: np.array([float(row[key]) for row in rows]) for key in rows[0] if key != "gene_id"
    }
    return [row["gene_id"] for row in rows], columns, json.loads(PRIORS.read_text())


def moderated(bundle, name):
    paired = COMPARISONS[name][0]
    kwargs = {**TUMOR_VS_NORMAL, "paired": paired, "method": "moderated"}
    return json.loads(run(bundle, "compare", kwargs))


@pytest.mark.parametrize("name", COMPARISONS)
def test_moderated_t_meets_the_prds_check_against_limma(bundle, limma, name):
    gene_ids, columns, _ = limma
    _, log2fc, t = COMPARISONS[name]
    result = moderated(bundle, name)
    assert gene_ids == bundle.genes["gene_id"]
    assert np.corrcoef(result["t"], columns[t])[0, 1] >= 0.999
    assert np.corrcoef(result["log2fc"], columns[log2fc])[0, 1] >= 0.999
    # Every gene has the same df (no missing values), so limma's p ranks genes as |t| does.
    top = np.argsort(np.array(result["p"]), kind="stable")[:100]
    limma_top = np.argsort(-np.abs(columns[t]), kind="stable")[:100]
    assert set(top) == set(limma_top)


@pytest.mark.parametrize("name", COMPARISONS)
def test_moderated_t_gives_limmas_numbers(bundle, limma, name):
    _, columns, priors = limma
    paired, log2fc, t = COMPARISONS[name]
    result = moderated(bundle, name)
    np.testing.assert_allclose(result["t"], columns[t], rtol=1e-6)
    np.testing.assert_allclose(result["log2fc"], columns[log2fc], rtol=1e-6, atol=1e-9)
    prior = priors[name]
    assert result["prior"]["df"] == pytest.approx(prior["df_prior"], rel=1e-6)
    # Paired, Python squeezes the differences' variance; limma's ~patient + group residual
    # variance is half of it.
    scale = 2 if paired else 1
    assert result["prior"]["variance"] == pytest.approx(scale * prior["s2_prior"], rel=1e-6)
