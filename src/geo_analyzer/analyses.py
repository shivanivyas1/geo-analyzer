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
from geo_analyzer.agreement import differences
from geo_analyzer.bundle import Bundle
from geo_analyzer.config import (
    DEFAULT_FDR,
    DEFAULT_LOG2FC,
    HEATMAP_GENES,
    MIN_SAMPLES_PER_GROUP,
    P_HISTOGRAM_BINS,
)
from geo_analyzer.moderated import moderated_paired_t, moderated_t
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
from geo_analyzer.stats import TwoGroupTest, bh_fdr, paired_t, row_summaries, welch_t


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
    method: str = "welch",
) -> dict:
    """Each gene's test between two groups. ``method`` is "welch" (Welch's t-test, or the
    paired t-test) or "moderated" (limma's moderated t-test, decision D20); a moderated result
    also gives the prior it estimated, with ``df`` None when infinite."""
    a, b, test = _two_groups(bundle, trait, group_a, group_b, subset, paired, excluded, method)
    # The compared samples, group A first: the MA plot's means and the heatmap's columns.
    values = bundle.matrix[:, np.concatenate([a, b])]
    tested = ~np.isnan(test.p)
    counts, edges = np.histogram(test.p[tested], bins=P_HISTOGRAM_BINS, range=(0.0, 1.0))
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
        "tested": int(tested.sum()),
        "mean_all": _floats(row_summaries(values)[1]),
        "p_histogram": {"edges": _floats(edges), "counts": [int(c) for c in counts]},
        "top_genes": _top_genes(values, test),
        "not_tested": _not_tested(test, group_a, group_b, paired),
        **({} if test.prior_df is None else {"prior": _prior(test)}),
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


def gene(bundle: Bundle, gene_id: str, comparison: Mapping[str, object]) -> dict:
    """One gene's values in each group of a comparison, with their quartiles (decision D18).

    ``comparison`` holds ``compare``'s arguments. When paired, the i-th sample of each group
    comes from the same patient. The quartiles leave missing values out, as D9's do.
    """
    try:
        row = bundle.genes["gene_id"].index(gene_id)
    except ValueError:
        raise ValueError(f"No gene with Entrez ID {gene_id} in this dataset.") from None
    groups = []
    # The values don't depend on the test, so a comparison's method is ignored.
    choice = {key: value for key, value in comparison.items() if key != "method"}
    columns = comparison_groups(bundle.samples, **choice)
    for name, group in zip((comparison["group_a"], comparison["group_b"]), columns, strict=True):
        values = bundle.matrix[row, group]
        quartiles = sample_quartiles(values[:, None])
        groups.append(
            {
                "name": name,
                "sample_id": _pick(bundle.samples["sample_id"], group),
                "values": _floats(values),
                **{key: column[0] for key, column in quartiles.items()},
            }
        )
    return {"gene_id": gene_id, "paired": bool(comparison.get("paired", False)), "groups": groups}


def versions(bundle: Bundle) -> dict:
    return {
        "python": platform.python_version(),
        "numpy": np.__version__,
        "scipy": scipy.__version__,
        "geo_analyzer": __version__,
    }


def self_check(bundle: Bundle, stored: Mapping[str, object]) -> dict:
    """Recompute the dataset's default comparison and list where it differs from ``stored``,
    the result the pipeline stored for it. It is the check CI runs: every value, relative
    tolerance 1e-6. The page passes ``stored`` in, so Python's own download stays the inputs."""
    record = next(
        (
            result
            for result in bundle.manifest.get("results", [])
            if result["function"] == "compare"
            and result.get("id") == bundle.manifest.get("default_comparison")
        ),
        None,
    )
    if record is None:
        raise ValueError("No stored default comparison to check.")
    live = run(bundle, "compare", record["kwargs"])
    return {
        "comparison": record["id"],
        "genes": bundle.manifest["n_genes"],
        "differences": differences(live, json.dumps(stored)),
    }


FUNCTIONS: dict[str, Callable[..., dict]] = {
    "sample_quartiles": _sample_quartiles,
    "qc": qc,
    "pca": pca,
    "compare": compare,
    "pathways": pathways,
    "gene": gene,
    "versions": versions,
    "self_check": self_check,
}


def _two_groups(
    bundle: Bundle,
    trait: str,
    group_a: str,
    group_b: str,
    subset: Mapping[str, str] | None = None,
    paired: bool = False,
    excluded: Sequence[str] = (),
    method: str = "welch",
) -> tuple[np.ndarray, np.ndarray, TwoGroupTest]:
    if method not in TESTS:
        raise ValueError(f"Unknown test method: {method}. Use one of: {', '.join(TESTS)}.")
    a, b = comparison_groups(
        bundle.samples, trait, group_a, group_b, subset=subset, paired=paired, excluded=excluded
    )
    test = TESTS[method][paired](bundle.matrix[:, a], bundle.matrix[:, b])
    return a, b, test


# Each test method's (unpaired, paired) functions.
TESTS = {"welch": (welch_t, paired_t), "moderated": (moderated_t, moderated_paired_t)}


def _prior(test: TwoGroupTest) -> dict:
    df = test.prior_df
    return {"df": None if math.isinf(df) else _float(df), "variance": _float(test.prior_var)}


def _top_genes(values: np.ndarray, test: TwoGroupTest) -> dict:
    """The heatmap: the HEATMAP_GENES tested genes with the smallest p-values (a tie goes to
    the earlier gene), those higher in group B first, each part by p-value. Each row is
    z-scored over the compared samples."""
    tested = np.flatnonzero(~np.isnan(test.p))
    smallest = tested[np.argsort(test.p[tested], kind="stable")][:HEATMAP_GENES]
    higher_in_b = test.log2fc[smallest] > 0
    rows = np.concatenate([smallest[higher_in_b], smallest[~higher_in_b]])
    _, mean, var = row_summaries(values[rows])
    sd = np.sqrt(var)
    with np.errstate(divide="ignore", invalid="ignore"):
        z = (values[rows] - mean[:, None]) / sd[:, None]
    return {"gene_index": [int(i) for i in rows], "z": [_floats(row) for row in z]}


def _not_tested(test: TwoGroupTest, group_a: str, group_b: str, paired: bool) -> dict:
    """Every gene without a p-value, and why, in words the app shows as they are."""
    untested = np.flatnonzero(np.isnan(test.p))
    reasons = []
    for i in untested:
        if paired:
            too_few = test.n_a[i] < MIN_SAMPLES_PER_GROUP
            reasons.append(
                f"fewer than {MIN_SAMPLES_PER_GROUP} complete pairs"
                if too_few
                else "the paired differences don't vary"
            )
        elif test.n_a[i] < MIN_SAMPLES_PER_GROUP:
            reasons.append(f"fewer than {MIN_SAMPLES_PER_GROUP} values in {group_a}")
        elif test.n_b[i] < MIN_SAMPLES_PER_GROUP:
            reasons.append(f"fewer than {MIN_SAMPLES_PER_GROUP} values in {group_b}")
        else:
            reasons.append("no variation in either group")
    return {"gene_index": [int(i) for i in untested], "reason": reasons}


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
