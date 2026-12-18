"""Prepare the user's own files: an expression table and a sample sheet (M8).

The page reads both files and hands their bytes to Python; nothing is sent anywhere. The
table's rows are gene symbols, Entrez Gene IDs or probe IDs of a GEO platform. Symbols and
IDs are matched to genes with NCBI's ``Homo_sapiens.gene_info``, probes with the platform's
annotation. From there on it is M7's path: the sample sheet's columns are the sample fields,
one row per gene is kept (the highest mean), and the bundle is made in memory (decision D22).
"""

from __future__ import annotations

import gzip
import io
from collections.abc import Mapping

import numpy as np
import pandas as pd

from geo_analyzer.annotation import classify_probes, collapse_to_genes, summarize_annotation
from geo_analyzer.config import DEFAULT_COLLAPSE_METHOD
from geo_analyzer.export import bundle_files
from geo_analyzer.geo_parse import parse_platform_annotation
from geo_analyzer.prepare import PreparedDataset
from geo_analyzer.preprocessing import check_log_scale, log2_transform
from geo_analyzer.series import comparison_id, sample_fields, sample_metadata
from geo_analyzer.validation import validate_expression

FILE_DATASET = "file"
ROWS = ("symbol", "entrez", "probe")
MATCHED_BY = {"symbol": "by symbol", "entrez": "by Entrez ID"}
MISSING = {"", "na", "nan", "null", "n/a", "#n/a"}
# Whole numbers this large or larger, and nothing else, are read counts.
COUNTS_MAX = 1000
GENE_INFO_COLUMNS = ["GeneID", "Symbol", "description", "type_of_gene"]


class FileProblemError(ValueError):
    """A file this app can't use; the message says why, for the page to show."""


# ------------------------------------------------------------------ reading


def read_table(data: bytes, name: str, *, numbers: bool = False) -> pd.DataFrame:
    """A CSV or TSV file, optionally gzipped. The first column, as text, is the index; the
    other cells are text, or with ``numbers`` parsed as pandas reads them, the missing-value
    words (``MISSING``) as NaN."""
    if data[:2] == b"\x1f\x8b":
        data = gzip.decompress(data)
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("latin-1")
    first = text.split("\n", 1)[0]
    frame = pd.read_csv(
        io.StringIO(text),
        sep="\t" if "\t" in first else ",",
        **(
            {
                "converters": {0: str},
                "na_values": sorted(
                    MISSING | {m.upper() for m in MISSING} | {"NaN", "N/A", "#N/A", "Na"}
                ),
            }
            if numbers
            else {"dtype": str}
        ),
        keep_default_na=False,
        skip_blank_lines=True,
    )
    if frame.shape[1] < 2:
        raise _not_a_table(name)
    frame.columns = [str(column).strip() for column in frame.columns]
    index = frame.iloc[:, 0].str.strip()
    if (index == "").any():
        raise FileProblemError(f"Some rows of {name} have nothing in the first column.")
    return frame.iloc[:, 1:].set_axis(pd.Index(index, name=None), axis=0)


def _not_a_table(name: str) -> FileProblemError:
    return FileProblemError(
        f"{name} isn't a table of numbers with one row per gene and one column per sample."
    )


def read_expression(data: bytes, name: str) -> pd.DataFrame:
    """The expression table as numbers; empty cells, NA, NaN and null are missing."""
    values = read_table(data, name, numbers=True)
    if all(pd.api.types.is_numeric_dtype(dtype) for dtype in values.dtypes):
        pass  # the usual case, read at C speed
    else:  # find the cell that isn't a number, or a missing-value word in another case
        cells = read_table(data, name).apply(lambda column: column.str.strip())
        missing = cells.apply(lambda column: column.str.lower().isin(MISSING))
        values = cells.apply(pd.to_numeric, errors="coerce")
        bad = values.isna() & ~missing
        if bad.any().any():
            column = bad.any().idxmax()
            cell = cells.loc[bad[column], column].iloc[0]
            raise FileProblemError(
                f"{name} has text where a number should be: '{cell}' in column {column}."
            )
    if values.notna().sum().sum() == 0:
        raise _not_a_table(name)
    return values.astype(float)


def looks_like_counts(values: pd.DataFrame) -> bool:
    present = values.to_numpy()[~np.isnan(values.to_numpy())]
    return bool(
        len(present)
        and (present >= 0).all()
        and (present == np.floor(present)).all()
        and present.max() >= COUNTS_MAX
    )


def _unique_labels(ids: pd.Index) -> pd.Index:
    """Row IDs made unique: a repeated "TP53" becomes "TP53 #2", "TP53 #3"."""
    seen: dict[str, int] = {}
    labels = []
    for row_id in ids:
        seen[row_id] = seen.get(row_id, 0) + 1
        labels.append(row_id if seen[row_id] == 1 else f"{row_id} #{seen[row_id]}")
    return pd.Index(labels)


def _preview(values: list[str]) -> str:
    shown = ", ".join(values[:5])
    return shown + (f" and {len(values) - 5} more" if len(values) > 5 else "")


# ------------------------------------------------------------------ rows to genes


def gene_info_table(data: bytes) -> pd.DataFrame:
    """NCBI's gene_info: GeneID, Symbol and description of each gene, without the
    biological-region entries (they aren't genes)."""
    if data[:2] == b"\x1f\x8b":
        data = gzip.decompress(data)
    table = pd.read_csv(
        io.BytesIO(data), sep="\t", dtype=str, usecols=GENE_INFO_COLUMNS, keep_default_na=False
    )
    return table[table["type_of_gene"] != "biological-region"]


def gene_annotation(labels: pd.Index, ids: pd.Index, info: pd.DataFrame, rows: str) -> pd.DataFrame:
    """An annotation table for ``classify_probes``: each row's gene, or "" when none, and
    the genes joined by "///" when the row names several."""
    key = info["Symbol"].str.upper() if rows == "symbol" else info["GeneID"]
    lookup = ids.str.upper() if rows == "symbol" else ids
    named = key.isin(set(lookup))  # only the genes the table names: grouping is the slow part
    genes = (
        info[named]
        .assign(key=key[named])
        .groupby("key", sort=False)
        .agg(
            gene_id=("GeneID", "///".join),
            gene_symbol=("Symbol", "///".join),
            gene_title=("description", "///".join),
        )
    )
    found = genes.reindex(lookup).fillna("")
    return found.reset_index(drop=True).assign(probe_id=list(labels))


def _check_human_case(ids: pd.Index, annotation: pd.DataFrame, table_name: str) -> None:
    """Mouse and rat symbols (Actb) match human ones (ACTB) when case is ignored. Most
    human symbols are written as NCBI writes them, so a table where most aren't isn't human."""
    matched = annotation["gene_id"] != ""
    exact = [
        row_id in symbols.split("///")
        for row_id, symbols in zip(
            ids[matched], annotation.loc[matched, "gene_symbol"], strict=True
        )
    ]
    if exact and sum(exact) < len(exact) / 2:
        example = next(row_id for row_id, ok in zip(ids[matched], exact, strict=True) if not ok)
        raise FileProblemError(
            f"The gene symbols in {table_name} look like mouse or rat symbols ({example}). "
            "Only human data is supported."
        )


# ------------------------------------------------------------------ preparation


def prepare_files(
    table: bytes,
    table_name: str,
    sheet: bytes,
    sheet_name: str,
    rows: str,
    reference: bytes,
    platform: str | None,
    *,
    reference_date: str = "",
    collapse_method: str = DEFAULT_COLLAPSE_METHOD,
) -> PreparedDataset:
    """Read, check and match the user's files to genes. Raises ``FileProblemError``."""
    if rows not in ROWS:
        raise FileProblemError(f"Unknown kind of rows '{rows}'. Choose one of {', '.join(ROWS)}.")
    expression = read_expression(table, table_name)
    if looks_like_counts(expression):
        largest = np.nanmax(expression.to_numpy())
        raise FileProblemError(
            f"{table_name} looks like RNA-seq read counts (whole numbers up to {largest:,.0f}). "
            "Counts need normalization this app doesn't do yet. "
            "Open a table of normalized log2 values instead."
        )

    samples = read_table(sheet, sheet_name)
    repeated = samples.index[samples.index.duplicated()].unique()
    if len(repeated):
        raise FileProblemError(
            f"{sheet_name} lists some samples more than once: {_preview(list(repeated))}."
        )
    no_row = [column for column in expression.columns if column not in samples.index]
    no_column = [sample for sample in samples.index if sample not in expression.columns]
    problems = []
    if no_row:
        problems.append(
            f"{sheet_name} has no row for these columns of {table_name}: {_preview(no_row)}."
        )
    if no_column:
        problems.append(
            f"{table_name} has no column for these samples of {sheet_name}: {_preview(no_column)}."
        )
    if problems:
        raise FileProblemError(" ".join(problems))

    fields = sample_fields(pd.DataFrame(index=samples.index), samples)
    metadata, patient, traits, default = sample_metadata(fields, None)
    metadata = metadata.loc[expression.columns].rename_axis("sample_id")

    ids = expression.index
    if rows == "probe":
        annot = parse_platform_annotation(reference)
        annotation = annot.table
        annotation_file = {"platform": annot.platform, "title": annot.title, "date": annot.date}
        matched_by, controls = f"in {platform}'s annotation", None
    else:
        expression = expression.set_axis(_unique_labels(ids), axis=0)
        annotation = gene_annotation(expression.index, ids, gene_info_table(reference), rows)
        if rows == "symbol":
            _check_human_case(ids, annotation, table_name)
        annotation_file = {
            "platform": "NCBI Gene",
            "title": "Homo_sapiens.gene_info.gz",
            "date": reference_date,
        }
        matched_by, controls = MATCHED_BY[rows], ()

    report = validate_expression(expression)
    if not report.ok:
        raise FileProblemError(" ".join(report.errors))

    probes = classify_probes(
        expression.index, annotation, *([controls] if controls is not None else [])
    )
    found = int(probes["status"].isin(["unique", "multi_gene"]).sum())
    total = len(probes)
    if found < total / 2:
        raise FileProblemError(
            f"Only {found:,} of {total:,} rows of {table_name} match a human gene {matched_by}. "
            "Check what the rows are."
        )

    log_check = check_log_scale(expression)
    if log_check.needs_log2:
        expression, n_non_positive = log2_transform(expression)
    else:
        n_non_positive = 0
    collapse = collapse_to_genes(expression, probes, method=collapse_method)

    summary = {
        "accession": FILE_DATASET,
        "title": table_name,
        "platform": platform if rows == "probe" else None,
        "rows": rows,
        "pubmed_ids": [],
        "annotation_file": annotation_file,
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
        "sample_fields": list(fields.columns),
        "traits": traits,
        "default_comparison": default,
    }
    return PreparedDataset(
        accession=FILE_DATASET,
        metadata=metadata,
        probe_expression=expression,
        gene_expression=collapse.expression,
        probes=probes,
        genes=collapse.genes,
        log_check=log_check,
        validation=report,
        summary=summary,
    )


def files_bundle(
    prepared: PreparedDataset, gene_sets: Mapping[str, list[str]], sources: Mapping
) -> tuple[dict, dict[str, bytes]]:
    """The bundle of the user's files, made in memory: its manifest and files.

    ``sources`` is ``{"table": record, "sample_sheet": record}`` plus ``"gene_info": record``
    or ``"annotation": {platform: record}``.
    """
    summary = prepared.summary
    facts = {
        key: summary[key]
        for key in (
            "accession",
            "title",
            "platform",
            "rows",
            "pubmed_ids",
            "traits",
            "sample_fields",
            "patient_field",
        )
    }
    facts.update(
        origin="file",
        source=dict(sources),
        preparation={
            key: summary[key]
            for key in (
                "annotation_file",
                "log_scale",
                "collapse_method",
                "annotation",
                "validation_warnings",
            )
        },
        citation=None,
    )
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
