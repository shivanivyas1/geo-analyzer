"""Milestone-1 pipeline step: from downloaded GEO files to clean, validated tables.

    raw files ─► parse ─► standard metadata ─► validate ─► log2 check ─► probes → genes
                                                                              │
    data/processed/<accession>/ ◄─ metadata, expression (probe + gene level), summary

Nothing here touches the network; the input is whatever ``fetch`` downloaded, verified
against the checksums in ``manifest.json``.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd

from geo_analyzer import __version__
from geo_analyzer.annotation import classify_probes, collapse_to_genes, summarize_annotation
from geo_analyzer.config import DEFAULT_COLLAPSE_METHOD
from geo_analyzer.geo_parse import parse_platform_annotation, parse_series_matrix
from geo_analyzer.metadata import harmonize_metadata
from geo_analyzer.preprocessing import LogScaleCheck, check_log_scale, log2_transform
from geo_analyzer.validation import (
    ValidationError,
    ValidationReport,
    find_complete_pairs,
    validate_comparison,
    validate_expression,
    validate_sample_matching,
)

# Every cohort in this project compares tumor with normal tissue, matched by patient.
GROUP_COLUMN, REFERENCE_GROUP, TEST_GROUP, PAIR_COLUMN = "tissue", "normal", "tumor", "patient_id"

# gzip normally stamps the current time into the file; a fixed stamp makes reruns identical.
REPRODUCIBLE_GZIP = {"method": "gzip", "mtime": 0}


@dataclass
class PreparedDataset:
    """A validated, annotated dataset, ready for analysis."""

    accession: str
    metadata: pd.DataFrame  # samples x standard columns, in expression column order
    probe_expression: pd.DataFrame  # probes x samples, log2
    gene_expression: pd.DataFrame  # genes (Entrez ID) x samples, log2
    probes: pd.DataFrame  # every probe with its gene and status
    genes: pd.DataFrame  # every gene with symbol, title and the probe kept
    log_check: LogScaleCheck
    validation: ValidationReport
    summary: dict


def prepare_dataset(
    accession: str, raw_dir: Path, *, collapse_method: str = DEFAULT_COLLAPSE_METHOD
) -> PreparedDataset:
    """Parse, validate and annotate a downloaded series. Raises ``ValidationError`` on errors."""
    folder = Path(raw_dir) / accession
    manifest_path = folder / "manifest.json"
    if not manifest_path.exists():
        raise FileNotFoundError(
            f"No downloaded data for {accession} in {folder}. "
            f"Run first: python -m geo_analyzer fetch {accession}"
        )
    manifest = json.loads(manifest_path.read_text())
    platform = manifest["platforms"][0]
    matrix = parse_series_matrix(
        _read_verified(folder, manifest["files"]["series_matrix"], accession)
    )
    annotation = parse_platform_annotation(
        _read_verified(folder, manifest["files"]["annotation"][platform], accession)
    )
    metadata = harmonize_metadata(accession, matrix.samples)

    report = validate_expression(matrix.expression).merge(
        validate_sample_matching(matrix.expression, metadata)
    )
    if report.ok:
        report = report.merge(
            validate_comparison(
                metadata, GROUP_COLUMN, REFERENCE_GROUP, TEST_GROUP, paired_by=PAIR_COLUMN
            )
        )
    if not report.ok:
        raise ValidationError(report)
    metadata = metadata.loc[matrix.expression.columns]

    log_check = check_log_scale(matrix.expression)
    if log_check.needs_log2:
        probe_expression, n_non_positive = log2_transform(matrix.expression)
    else:
        probe_expression, n_non_positive = matrix.expression, 0

    probes = classify_probes(probe_expression.index, annotation.table)
    collapse = collapse_to_genes(probe_expression, probes, method=collapse_method)
    pairs = find_complete_pairs(metadata, GROUP_COLUMN, REFERENCE_GROUP, TEST_GROUP, PAIR_COLUMN)

    summary = {
        "accession": accession,
        "title": matrix.series.get("title", [""])[0],
        "platform": platform,
        "pubmed_ids": matrix.series.get("pubmed_id", []),
        "annotation_file": {
            "platform": annotation.platform,
            "title": annotation.title,
            "date": annotation.date,
        },
        "samples": int(len(metadata)),
        "tissue_counts": _counts(metadata[GROUP_COLUMN]),
        "patients": int(metadata[PAIR_COLUMN].nunique()),
        "complete_pairs": int(len(pairs)),
        "smoking_by_tissue": {
            tissue: _counts(group["smoking"]) for tissue, group in metadata.groupby(GROUP_COLUMN)
        },
        "log_scale": {
            "needs_log2": log_check.needs_log2,
            "transformed": log_check.needs_log2,
            "non_positive_values_set_missing": n_non_positive,
            "quantiles": log_check.quantiles,
            "explanation": log_check.explanation,
        },
        "collapse_method": collapse_method,
        "annotation": summarize_annotation(probes, collapse),
        "validation_warnings": report.warnings,
        "inputs": manifest["files"],
        "tool": f"geo-analyzer {__version__}",
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
    }
    return PreparedDataset(
        accession=accession,
        metadata=metadata,
        probe_expression=probe_expression,
        gene_expression=collapse.expression,
        probes=probes,
        genes=collapse.genes,
        log_check=log_check,
        validation=report,
        summary=summary,
    )


def write_prepared(prepared: PreparedDataset, out_dir: Path) -> None:
    """Write the processed tables (CSV, gzip for the large ones) and ``summary.json``."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    prepared.metadata.to_csv(out / "metadata.csv")
    prepared.probe_expression.to_csv(
        out / "expression_probes.csv.gz", compression=REPRODUCIBLE_GZIP
    )
    prepared.gene_expression.to_csv(out / "expression_genes.csv.gz", compression=REPRODUCIBLE_GZIP)
    prepared.probes.to_csv(out / "probes.csv")
    prepared.genes.to_csv(out / "genes.csv")
    (out / "summary.json").write_text(json.dumps(prepared.summary, indent=2) + "\n")


def format_summary(summary: dict) -> str:
    """A short human-readable description of a prepared dataset."""
    tissues = ", ".join(f"{name} {count}" for name, count in summary["tissue_counts"].items())
    smoking = " | ".join(
        f"{tissue}: " + ", ".join(f"{status} {n}" for status, n in counts.items())
        for tissue, counts in summary["smoking_by_tissue"].items()
    )
    a = summary["annotation"]
    scale = summary["log_scale"]
    lines = [
        f"{summary['accession']}: {summary['title']}",
        f"Platform {summary['platform']} (annotation dated {summary['annotation_file']['date']})",
        f"Samples: {summary['samples']} ({tissues}) from {summary['patients']} patients",
        f"Complete tumor/normal pairs: {summary['complete_pairs']}",
        f"Smoking by tissue: {smoking}",
        f"Scale: {scale['explanation']} "
        + ("Applied log2." if scale["transformed"] else "No transform."),
        f"Probes: {a['probes_total']:,} -> genes: {a['genes']:,}",
        f"  one gene: {a['probes_unique_gene']:,}"
        f" | several genes: {a['probes_multi_gene']:,}"
        f" | no gene: {a['probes_unannotated']:,}"
        f" | not in annotation: {a['probes_not_in_annotation']:,}"
        f" | control: {a['probes_control']:,}",
        "  extra probes of an already-covered gene (dropped): "
        f"{a['probes_dropped_by_collapsing']:,}",
        "Warnings: " + ("; ".join(summary["validation_warnings"]) or "none"),
    ]
    return "\n".join(lines)


def _read_verified(folder: Path, record: dict, accession: str) -> bytes:
    """Read a downloaded file and check it still matches the checksum taken at download."""
    path = folder / record["file"]
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != record["sha256"]:
        raise ValueError(
            f"{path.name} has changed since it was downloaded (checksum mismatch). "
            f"Download it again: python -m geo_analyzer fetch {accession} --force"
        )
    return data


def _counts(values: pd.Series) -> dict[str, int]:
    return {str(key): int(count) for key, count in values.value_counts().sort_index().items()}
