"""Gene-by-gene tests between two groups of samples, and the false discovery rate.

Matrices are genes x samples, with NaN for a missing value. Group A is the reference: a
positive log2 fold change or t means the gene is higher in group B (decisions D10 and D11).
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import stats

from geo_analyzer.config import MIN_SAMPLES_PER_GROUP


@dataclass(frozen=True)
class TwoGroupTest:
    """One value per gene. ``t`` and ``p`` are NaN for a gene that could not be tested."""

    log2fc: np.ndarray  # mean_b - mean_a; paired: the mean of the B - A differences
    mean_a: np.ndarray
    mean_b: np.ndarray
    t: np.ndarray
    p: np.ndarray  # two-sided
    n_a: np.ndarray  # values used; paired: complete pairs, so n_a == n_b
    n_b: np.ndarray
    # The moderated t-test's prior (decision D20); None for the other tests. prior_df is inf
    # when every gene gets the prior variance.
    prior_df: float | None = None
    prior_var: float | None = None


def welch_t(a: np.ndarray, b: np.ndarray, min_n: int = MIN_SAMPLES_PER_GROUP) -> TwoGroupTest:
    """Welch's t-test for each gene, using the values each group has for that gene.

    A gene is not tested when a group has fewer than ``min_n`` values, or when neither group
    varies (the standard error is zero).
    """
    a, b = as_matrix(a), as_matrix(b)
    if a.shape[0] != b.shape[0]:
        raise ValueError("Both groups need the same genes (rows).")
    n_a, mean_a, var_a = row_summaries(a)
    n_b, mean_b, var_b = row_summaries(b)
    with np.errstate(divide="ignore", invalid="ignore"):
        se2_a, se2_b = var_a / n_a, var_b / n_b
        se2 = se2_a + se2_b
        t = (mean_b - mean_a) / np.sqrt(se2)
        df = se2**2 / (se2_a**2 / (n_a - 1) + se2_b**2 / (n_b - 1))  # Welch–Satterthwaite
    tested = (n_a >= min_n) & (n_b >= min_n) & (se2 > 0)
    return TwoGroupTest(
        log2fc=mean_b - mean_a,
        mean_a=mean_a,
        mean_b=mean_b,
        t=np.where(tested, t, np.nan),
        p=_two_sided_p(t, df, tested),
        n_a=n_a,
        n_b=n_b,
    )


def paired_t(a: np.ndarray, b: np.ndarray, min_n: int = MIN_SAMPLES_PER_GROUP) -> TwoGroupTest:
    """Paired t-test for each gene. Column i of ``a`` and of ``b`` come from the same patient.

    Only pairs with both values count. A gene is not tested when it has fewer than ``min_n``
    such pairs, or when the differences don't vary.
    """
    a, b = as_matrix(a), as_matrix(b)
    if a.shape != b.shape:
        raise ValueError("Paired groups need one sample per patient in each group.")
    both = ~np.isnan(a) & ~np.isnan(b)
    n, mean_d, var_d = row_summaries(np.where(both, b - a, np.nan))
    with np.errstate(divide="ignore", invalid="ignore"):
        t = mean_d / np.sqrt(var_d / n)
    tested = (n >= min_n) & (var_d > 0)
    return TwoGroupTest(
        log2fc=mean_d,
        mean_a=row_summaries(np.where(both, a, np.nan))[1],
        mean_b=row_summaries(np.where(both, b, np.nan))[1],
        t=np.where(tested, t, np.nan),
        p=_two_sided_p(t, n - 1, tested),
        n_a=n,
        n_b=n.copy(),
    )


def bh_fdr(p: np.ndarray) -> np.ndarray:
    """Benjamini–Hochberg adjusted p-values. NaN (an untested gene) stays NaN and is not
    counted among the tests."""
    p = np.asarray(p, dtype=float)
    fdr = np.full(p.shape, np.nan)
    tested = ~np.isnan(p)
    m = int(tested.sum())
    if m == 0:
        return fdr
    values = p[tested]
    order = np.argsort(values, kind="stable")
    scaled = values[order] * m / np.arange(1, m + 1)
    # Each adjusted value is the smallest scaled value at its rank or above.
    adjusted = np.minimum(np.minimum.accumulate(scaled[::-1])[::-1], 1.0)
    in_place = np.empty(m)
    in_place[order] = adjusted
    fdr[tested] = in_place
    return fdr


def as_matrix(values: np.ndarray) -> np.ndarray:
    matrix = np.asarray(values, dtype=float)
    if matrix.ndim != 2:
        raise ValueError(f"Expected a 2-D matrix (genes x samples), got {matrix.ndim}-D")
    return matrix


def row_summaries(matrix: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Per gene: the number of values, their mean and their variance (ddof=1), ignoring NaN.
    Too few values give NaN instead of a warning."""
    present = ~np.isnan(matrix)
    n = present.sum(axis=1)
    with np.errstate(divide="ignore", invalid="ignore"):
        mean = np.where(present, matrix, 0.0).sum(axis=1) / n
        deviations = np.where(present, matrix - mean[:, None], 0.0)
        var = (deviations**2).sum(axis=1) / (n - 1)
    return n, mean, var


def _two_sided_p(t: np.ndarray, df: np.ndarray, tested: np.ndarray) -> np.ndarray:
    p = np.full(t.shape, np.nan)
    p[tested] = 2 * stats.t.sf(np.abs(t[tested]), df[tested])
    return p
