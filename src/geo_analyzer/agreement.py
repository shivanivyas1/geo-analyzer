"""Do two JSON results agree? CI uses this to check that Pyodide, as the browser runs it,
recomputes the results the pipeline stored in the bundle."""

from __future__ import annotations

import json
import math

MAX_DIFFERENCES = 20


def differences(
    live_json: str, stored_json: str, rel_tol: float = 1e-6, abs_tol: float = 1e-12
) -> list[str]:
    """Where ``live_json`` and ``stored_json`` differ, as at most 20 messages; [] when they agree.

    Numbers agree within ``math.isclose(rel_tol, abs_tol)``; everything else must be equal.
    """
    found: list[str] = []
    _compare(json.loads(live_json), json.loads(stored_json), "", found, rel_tol, abs_tol)
    return found


def _compare(
    live: object, stored: object, path: str, found: list[str], rel_tol: float, abs_tol: float
) -> None:
    if len(found) >= MAX_DIFFERENCES:
        return
    if isinstance(live, dict) and isinstance(stored, dict):
        if live.keys() != stored.keys():
            found.append(f"{path}: keys {sorted(live)} vs {sorted(stored)}")
            return
        for key in live:
            child = f"{path}.{key}" if path else key
            _compare(live[key], stored[key], child, found, rel_tol, abs_tol)
    elif isinstance(live, list) and isinstance(stored, list):
        if len(live) != len(stored):
            found.append(f"{path}: {len(live)} items vs {len(stored)}")
            return
        for i, (a, b) in enumerate(zip(live, stored, strict=True)):
            _compare(a, b, f"{path}[{i}]", found, rel_tol, abs_tol)
    elif _is_number(live) and _is_number(stored):
        if not math.isclose(live, stored, rel_tol=rel_tol, abs_tol=abs_tol):
            found.append(f"{path}: {live!r} vs {stored!r}")
    elif type(live) is not type(stored) or live != stored:
        found.append(f"{path}: {live!r} vs {stored!r}")


def _is_number(value: object) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)
