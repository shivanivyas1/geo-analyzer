"""Prepare any GEO series from its downloaded bytes, with the series' own sample fields.

The demo (GSE10072) has hand-written metadata rules (``metadata.py``). A series opened by
accession has none: its samples keep the fields GEO lists, as written (decision D6), and the
user picks the groups. This module finds what the app needs to start:

* the sample fields: the source name, then each characteristic, in file order;
* the patient field: the field whose values each name the two samples of one patient;
* the traits (fields worth comparing or coloring by) and a default comparison.

It runs in the browser (Pyodide, with pandas) and at build time alike, and takes bytes,
never URLs.
"""

from __future__ import annotations

import gzip
import io
import re
from collections.abc import Mapping
from dataclasses import dataclass

import numpy as np
import pandas as pd

from geo_analyzer.annotation import classify_probes, collapse_to_genes, summarize_annotation
from geo_analyzer.bundle import sha256_hex
from geo_analyzer.config import DEFAULT_COLLAPSE_METHOD, MIN_SAMPLES_PER_GROUP
from geo_analyzer.export import bundle_files
from geo_analyzer.geo_parse import (
    SERIES_TABLE_BEGIN,
    SERIES_TABLE_END,
    parse_metadata_line,
    parse_platform_annotation,
    parse_series_matrix,
)
from geo_analyzer.prepare import PreparedDataset
from geo_analyzer.preprocessing import check_log_scale, log2_transform
from geo_analyzer.validation import ValidationError, validate_expression, validate_sample_matching

# A group whose name contains one of these words is the reference group (A) by default.
REFERENCE_WORDS = ("normal", "control", "healthy", "adjacent", "non-tumor")
# Column names the bundle's sample table already uses.
TAKEN_NAMES = ("sample_id", "title", "patient_id")
HUMAN = "Homo sapiens"


class UnsupportedSeriesError(ValueError):
    """A series this app can't open; the message says why, for the page to show."""


# ------------------------------------------------------------------ sample fields


def sample_fields(fields: pd.DataFrame, characteristics: pd.DataFrame) -> pd.DataFrame:
    """The source name, then the characteristics in file order, values as written.

    Values are stripped and "" is missing; "n/a" and the like stay values. A field whose
    every present value is a number becomes numeric. A name already taken gets " (2)".
    """
    columns: dict[str, pd.Series] = {}

    def add(name: str, values: pd.Series) -> None:
        unique, n = name, 1
        while unique in TAKEN_NAMES or unique in columns:
            n += 1
            unique = f"{name} ({n})"
        columns[unique] = _clean(values)

    if "source_name_ch1" in fields.columns:
        add("source name", fields["source_name_ch1"])
    for name in characteristics.columns:
        add(str(name), characteristics[name])
    return pd.DataFrame(columns, index=fields.index)


def _clean(values: pd.Series) -> pd.Series:
    text = [None if pd.isna(value) else str(value).strip() or None for value in values]
    present = [value for value in text if value is not None]
    numbers = pd.to_numeric(pd.Series(present, dtype=object), errors="coerce")
    # Only finite numbers: "inf" stays text, since JSON has no infinity.
    if present and not numbers.isna().any() and np.isfinite(numbers.astype(float)).all():
        return pd.to_numeric(pd.Series(text, index=values.index, dtype=object))
    return pd.Series(text, index=values.index, dtype=object)


def _is_numeric(values: pd.Series) -> bool:
    return pd.api.types.is_numeric_dtype(values)


def find_patient_field(table: pd.DataFrame) -> str | None:
    """The field linking a patient's samples: at least 3 values each shared by exactly 2
    samples, and none by more. The most shared values wins; ties go to file order."""
    best, best_shared = None, 0
    for name in table.columns:
        counts = table[name].dropna().value_counts()
        if (counts > 2).any():
            continue
        shared = int((counts == 2).sum())
        if shared >= 3 and shared > best_shared:
            best, best_shared = name, shared
    return best


def trait_fields(table: pd.DataFrame, patient: str | None) -> list[str]:
    """Fields with at least two values, except text fields whose values are all unique,
    and the patient field."""
    traits = []
    for name in table.columns:
        values = table[name].dropna()
        if name == patient or values.nunique() < 2:
            continue
        if not _is_numeric(table[name]) and values.is_unique:
            continue
        traits.append(name)
    return traits


def default_comparison(table: pd.DataFrame, traits: list[str]) -> dict | None:
    """The comparison the app starts on, as ``compare``'s arguments, or None.

    The first text trait with exactly two values of at least 3 samples each; failing that,
    the two largest values of the first text trait with at least two such values.
    """
    text = [name for name in traits if not _is_numeric(table[name])]
    counts = {name: table[name].dropna().value_counts() for name in text}
    for name in text:
        if len(counts[name]) == 2 and (counts[name] >= MIN_SAMPLES_PER_GROUP).all():
            return _comparison(name, *counts[name].index)
    for name in text:
        big = counts[name][counts[name] >= MIN_SAMPLES_PER_GROUP]
        if len(big) >= 2:
            largest = sorted(big.items(), key=lambda item: (-item[1], item[0]))[:2]
            return _comparison(name, largest[0][0], largest[1][0])
    return None


def _comparison(trait: str, first: str, second: str) -> dict:
    reference = [v for v in (first, second) if any(w in v.lower() for w in REFERENCE_WORDS)]
    group_a = reference[0] if len(reference) == 1 else min(first, second)
    group_b = second if group_a == first else first
    return {
        "trait": trait,
        "group_a": group_a,
        "group_b": group_b,
        "subset": None,
        "paired": False,
        "excluded": [],
    }


def comparison_id(kwargs: Mapping) -> str:
    """A comparison's id for file names and links, e.g. "lung-tumor-vs-normal-lung"."""
    parts = [kwargs["group_b"], "vs", kwargs["group_a"], *(kwargs.get("subset") or {}).values()]
    if kwargs.get("paired"):
        parts.append("paired")
    return re.sub(r"[^a-z0-9]+", "-", "-".join(str(p) for p in parts).lower()).strip("-")


def sample_metadata(
    table: pd.DataFrame, titles: pd.Series | None
) -> tuple[pd.DataFrame, str | None, list[str], dict | None]:
    """The bundle's sample table from the sample fields: titles (when there are any), the
    patient ID, then every field. Also returns the patient field, traits and default
    comparison."""
    patient = find_patient_field(table)
    traits = trait_fields(table, patient)
    default = default_comparison(table, traits)
    metadata = pd.DataFrame(index=table.index)
    if titles is not None:
        metadata["title"] = titles
    if patient is not None:
        metadata["patient_id"] = table[patient].map(lambda v: None if pd.isna(v) else str(v))
    return pd.concat([metadata, table], axis=1), patient, traits, default


# --------------------------------------------------------------- series header


@dataclass(frozen=True)
class SeriesHeader:
    accession: str
    title: str
    platforms: list[str]
    organisms: list[str]
    channel_counts: list[str]
    has_values: bool
    pubmed_ids: list[str]


def read_header(series: bytes) -> SeriesHeader:
    """The series facts this app checks, read without parsing the value table."""
    if series[:2] == b"\x1f\x8b":
        stream = io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(series)), errors="replace")
    else:
        stream = io.StringIO(series.decode("utf-8", errors="replace"))
    found: dict[str, list[str]] = {}
    has_values = False
    for line in stream:
        marker = line.strip().lower()
        if marker == SERIES_TABLE_BEGIN:
            next(stream, None)  # the table's header row
            row = next(stream, "")
            has_values = row.strip() != "" and row.strip().lower() != SERIES_TABLE_END
            break
        if line.startswith("!"):
            key, values = parse_metadata_line(line)
            found.setdefault(key, []).extend(values)
    return SeriesHeader(
        accession=(found.get("Series_geo_accession") or [""])[0],
        title=(found.get("Series_title") or [""])[0],
        platforms=found.get("Series_platform_id", []),
        organisms=list(
            dict.fromkeys(
                found.get("Sample_organism_ch1", []) + found.get("Sample_organism_ch2", [])
            )
        ),
        channel_counts=list(dict.fromkeys(found.get("Sample_channel_count", []))),
        has_values=has_values,
        pubmed_ids=found.get("Series_pubmed_id", []),
    )


def check_supported(header: SeriesHeader) -> None:
    """Raise ``UnsupportedSeriesError`` with the page's message when the series can't be opened."""
    acc = header.accession
    if len(header.platforms) > 1:
        raise UnsupportedSeriesError(
            f"{acc} has a separate file for each platform ({', '.join(header.platforms)}). "
            "Series with several platforms aren't supported yet."
        )
    if any(organism != HUMAN for organism in header.organisms):
        raise UnsupportedSeriesError(
            f"{acc} is from {' and '.join(header.organisms)}. Only human series are supported, "
            "because the pathway gene sets are human."
        )
    if "2" in header.channel_counts:
        raise UnsupportedSeriesError(
            f"{acc} uses two-colour arrays, which measure ratios between samples. "
            "Only one-colour arrays are supported."
        )
    if not header.has_values:
        raise UnsupportedSeriesError(
            f"{acc} has no expression values in its series matrix. RNA-seq series usually "
            "keep them in separate files, which this app can't read yet."
        )


# ------------------------------------------------------------------ preparation


def prepare_series(
    accession: str,
    series: bytes,
    annotation: bytes,
    *,
    collapse_method: str = DEFAULT_COLLAPSE_METHOD,
) -> PreparedDataset:
    """Parse, check and annotate a downloaded series. Raises ``UnsupportedSeriesError`` or
    ``ValidationError``."""
    header = read_header(series)
    if header.accession != accession:
        raise UnsupportedSeriesError(
            f"The downloaded file is for {header.accession}, not {accession}."
        )
    check_supported(header)
    matrix = parse_series_matrix(series)
    platform = header.platforms[0]
    annot = parse_platform_annotation(annotation)

    table = sample_fields(matrix.fields, matrix.characteristics)
    metadata, patient, traits, default = sample_metadata(
        table, matrix.fields.get("title", pd.Series(dtype=object))
    )

    expression = matrix.expression
    report = validate_expression(expression).merge(validate_sample_matching(expression, metadata))
    if not report.ok:
        raise ValidationError(report)
    metadata = metadata.loc[expression.columns]

    found = int(expression.index.isin(annot.table["probe_id"]).sum())
    total = len(expression.index)
    if found < total / 2:
        raise UnsupportedSeriesError(
            f"Only {found:,} of {total:,} probes of {accession} are in {platform}'s annotation, "
            "so the series can't be matched to genes."
        )

    log_check = check_log_scale(expression)
    if log_check.needs_log2:
        probe_expression, n_non_positive = log2_transform(expression)
    else:
        probe_expression, n_non_positive = expression, 0
    probes = classify_probes(probe_expression.index, annot.table)
    collapse = collapse_to_genes(probe_expression, probes, method=collapse_method)

    summary = {
        "accession": accession,
        "title": header.title,
        "platform": platform,
        "pubmed_ids": header.pubmed_ids,
        "annotation_file": {"platform": annot.platform, "title": annot.title, "date": annot.date},
        "samples": int(len(metadata)),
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
        "patient_field": patient,
        "sample_fields": list(table.columns),
        "traits": traits,
        "default_comparison": default,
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


def source_record(url: str, file: str, data: bytes) -> dict:
    """A downloaded input file's record for the manifest."""
    return {"url": url, "file": file, "bytes": len(data), "sha256": sha256_hex(data)}


def series_bundle(
    prepared: PreparedDataset, gene_sets: Mapping[str, list[str]], sources: Mapping
) -> tuple[dict, dict[str, bytes]]:
    """The bundle of a prepared series, made in memory: its manifest and files.

    ``sources`` is ``{"series_matrix": record, "annotation": {platform: record}}``, each
    record made by ``source_record``.
    """
    summary = prepared.summary
    ids = summary["pubmed_ids"]
    facts = {
        "accession": summary["accession"],
        "title": summary["title"],
        "platform": summary["platform"],
        "pubmed_ids": ids,
        "origin": "browser",
        "traits": summary["traits"],
        "sample_fields": summary["sample_fields"],
        "patient_field": summary["patient_field"],
        "source": dict(sources),
        "preparation": {
            key: summary[key]
            for key in (
                "annotation_file",
                "log_scale",
                "collapse_method",
                "annotation",
                "validation_warnings",
            )
        },
        "citation": f"{summary['title']}. PubMed {', '.join(ids)}" if ids else summary["title"],
    }
    default = summary["default_comparison"]
    comparisons = {comparison_id(default): default} if default else {}
    return bundle_files(
        prepared.metadata,
        prepared.gene_expression,
        prepared.genes,
        facts,
        gene_sets,
        comparisons,
    )
