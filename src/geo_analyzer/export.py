"""Write a prepared dataset as the data bundle the web app downloads.

    data/processed/<accession>/  ─►  manifest.json, expression.f32, samples.json, genes.json
    data/genesets/<Hallmark>.gmt ─►  gene_sets.json

The format is described in ``geo_analyzer.bundle``. Nothing written holds a timestamp, so
exporting the same prepared data again gives byte-identical files.
"""

from __future__ import annotations

import json
import platform
from pathlib import Path

import numpy as np
import pandas as pd
import scipy

from geo_analyzer import __version__
from geo_analyzer.bundle import (
    BUNDLE_FORMAT_VERSION,
    GENE_SETS_FILE,
    GENES_FILE,
    MANIFEST_FILE,
    MATRIX_DTYPE,
    MATRIX_FILE,
    SAMPLES_FILE,
    sha256_hex,
)
from geo_analyzer.config import HALLMARK, HALLMARK_GMT, TRAITS
from geo_analyzer.genesets import parse_gmt

# Copied unchanged from summary.json into the manifest.
SUMMARY_FIELDS = (
    "accession",
    "title",
    "platform",
    "pubmed_ids",
    "tissue_counts",
    "patients",
    "complete_pairs",
)


def export_bundle(processed_dir: Path, out_dir: Path, gene_sets_file: Path = HALLMARK_GMT) -> dict:
    """Write the bundle for one prepared dataset into ``out_dir``; return its manifest.

    ``gene_sets_file`` must be the Hallmark GMT file named in config (checked by SHA-256).
    """
    folder = Path(processed_dir)
    if not (folder / "summary.json").exists():
        raise FileNotFoundError(
            f"No prepared data in {folder}. Run first: python -m geo_analyzer prepare {folder.name}"
        )
    gmt = Path(gene_sets_file).read_bytes()
    if sha256_hex(gmt) != HALLMARK["sha256"]:
        raise ValueError(
            f"{gene_sets_file} is not the Hallmark {HALLMARK['version']} file (checksum mismatch)."
        )
    gene_sets = parse_gmt(gmt.decode())
    summary = json.loads((folder / "summary.json").read_text())
    metadata = pd.read_csv(folder / "metadata.csv", index_col="sample_id")
    # Entrez IDs are labels, not numbers: read them as text.
    expression = pd.read_csv(
        folder / "expression_genes.csv.gz", index_col="gene_id", dtype={"gene_id": str}
    )
    genes = pd.read_csv(folder / "genes.csv", index_col="gene_id", dtype={"gene_id": str})

    if list(expression.columns) != list(metadata.index):
        raise ValueError("The expression columns are not in the same order as metadata.csv")
    missing = expression.index.difference(genes.index)
    if len(missing) > 0:
        raise ValueError(f"genes.csv lacks {len(missing)} genes of the matrix, e.g. {missing[0]}")

    contents = {
        MATRIX_FILE: expression.to_numpy(dtype=np.float64).astype(MATRIX_DTYPE).tobytes(order="C"),
        SAMPLES_FILE: _compact_json(columns(metadata)),
        GENES_FILE: _compact_json(columns(genes.loc[expression.index, ["gene_symbol"]])),
        GENE_SETS_FILE: _compact_json(
            {"name": list(gene_sets), "gene_ids": list(gene_sets.values())}
        ),
    }
    manifest = {
        "format_version": BUNDLE_FORMAT_VERSION,
        **{field: summary[field] for field in SUMMARY_FIELDS},
        "n_genes": int(expression.shape[0]),
        "n_samples": int(expression.shape[1]),
        "matrix": {
            "file": MATRIX_FILE,
            "dtype": "float32",
            "byte_order": "little",
            "rows": "genes",
            "columns": "samples",
        },
        "traits": [trait for trait in TRAITS if trait in metadata.columns],
        "gene_sets": {**HALLMARK, "file": GENE_SETS_FILE},
        "files": {
            name: {"bytes": len(data), "sha256": sha256_hex(data)}
            for name, data in contents.items()
        },
        "software": {
            "geo_analyzer": __version__,
            "numpy": np.__version__,
            "pandas": pd.__version__,
            "python": platform.python_version(),
            "scipy": scipy.__version__,
        },
        "source": _without_download_times(summary["inputs"]),
    }

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for name, data in contents.items():
        (out / name).write_bytes(data)
    # The manifest goes last: an export that stops halfway leaves no manifest behind.
    (out / MANIFEST_FILE).write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
    return manifest


def columns(frame: pd.DataFrame) -> dict[str, list]:
    """A table as one list per column, the index first; missing values become None."""
    table = frame.reset_index()
    return {
        str(name): [None if pd.isna(value) else value for value in table[name].tolist()]
        for name in table.columns
    }


def _compact_json(value: object) -> bytes:
    return json.dumps(value, separators=(",", ":"), allow_nan=False).encode()


def _without_download_times(inputs: dict) -> dict:
    """The input files' records without ``downloaded_at``, so the bundle holds no timestamps."""
    return {
        key: _without_download_times(value) if isinstance(value, dict) else value
        for key, value in inputs.items()
        if key != "downloaded_at"
    }
