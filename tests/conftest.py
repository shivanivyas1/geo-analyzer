"""Shared test setup.

Tests run offline by default. Tests marked ``@pytest.mark.network`` download real data from
NCBI GEO and only run with ``pytest --run-network``.
"""

import gzip
from pathlib import Path

import numpy as np
import pytest

from geo_analyzer.bundle import Bundle
from geo_analyzer.config import HALLMARK_GMT, PRECOMPUTED_COMPARISONS
from geo_analyzer.export import export_bundle
from geo_analyzer.fetch import fetch_series
from geo_analyzer.prepare import prepare_dataset, write_prepared

FIXTURES = Path(__file__).parent / "fixtures"
REPO = Path(__file__).parents[1]


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption(
        "--run-network",
        action="store_true",
        help="also run tests that download real data from NCBI GEO",
    )


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    if config.getoption("--run-network"):
        return
    skip_network = pytest.mark.skip(reason="needs internet; run with --run-network")
    for item in items:
        if "network" in item.keywords:
            item.add_marker(skip_network)


@pytest.fixture
def mini_matrix_text() -> str:
    """A tiny synthetic series matrix shaped like GSE10072 (6 samples, 8 probes)."""
    return (FIXTURES / "gse10072_mini_series_matrix.txt").read_text()


@pytest.fixture
def mini_annot_text() -> str:
    """A tiny synthetic GPL96 annotation file (7 probes)."""
    return (FIXTURES / "gpl96_mini.annot").read_text()


def make_geo_mirror(root: Path, matrix_text: str, annot_text: str) -> str:
    """Write GSE10072/GPL96 files into GEO's folder layout under ``root``; return a file:// URL.

    Lets download code run for real, offline, with the same URLs it builds for NCBI.
    """
    files = {
        "series/GSE10nnn/GSE10072/matrix/GSE10072_series_matrix.txt.gz": matrix_text,
        "platforms/GPLnnn/GPL96/annot/GPL96.annot.gz": annot_text,
    }
    for relative_path, text in files.items():
        path = root / relative_path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(gzip.compress(text.encode()))
    return root.as_uri()


@pytest.fixture
def geo_mirror(tmp_path: Path, mini_matrix_text: str, mini_annot_text: str) -> str:
    """A local GEO copy holding the mini fixtures, as a file:// base URL."""
    return make_geo_mirror(tmp_path / "geo_mirror", mini_matrix_text, mini_annot_text)


@pytest.fixture
def mini_comparisons() -> dict:
    """The mini data has only 2 complete pairs, so it gets the unpaired comparison only."""
    return {"tumor-vs-normal": PRECOMPUTED_COMPARISONS["GSE10072"]["tumor-vs-normal"]}


@pytest.fixture
def export_mini(mini_comparisons):
    """``export_bundle`` with the repository's Hallmark file, wherever pytest runs from."""

    def export(processed: Path, out: Path) -> dict:
        return export_bundle(
            processed, out, gene_sets_file=REPO / HALLMARK_GMT, comparisons=mini_comparisons
        )

    return export


@pytest.fixture
def mini_bundle_dir(tmp_path: Path, geo_mirror: str, export_mini) -> Path:
    """The mini fixture fetched, prepared and exported as a web bundle."""
    fetch_series("GSE10072", tmp_path / "raw", base_url=geo_mirror)
    write_prepared(
        prepare_dataset("GSE10072", tmp_path / "raw"), tmp_path / "processed" / "GSE10072"
    )
    export_mini(tmp_path / "processed" / "GSE10072", tmp_path / "bundle")
    return tmp_path / "bundle"


@pytest.fixture
def toy_bundle() -> Bundle:
    """6 patients, each with a tumor and a normal sample; 40 genes. Genes 1-10 are 2 log2
    units higher in tumors; gene 40 is the same everywhere, so it can't be tested."""
    rng = np.random.default_rng(42)
    matrix = rng.normal(8.0, 0.3, (40, 12))
    matrix[:10, 0::2] += 2.0  # even columns are the tumors
    matrix[39] = 5.0
    samples = {
        "sample_id": [f"s{i}" for i in range(1, 13)],
        "patient_id": [f"p{i // 2 + 1}" for i in range(12)],
        "tissue": ["tumor", "normal"] * 6,
        "smoking": ["current"] * 6 + ["never"] * 6,
        "age": [50 + 2 * (i // 2) for i in range(12)],
    }
    genes = {
        "gene_id": [str(i) for i in range(1, 41)],
        "gene_symbol": [f"G{i}" for i in range(1, 41)],
    }
    gene_sets = {
        "SET_UP": [str(i) for i in range(1, 13)],  # genes 1-10 plus two unchanged ones
        "SET_OTHER": [str(i) for i in range(20, 36)],
    }
    manifest = {
        "accession": "TOY",
        "n_genes": 40,
        "n_samples": 12,
        "traits": ["tissue", "smoking", "age"],
    }
    return Bundle(
        manifest=manifest, matrix=matrix, samples=samples, genes=genes, gene_sets=gene_sets
    )
