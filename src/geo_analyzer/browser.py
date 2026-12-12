"""The entry points the web app's worker calls through Pyodide.

The worker writes the bundle's files into a folder of Pyodide's in-memory file system, calls
``load_bundle(folder)`` once, then ``call(name, kwargs_json)`` for each result it needs.
Arguments and results cross between JavaScript and Python as JSON text.

This module imports only numpy and the standard library: the worker does not load pandas.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path

from geo_analyzer.bundle import Bundle, read_bundle
from geo_analyzer.qc import sample_quartiles

_current: Bundle | None = None


def load_bundle(folder: str) -> str:
    """Check and keep the bundle in ``folder``. Returns its accession and shape as JSON."""
    global _current
    _current = None  # a failed load must not leave the previous dataset in place
    files = {path.name: path.read_bytes() for path in Path(folder).iterdir() if path.is_file()}
    _current = read_bundle(files)
    manifest = _current.manifest
    return json.dumps(
        {
            "accession": manifest["accession"],
            "n_genes": manifest["n_genes"],
            "n_samples": manifest["n_samples"],
        }
    )


def call(name: str, kwargs_json: str = "{}") -> str:
    """Run one analysis function on the loaded dataset. Arguments and result are JSON."""
    if name not in FUNCTIONS:
        raise ValueError(f"Unknown function: {name}")
    if _current is None:
        raise RuntimeError("No dataset loaded yet.")
    result = FUNCTIONS[name](_current, **json.loads(kwargs_json))
    return json.dumps(result, allow_nan=False)


def _sample_quartiles(bundle: Bundle) -> dict[str, list]:
    return {"sample_id": bundle.samples["sample_id"], **sample_quartiles(bundle.matrix)}


FUNCTIONS: dict[str, Callable[..., object]] = {
    "sample_quartiles": _sample_quartiles,
}
