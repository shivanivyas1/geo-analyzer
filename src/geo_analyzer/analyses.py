"""The analyses the web app asks for, as JSON text.

Wiring only: choose the samples (``selection``), run a core function (``qc``, ``pca``,
``stats``, ``pathways``), then turn the result into plain lists, with None where a value
is missing (NaN). The browser and the build-time export both call ``run``, so the app and
the precomputed files come from the same code.
"""

from __future__ import annotations

import json
import math
import platform
from collections.abc import Callable, Mapping, Sequence

import numpy as np
import scipy

from geo_analyzer import __version__
from geo_analyzer.bundle import Bundle
from geo_analyzer.config import DEFAULT_FDR, DEFAULT_LOG2FC
from geo_analyzer.pathways import over_representation
from geo_analyzer.pca import pca as principal_components
from geo_analyzer.pca import trait_associations
from geo_analyzer.qc import (
    flag_outliers,
    median_correlations,
    sample_correlations,
    sample_quartiles,
)
from geo_analyzer.selection import comparison_groups, included_samples
from geo_analyzer.stats import TwoGroupTest, bh_fdr, paired_t, welch_t


def run(bundle: Bundle, name: str, kwargs: Mapping[str, object] | None = None) -> str:
    """Run one analysis on ``bundle``; return its result as compact JSON."""
    if name not in FUNCTIONS:
        raise ValueError(f"Unknown function: {name}")
    result = FUNCTIONS[name](bundle, **(kwargs or {}))
    return json.dumps(result, separators=(",", ":"), allow_nan=False)


def _sample_quartiles(bundle: Bundle) -> dict:
    return {"sample_id": bundle.samples["sample_id"], **sample_quartiles(bundle.matrix)}


def qc(bundle: Bundle, excluded: Sequence[str] = ()) -> dict:
    columns = included_samples(bundle.samples, excluded)
    matrix = bundle.matrix[:, columns]
    correlation = sample_correlations(matrix)
    medians = median_correlations(correlation)
    flags, cutoff = flag_outliers(medians)
    return {
        "sample_id": _pick(bundle.samples["sample_id"], columns),
        **sample_quartiles(matrix),
        "median_correlation": _floats(medians),
        "outlier": [bool(flag) for flag in flags],
        "outlier_cutoff": _float(cutoff),
        "correlation": [_floats(row) for row in correlation],
    }


def pca(bundle: Bundle, excluded: Sequence[str] = ()) -> dict:
    columns = included_samples(bundle.samples, excluded)
    result = principal_components(bundle.matrix[:, columns])
    traits = {trait: _pick(bundle.samples[trait], columns) for trait in bundle.manifest["traits"]}
    associations = trait_associations(result.scores, traits)
    return {
        "sample_id": _pick(bundle.samples["sample_id"], columns),
        "scores": [_floats(component) for component in result.scores.T],
        "variance_explained": _floats(result.variance_explained),
        "associations": {
            **associations,
            **{key: _floats(associations[key]) for key in ("statistic", "p", "fdr")},
        },
    }


def compare(
    bundle: Bundle,
    trait: str,
    group_a: str,
    group_b: str,
    subset: Mapping[str, str] | None = None,
    paired: bool = False,
    excluded: Sequence[str] = (),
) -> dict:
    a, b, test = _two_groups(bundle, trait, group_a, group_b, subset, paired, excluded)
    return {
        "samples_a": _pick(bundle.samples["sample_id"], a),
        "samples_b": _pick(bundle.samples["sample_id"], b),
        "log2fc": _floats(test.log2fc),
        "mean_a": _floats(test.mean_a),
        "mean_b": _floats(test.mean_b),
        "t": _floats(test.t),
        "p": _floats(test.p),
        "fdr": _floats(bh_fdr(test.p)),
        "n_a": [int(n) for n in test.n_a],
        "n_b": [int(n) for n in test.n_b],
    }


def pathways(
    bundle: Bundle,
    comparison: Mapping[str, object],
    fdr: float = DEFAULT_FDR,
    log2fc: float = DEFAULT_LOG2FC,
) -> dict:
    """Over-representation of the up, down and all changed genes of one comparison.

    ``comparison`` holds ``compare``'s arguments. The background is every tested gene; a
    gene has changed when it was tested, its FDR is below ``fdr`` and its absolute log2
    fold change is at least ``log2fc``.
    """
    _, _, test = _two_groups(bundle, **comparison)
    tested = ~np.isnan(test.p)
    gene_ids = np.array(bundle.genes["gene_id"])
    changed = tested & (bh_fdr(test.p) < fdr) & (np.abs(test.log2fc) >= log2fc)
    masks = {"up": changed & (test.log2fc > 0), "down": changed & (test.log2fc < 0), "all": changed}
    background = gene_ids[tested].tolist()
    return {
        "background": len(background),
        "changed": {direction: int(mask.sum()) for direction, mask in masks.items()},
        **{
            direction: _gene_set_table(
                over_representation(gene_ids[mask].tolist(), background, bundle.gene_sets)
            )
            for direction, mask in masks.items()
        },
    }


def versions(bundle: Bundle) -> dict:
    return {
        "python": platform.python_version(),
        "numpy": np.__version__,
        "scipy": scipy.__version__,
        "geo_analyzer": __version__,
    }


FUNCTIONS: dict[str, Callable[..., dict]] = {
    "sample_quartiles": _sample_quartiles,
    "qc": qc,
    "pca": pca,
    "compare": compare,
    "pathways": pathways,
    "versions": versions,
}


def _two_groups(
    bundle: Bundle,
    trait: str,
    group_a: str,
    group_b: str,
    subset: Mapping[str, str] | None = None,
    paired: bool = False,
    excluded: Sequence[str] = (),
) -> tuple[np.ndarray, np.ndarray, TwoGroupTest]:
    a, b = comparison_groups(
        bundle.samples, trait, group_a, group_b, subset=subset, paired=paired, excluded=excluded
    )
    test = (paired_t if paired else welch_t)(bundle.matrix[:, a], bundle.matrix[:, b])
    return a, b, test


def _gene_set_table(table: dict[str, list]) -> dict[str, list]:
    floats = ("expected", "fold_enrichment", "p", "fdr")
    return {key: _floats(values) if key in floats else values for key, values in table.items()}


def _pick(values: Sequence, columns: np.ndarray) -> list:
    return [values[i] for i in columns]


def _float(value: float) -> float | None:
    value = float(value)
    return None if math.isnan(value) else value


def _floats(values: Sequence[float] | np.ndarray) -> list[float | None]:
    return [None if math.isnan(v) else v for v in np.asarray(values, dtype=float).tolist()]
