"""The entry points the web app's worker calls through Pyodide.

The worker writes the bundle's files into a folder of Pyodide's in-memory file system, calls
``load_bundle(folder)`` once, then ``call(name, kwargs_json)`` for each result it needs.
Arguments and results cross between JavaScript and Python as JSON text.

This module and the analyses it runs import numpy, SciPy and the standard library only: the
worker does not load pandas.
"""

from __future__ import annotations

import json
from pathlib import Path

from geo_analyzer.analyses import run
from geo_analyzer.bundle import Bundle, read_bundle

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
    """Run one analysis (``geo_analyzer.analyses.FUNCTIONS``) on the loaded dataset.
    Arguments and result are JSON."""
    if _current is None:
        raise RuntimeError("No dataset loaded yet.")
    return run(_current, name, json.loads(kwargs_json))
