"""Shared test setup.

Tests run offline by default. Tests marked ``@pytest.mark.network`` download real data from
NCBI GEO and only run with ``pytest --run-network``.
"""

import gzip
from pathlib import Path

import pytest

from geo_analyzer.config import HALLMARK_GMT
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
def export_mini():
    """``export_bundle`` with the repository's Hallmark file, wherever pytest runs from."""

    def export(processed: Path, out: Path) -> dict:
        return export_bundle(processed, out, gene_sets_file=REPO / HALLMARK_GMT)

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
