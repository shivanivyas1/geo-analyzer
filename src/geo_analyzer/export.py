"""Write a prepared dataset as the data bundle the web app downloads.

    data/processed/<accession>/  ─►  manifest.json, expression.f32, samples.json, genes.json
    data/genesets/<Hallmark>.gmt ─►  gene_sets.json
    the analyses, run on those   ─►  qc.json, pca.json, compare.<id>.json, pathways.<id>.json

The format is described in ``geo_analyzer.bundle``. The results are computed by
``geo_analyzer.analyses.run`` on the bundle as ``read_bundle`` returns it, so they come from
the same float32 values the browser gets. Nothing written holds a timestamp, so exporting the
same prepared data again gives byte-identical files.
"""

from __future__ import annotations

import json
import platform
from collections.abc import Mapping
from pathlib import Path

import numpy as np
import pandas as pd
import scipy

from geo_analyzer import __version__
from geo_analyzer.analyses import run
from geo_analyzer.bundle import (
    BUNDLE_FORMAT_VERSION,
    GENE_SETS_FILE,
    GENES_FILE,
    MANIFEST_FILE,
    MATRIX_DTYPE,
    MATRIX_FILE,
    SAMPLES_FILE,
    read_bundle,
    sha256_hex,
)
from geo_analyzer.config import (
    DATASET_CITATIONS,
    DEFAULT_FDR,
    DEFAULT_LOG2FC,
    GENE_SET_MAX,
    GENE_SET_MIN,
    HALLMARK,
    HALLMARK_GMT,
    PRECOMPUTED_COMPARISONS,
    TRAITS,
)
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
# How the data was prepared (M1), copied unchanged from summary.json for the Data step.
PREPARATION_FIELDS = (
    "annotation_file",
    "log_scale",
    "collapse_method",
    "annotation",
    "validation_warnings",
)
GENE_COLUMNS = ["gene_symbol", "gene_title", "probe_id"]


def export_bundle(
    processed_dir: Path,
    out_dir: Path,
    gene_sets_file: Path = HALLMARK_GMT,
    comparisons: Mapping[str, Mapping] | None = None,
) -> dict:
    """Write the bundle for one prepared dataset into ``out_dir``; return its manifest.

    ``gene_sets_file`` must be the Hallmark GMT file named in config (checked by SHA-256).
    ``comparisons`` maps an id to ``compare``'s arguments; None means the dataset's
    entry in ``PRECOMPUTED_COMPARISONS``. The first one is the app's default comparison.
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

    facts = {
        **{field: summary[field] for field in SUMMARY_FIELDS},
        "origin": "build",
        "traits": [trait for trait in TRAITS if trait in metadata.columns],
        "source": _without_download_times(summary["inputs"]),
        "preparation": {
            **{field: summary[field] for field in PREPARATION_FIELDS},
            # Only datasets with a smoking trait have this table.
            **{key: summary[key] for key in ("smoking_by_tissue",) if key in summary},
        },
        "citation": DATASET_CITATIONS.get(summary["accession"]),
    }
    facts["sample_fields"] = facts["traits"]
    if comparisons is None:
        comparisons = PRECOMPUTED_COMPARISONS.get(summary["accession"], {})
    manifest, files = bundle_files(metadata, expression, genes, facts, gene_sets, comparisons)

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        if name != MANIFEST_FILE:
            (out / name).write_bytes(data)
    # The manifest goes last: an export that stops halfway leaves no manifest behind.
    (out / MANIFEST_FILE).write_bytes(files[MANIFEST_FILE])
    return manifest


def bundle_files(
    metadata: pd.DataFrame,
    expression: pd.DataFrame,
    genes: pd.DataFrame,
    facts: Mapping[str, object],
    gene_sets: Mapping[str, list[str]],
    comparisons: Mapping[str, Mapping],
) -> tuple[dict, dict[str, bytes]]:
    """Build a bundle in memory: its manifest and every file, manifest.json included.

    ``facts`` holds the manifest entries the caller knows (accession, title, platform,
    origin, traits, sample_fields, source, preparation, citation, ...). This adds the
    format, sizes, checksums, software versions and the precomputed results.
    """
    contents = {
        MATRIX_FILE: expression.to_numpy(dtype=np.float64).astype(MATRIX_DTYPE).tobytes(order="C"),
        SAMPLES_FILE: _compact_json(columns(metadata)),
        GENES_FILE: _compact_json(columns(genes.loc[expression.index, GENE_COLUMNS])),
        GENE_SETS_FILE: _compact_json(
            {"name": list(gene_sets), "gene_ids": list(gene_sets.values())}
        ),
    }
    manifest = {
        "format_version": BUNDLE_FORMAT_VERSION,
        **facts,
        "n_genes": int(expression.shape[0]),
        "n_samples": int(expression.shape[1]),
        "matrix": {
            "file": MATRIX_FILE,
            "dtype": "float32",
            "byte_order": "little",
            "rows": "genes",
            "columns": "samples",
        },
        "gene_sets": {
            **HALLMARK,
            "file": GENE_SETS_FILE,
            "min_size": GENE_SET_MIN,
            "max_size": GENE_SET_MAX,
        },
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
    }

    bundle = read_bundle({MANIFEST_FILE: _manifest_bytes(manifest), **contents})
    results = {}
    manifest["results"] = []
    for result_id, function, kwargs in _planned_results(comparisons):
        file = "{}.json".format(function if result_id == "default" else f"{function}.{result_id}")
        results[file] = run(bundle, function, kwargs).encode()
        manifest["results"].append(
            {
                "id": result_id,
                "function": function,
                "kwargs": kwargs,
                "file": file,
                "bytes": len(results[file]),
                "sha256": sha256_hex(results[file]),
            }
        )
    manifest["default_comparison"] = next(iter(comparisons), None)
    return manifest, {**contents, **results, MANIFEST_FILE: _manifest_bytes(manifest)}


def describe_results(out_dir: Path, manifest: dict) -> list[str]:
    """One line per precomputed quality and pathway result, for the command line."""
    lines = []
    for result in manifest["results"]:
        data = json.loads((Path(out_dir) / result["file"]).read_text())
        if result["function"] == "qc":
            flagged = [
                s for s, flag in zip(data["sample_id"], data["outlier"], strict=True) if flag
            ]
            line = f"quality: {len(flagged)} possible outlier{'' if len(flagged) == 1 else 's'}"
            lines.append(f"{line} ({', '.join(flagged)})" if flagged else line)
        elif result["function"] == "pathways":
            changed, table = data["changed"], data["all"]
            significant = sum(q is not None and q < DEFAULT_FDR for q in table["fdr"])
            lines.append(
                f"{result['id']}: {data['background']:,} genes tested, "
                f"{changed['all']:,} changed ({changed['up']:,} up, {changed['down']:,} down); "
                f"{significant} of {len(table['name'])} gene sets at FDR < {DEFAULT_FDR:g}"
            )
    return lines


def _planned_results(comparisons: Mapping[str, Mapping]) -> list[tuple[str, str, dict]]:
    """(id, function, kwargs) of every precomputed result, in file order."""
    planned = [("default", "qc", {"excluded": []}), ("default", "pca", {"excluded": []})]
    for comparison_id, kwargs in comparisons.items():
        planned.append((comparison_id, "compare", dict(kwargs)))
        pathway_kwargs = {"comparison": dict(kwargs), "fdr": DEFAULT_FDR, "log2fc": DEFAULT_LOG2FC}
        planned.append((comparison_id, "pathways", pathway_kwargs))
    return planned


def _manifest_bytes(manifest: dict) -> bytes:
    return (json.dumps(manifest, indent=2, sort_keys=True) + "\n").encode()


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
