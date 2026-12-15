"""Read the two kinds of NCBI GEO files this project uses.

* A **series matrix** (``GSExxxx_series_matrix.txt.gz``) holds one study: a description of
  the study, a description of every sample, and the processed expression values
  (one row per probe, one column per sample).
* A **platform annotation** (``GPLxxx.annot.gz``) says which gene each microarray probe
  measures.

Every parser takes the file *contents* (text, or bytes that may be gzip-compressed),
never a URL or a path. That keeps this module usable both on the command line and inside
the browser (Pyodide), where files arrive as downloaded bytes.
"""

from __future__ import annotations

import csv
import gzip
import io
from dataclasses import dataclass

import pandas as pd

SERIES_TABLE_BEGIN = "!series_matrix_table_begin"
SERIES_TABLE_END = "!series_matrix_table_end"
ANNOT_TABLE_BEGIN = "!platform_table_begin"
ANNOT_TABLE_END = "!platform_table_end"

# How missing measurements are written in GEO files.
MISSING_VALUE_MARKERS = ["null", "NULL", "NA", "NaN", "nan", ""]

# Columns we need from a platform annotation, and the names we give them.
ANNOTATION_COLUMNS = {
    "ID": "probe_id",
    "Gene title": "gene_title",
    "Gene symbol": "gene_symbol",
    "Gene ID": "gene_id",  # Entrez Gene ID; several genes are separated by "///"
}


@dataclass
class SeriesMatrix:
    """Everything inside a GEO series matrix file.

    Attributes:
        series: study-level fields without the ``!Series_`` prefix, e.g.
            ``series["title"] == ["Gene expression signature of ..."]``. Values are lists
            because GEO repeats some fields (e.g. two ``summary`` lines).
        fields: one row per sample (index = GSM accession) with GEO's own fields
            (``title``, ``source_name_ch1``, ...).
        characteristics: one column per sample characteristic (e.g.
            ``"Cigarette Smoking Status"``), same index. Kept apart from ``fields`` because
            a characteristic may share a name with a GEO field (GSE32863 has ``type``).
        expression: probes x samples, values exactly as published.
    """

    series: dict[str, list[str]]
    fields: pd.DataFrame
    characteristics: pd.DataFrame
    expression: pd.DataFrame

    @property
    def samples(self) -> pd.DataFrame:
        """GEO's fields and the characteristics in one table; refuses clashing names."""
        clashes = sorted(set(self.characteristics.columns) & set(self.fields.columns))
        if clashes:
            raise ValueError(f"Characteristic name(s) clash with GEO field names: {clashes}")
        return pd.concat([self.fields, self.characteristics], axis=1)

    @property
    def accession(self) -> str:
        return self.series["geo_accession"][0]

    @property
    def platforms(self) -> list[str]:
        return self.series.get("platform_id", [])


@dataclass
class PlatformAnnotation:
    """A GEO platform annotation: which gene each probe measures.

    Attributes:
        platform: platform accession, e.g. ``"GPL96"``.
        date: when NCBI generated the annotation (gene names change over time, so record it).
        title: platform name, e.g. ``"[HG-U133A] Affymetrix Human Genome U133A Array"``.
        table: columns ``probe_id, gene_title, gene_symbol, gene_id`` as text; an empty
            string means "no gene".
    """

    platform: str
    date: str
    title: str
    table: pd.DataFrame


def to_text(data: str | bytes) -> str:
    """Return file contents as text, decompressing gzip bytes when needed."""
    if isinstance(data, str):
        return data
    if data[:2] == b"\x1f\x8b":  # the two "magic" bytes every gzip file starts with
        data = gzip.decompress(data)
    return data.decode("utf-8", errors="replace")


def parse_series_matrix(data: str | bytes) -> SeriesMatrix:
    """Parse a GEO series matrix file (text, or gzip-compressed bytes)."""
    lines = to_text(data).splitlines()
    begin = _find_marker(lines, SERIES_TABLE_BEGIN)
    end = _find_marker(lines, SERIES_TABLE_END)
    if begin is None or end is None or end < begin:
        raise ValueError(
            "Not a GEO series matrix: the expression table markers "
            f"({SERIES_TABLE_BEGIN} / {SERIES_TABLE_END}) were not found."
        )

    series: dict[str, list[str]] = {}
    sample_rows: list[tuple[str, list[str]]] = []
    for line in lines[:begin]:
        if not line.startswith("!"):
            continue  # blank separator lines
        key, values = parse_metadata_line(line)
        if key.startswith("Series_"):
            series.setdefault(key.removeprefix("Series_"), []).extend(values)
        elif key.startswith("Sample_"):
            sample_rows.append((key.removeprefix("Sample_"), values))

    fields, characteristics = _build_sample_tables(sample_rows)
    return SeriesMatrix(
        series=series,
        fields=fields,
        characteristics=characteristics,
        expression=_read_expression_table(lines[begin + 1 : end]),
    )


def parse_platform_annotation(data: str | bytes) -> PlatformAnnotation:
    """Parse a GEO platform annotation file (``GPLxxx.annot``), text or gzip bytes."""
    lines = to_text(data).splitlines()
    begin = _find_marker(lines, ANNOT_TABLE_BEGIN)
    if begin is None:
        raise ValueError(f"Not a GEO annotation file: {ANNOT_TABLE_BEGIN} was not found.")
    end = _find_marker(lines, ANNOT_TABLE_END)
    if end is None:
        end = len(lines)

    header: dict[str, str] = {}
    for line in lines[:begin]:
        if line.startswith("!Annotation_") and "=" in line:
            key, value = line[1:].split("=", 1)
            header[key.strip()] = value.strip()

    table = pd.read_csv(
        io.StringIO("\n".join(lines[begin + 1 : end])),
        sep="\t",
        dtype=str,
        keep_default_na=False,  # keep "" as "no gene" instead of turning it into NaN
        quoting=csv.QUOTE_NONE,  # gene titles may contain quote characters
    )
    missing = [name for name in ANNOTATION_COLUMNS if name not in table.columns]
    if missing:
        raise ValueError(f"Annotation table is missing required column(s): {missing}")
    table = table[list(ANNOTATION_COLUMNS)].rename(columns=ANNOTATION_COLUMNS)

    return PlatformAnnotation(
        platform=header.get("Annotation_platform", ""),
        date=header.get("Annotation_date", ""),
        title=header.get("Annotation_platform_title", ""),
        table=table,
    )


def parse_metadata_line(line: str) -> tuple[str, list[str]]:
    """Split ``!Key<TAB>"value1"<TAB>"value2"`` into ``("Key", ["value1", "value2"])``."""
    fields = line.rstrip("\r\n").split("\t")
    key = fields[0].removeprefix("!")
    values = [_unquote(value) for value in fields[1:]]
    return key, values


# ------------------------------------------------------------------------ helpers


def _find_marker(lines: list[str], marker: str) -> int | None:
    for index, line in enumerate(lines):
        if line.strip().lower() == marker:
            return index
    return None


def _unquote(value: str) -> str:
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] == '"':
        value = value[1:-1]
    return value


def _build_sample_tables(
    sample_rows: list[tuple[str, list[str]]],
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Turn the ``!Sample_*`` rows into GEO's fields and the characteristics, per sample."""
    accessions = next((values for key, values in sample_rows if key == "geo_accession"), None)
    if accessions is None:
        raise ValueError("Series matrix has no !Sample_geo_accession row.")
    n_samples = len(accessions)

    fields: dict[str, list[str]] = {}
    characteristics: list[dict[str, str]] = [{} for _ in range(n_samples)]
    for row_number, (key, values) in enumerate(sample_rows):
        if len(values) != n_samples:
            raise ValueError(
                f"Sample row '{key}' has {len(values)} values but there are {n_samples} samples."
            )
        if key.startswith("characteristics_"):
            for sample_chars, cell in zip(characteristics, values, strict=True):
                _add_characteristic(sample_chars, cell, fallback=f"{key}_{row_number}")
        elif key in fields:  # repeated field (e.g. two data_processing lines): join them
            fields[key] = [f"{old} | {new}" for old, new in zip(fields[key], values, strict=True)]
        else:
            fields[key] = values

    samples = pd.DataFrame(fields, index=pd.Index(accessions, name="sample_id"))
    return samples, pd.DataFrame(characteristics, index=samples.index)


def _add_characteristic(sample_chars: dict[str, str], cell: str, fallback: str) -> None:
    """Store a ``"key: value"`` characteristic; cells without a colon use ``fallback``."""
    if cell == "":
        return
    if ":" in cell:
        key, value = (part.strip() for part in cell.split(":", 1))
    else:
        key, value = fallback, cell.strip()
    if key in sample_chars:
        value = f"{sample_chars[key]} | {value}"
    sample_chars[key] = value


def _read_expression_table(table_lines: list[str]) -> pd.DataFrame:
    expression = pd.read_csv(
        io.StringIO("\n".join(table_lines)),
        sep="\t",
        index_col=0,
        na_values=MISSING_VALUE_MARKERS,
    )
    expression.index = expression.index.astype(str)
    expression.index.name = "probe_id"
    expression.columns = expression.columns.astype(str)
    expression.columns.name = "sample_id"
    return expression
