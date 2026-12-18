"""The entry points the web app's worker calls through Pyodide.

The demo: the worker writes the bundle's files into a folder of Pyodide's in-memory file
system and calls ``load_bundle(folder)``. A GEO series: the worker downloads its files and
calls ``inspect_series`` and then ``open_geo``, which prepares the series and keeps its
bundle. Either way the bundle is kept under its accession, and ``call(accession, name,
kwargs_json)`` runs one analysis on it. Arguments and results cross between JavaScript and
Python as JSON text, and bytes as bytes or Pyodide proxies.

Loading this module imports numpy, SciPy and the standard library only. ``inspect_series``
and ``open_geo`` import pandas, which the worker loads only to open a series.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path

from geo_analyzer.analyses import run
from geo_analyzer.bundle import GENE_SETS_FILE, MANIFEST_FILE, MATRIX_FILE, Bundle, read_bundle

_bundles: dict[str, Bundle] = {}


def load_bundle(folder: str) -> str:
    """Check and keep the bundle in ``folder``. Returns its accession and shape as JSON."""
    files = {path.name: path.read_bytes() for path in Path(folder).iterdir() if path.is_file()}
    bundle = read_bundle(files)
    manifest = bundle.manifest
    _bundles[manifest["accession"]] = bundle
    return json.dumps(
        {
            "accession": manifest["accession"],
            "n_genes": manifest["n_genes"],
            "n_samples": manifest["n_samples"],
        }
    )


def call(accession: str, name: str, kwargs_json: str = "{}") -> str:
    """Run one analysis (``geo_analyzer.analyses.FUNCTIONS``) on a kept dataset.
    Arguments and result are JSON."""
    bundle = _bundles.get(accession)
    if bundle is None:
        raise RuntimeError(f"{accession} isn't loaded.")
    return run(bundle, name, json.loads(kwargs_json))


def forget(accession: str) -> None:
    """Drop a kept dataset, to free its memory."""
    _bundles.pop(accession, None)


def inspect_series(series: object) -> str:
    """Check a downloaded series matrix before its annotation is downloaded.

    Returns ``{"platform", "title"}`` as JSON; raises a ValueError with the page's message
    when the series isn't supported.
    """
    from geo_analyzer.series import check_supported, read_header

    header = read_header(_bytes(series))
    check_supported(header)
    return json.dumps({"platform": header.platforms[0], "title": header.title})


def open_geo(
    accession: str,
    series: object,
    annotation: object,
    gene_sets: object,
    sources_json: str,
    on_stage: Callable[[str], object] | None = None,
) -> str:
    """Prepare a downloaded series, keep its bundle, and return the page's files.

    ``sources_json`` gives each input's ``url`` and ``file``:
    ``{"series_matrix": {...}, "annotation": {"GPL570": {...}}}``. Returns
    ``{"manifest": ..., "files": {name: parsed JSON}}`` with every JSON file the page
    reads. ``on_stage`` hears "reading", then "results".
    """
    from geo_analyzer.series import prepare_series, series_bundle, source_record
    from geo_analyzer.validation import ValidationError

    series_bytes, annotation_bytes = _bytes(series), _bytes(annotation)
    sources = json.loads(sources_json)
    sources["series_matrix"] = source_record(**sources["series_matrix"], data=series_bytes)
    sources["annotation"] = {
        platform: source_record(**record, data=annotation_bytes)
        for platform, record in sources["annotation"].items()
    }
    sets = json.loads(_bytes(gene_sets))
    if on_stage:
        on_stage("reading")
    try:
        prepared = prepare_series(accession, series_bytes, annotation_bytes)
    except ValidationError as error:
        # The page shows one line of a Python error, so every problem goes on that line.
        raise ValueError(" ".join(error.report.errors)) from None
    if on_stage:
        on_stage("results")
    manifest, files = series_bundle(
        prepared, dict(zip(sets["name"], sets["gene_ids"], strict=True)), sources
    )
    _bundles[accession] = read_bundle(files)
    return _page_files(manifest, files)


def open_files(
    table: object,
    sheet: object,
    reference: object,
    gene_sets: object,
    options_json: str,
    on_stage: Callable[[str], object] | None = None,
) -> str:
    """Prepare the user's own files, keep their bundle under "file", and return the page's
    files, like ``open_geo``.

    ``options_json``: ``{"table": name, "sheet": name, "rows": "symbol" | "entrez" |
    "probe", "platform": "GPL570" or null, "reference": {"url", "file", "date"}}``, where
    the reference is NCBI's gene_info or the platform's annotation.
    """
    from geo_analyzer.files import FILE_DATASET, files_bundle, prepare_files
    from geo_analyzer.series import source_record

    table_bytes, sheet_bytes, reference_bytes = _bytes(table), _bytes(sheet), _bytes(reference)
    options = json.loads(options_json)
    if on_stage:
        on_stage("reading")
    prepared = prepare_files(
        table_bytes,
        options["table"],
        sheet_bytes,
        options["sheet"],
        options["rows"],
        reference_bytes,
        options["platform"],
        reference_date=options["reference"].get("date") or "",
    )
    if on_stage:
        on_stage("results")
    local = {
        "table": _local_record(options["table"], table_bytes),
        "sample_sheet": _local_record(options["sheet"], sheet_bytes),
    }
    record = source_record(
        options["reference"]["url"], options["reference"]["file"], reference_bytes
    )
    sources = (
        {**local, "annotation": {options["platform"]: record}}
        if options["rows"] == "probe"
        else {**local, "gene_info": record}
    )
    sets = json.loads(_bytes(gene_sets))
    manifest, files = files_bundle(
        prepared, dict(zip(sets["name"], sets["gene_ids"], strict=True)), sources
    )
    _bundles[FILE_DATASET] = read_bundle(files)
    return _page_files(manifest, files)


def _local_record(name: str, data: bytes) -> dict:
    """A file from the user's computer, for the manifest: its name, size and checksum."""
    from geo_analyzer.bundle import sha256_hex

    return {"file": name, "bytes": len(data), "sha256": sha256_hex(data)}


def _page_files(manifest: dict, files: dict[str, bytes]) -> str:
    skipped = {MANIFEST_FILE, MATRIX_FILE, GENE_SETS_FILE}
    return json.dumps(
        {
            "manifest": manifest,
            "files": {
                name: json.loads(data) for name, data in files.items() if name not in skipped
            },
        }
    )


def _bytes(data: object) -> bytes:
    """Bytes from bytes, text or a Pyodide proxy of a Uint8Array or ArrayBuffer."""
    if isinstance(data, bytes):
        return data
    if isinstance(data, str):
        return data.encode()
    return data.to_bytes()  # type: ignore[attr-defined]
