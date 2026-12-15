"""limma's moderated t-test (decision D20): each gene's variance is shrunk toward a prior
estimated from all tested genes (empirical Bayes; Smyth 2004).

This follows limma 4.1.4's source: ``lmFit`` for two groups, then ``eBayes`` with its default
arguments (no trend, not robust), through ``squeezeVar``, ``fitFDist`` and ``trigammaInverse``.
When missing values make the degrees of freedom differ between genes, limma (since 2024)
switches to another estimator, ``fitFDistUnequalDF1``; this keeps ``fitFDist``'s moment
estimates, as limma did before.
"""

from __future__ import annotations

import math

import numpy as np
from scipy import special, stats

from geo_analyzer.config import MIN_SAMPLES_PER_GROUP
from geo_analyzer.stats import TwoGroupTest, as_matrix, row_summaries


def moderated_t(a: np.ndarray, b: np.ndarray, min_n: int = MIN_SAMPLES_PER_GROUP) -> TwoGroupTest:
    """The moderated t for B − A, gene by gene: limma's ``~group`` model, whose variance is
    the two groups' pooled variance. A gene is not tested when a group has fewer than
    ``min_n`` values; genes that don't vary are tested, since the prior gives them a variance.
    """
    a, b = as_matrix(a), as_matrix(b)
    if a.shape[0] != b.shape[0]:
        raise ValueError("Both groups need the same genes (rows).")
    n_a, mean_a, var_a = row_summaries(a)
    n_b, mean_b, var_b = row_summaries(b)
    tested = (n_a >= min_n) & (n_b >= min_n)
    df = np.where(tested, n_a + n_b - 2, 0).astype(float)
    with np.errstate(divide="ignore", invalid="ignore"):
        pooled = ((n_a - 1) * var_a + (n_b - 1) * var_b) / df
        unscaled = np.sqrt(1 / n_a + 1 / n_b)
    return _moderate(mean_b - mean_a, unscaled, pooled, df, tested, (mean_a, mean_b, n_a, n_b))


def moderated_paired_t(
    a: np.ndarray, b: np.ndarray, min_n: int = MIN_SAMPLES_PER_GROUP
) -> TwoGroupTest:
    """The moderated t on the within-patient differences B − A. Column i of ``a`` and of
    ``b`` come from the same patient; only pairs with both values count. This gives the t and
    p of limma's ``~patient + group`` model, whose residual variance is half the differences'
    variance. A gene is not tested when it has fewer than ``min_n`` such pairs."""
    a, b = as_matrix(a), as_matrix(b)
    if a.shape != b.shape:
        raise ValueError("Paired groups need one sample per patient in each group.")
    both = ~np.isnan(a) & ~np.isnan(b)
    n, mean_d, var_d = row_summaries(np.where(both, b - a, np.nan))
    tested = n >= min_n
    df = np.where(tested, n - 1, 0).astype(float)
    with np.errstate(divide="ignore"):
        unscaled = np.sqrt(1 / n)
    mean_a = row_summaries(np.where(both, a, np.nan))[1]
    mean_b = row_summaries(np.where(both, b, np.nan))[1]
    return _moderate(mean_d, unscaled, var_d, df, tested, (mean_a, mean_b, n, n.copy()))


def _moderate(
    log2fc: np.ndarray,
    unscaled: np.ndarray,
    variance: np.ndarray,
    df: np.ndarray,
    tested: np.ndarray,
    groups: tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray],
) -> TwoGroupTest:
    """limma's ``.ebayes``: squeeze the tested genes' variances, then t, and p on the
    residual plus prior df, capped at the df of all tested genes together."""
    posterior = np.full(variance.shape, np.nan)
    posterior[tested], prior_df, prior_var = squeeze_var(variance[tested], df[tested])
    # Without a prior (fewer than 3 genes), a gene that doesn't vary can't be tested.
    tested = tested & (posterior > 0)
    with np.errstate(divide="ignore", invalid="ignore"):
        t = log2fc / unscaled / np.sqrt(posterior)
    total_df = np.minimum(df + prior_df, df.sum())
    p = np.full(t.shape, np.nan)
    p[tested] = 2 * stats.t.sf(np.abs(t[tested]), total_df[tested])
    mean_a, mean_b, n_a, n_b = groups
    return TwoGroupTest(
        log2fc=log2fc,
        mean_a=mean_a,
        mean_b=mean_b,
        t=np.where(tested, t, np.nan),
        p=p,
        n_a=n_a,
        n_b=n_b,
        prior_df=prior_df,
        prior_var=prior_var,
    )


def squeeze_var(variance: np.ndarray, df: np.ndarray) -> tuple[np.ndarray, float, float]:
    """limma's ``squeezeVar``: each variance shrunk toward the prior, with the prior's df
    and variance. Fewer than 3 variances are left as they are (prior df 0, no prior
    variance)."""
    variance, df = np.asarray(variance, dtype=float), np.asarray(df, dtype=float)
    if variance.size < 3:
        return variance.copy(), 0.0, math.nan
    prior_var, prior_df = fit_f_dist(variance, df)
    if math.isinf(prior_df):
        return np.full(variance.shape, prior_var), prior_df, prior_var
    posterior = (df * variance + prior_df * prior_var) / (df + prior_df)
    return posterior, prior_df, prior_var


def fit_f_dist(x: np.ndarray, df1: np.ndarray) -> tuple[float, float]:
    """limma's ``fitFDist`` without a covariate: moment estimates of the scale and the
    denominator df of a scaled F distribution, given each value's numerator df ``df1``.
    Returns (scale, df2); df2 is inf when the values vary no more than ``df1`` explains."""
    x = np.asarray(x, dtype=float)
    df1 = np.broadcast_to(np.asarray(df1, dtype=float), x.shape)
    ok = np.isfinite(df1) & (df1 > 1e-15) & np.isfinite(x) & (x > -1e-15)
    n_ok = int(ok.sum())
    if n_ok == 0:
        return math.nan, math.nan
    if n_ok == 1:
        return float(x[ok][0]), 0.0
    x, df1 = np.maximum(x[ok], 0.0), df1[ok]
    # Keep exact zeros away from log(0).
    median = float(np.median(x))
    x = np.maximum(x, 1e-5 * (median if median > 0 else 1.0))
    e = np.log(x) + logmdigamma(df1 / 2)
    e_mean = float(np.mean(e))
    e_var = float(np.sum((e - e_mean) ** 2) / (n_ok - 1) - np.mean(special.polygamma(1, df1 / 2)))
    if e_var > 0:
        df2 = 2 * trigamma_inverse(e_var)
        return math.exp(e_mean - float(logmdigamma(df2 / 2))), df2
    # The pooled variance is then the maximum-likelihood scale.
    return float(np.mean(x)), math.inf


def trigamma_inverse(x: float) -> float:
    """limma's ``trigammaInverse``: the y with trigamma(y) = x, by Newton's method, which
    converges from above."""
    if math.isnan(x) or x < 0:
        return math.nan
    if x > 1e7:
        return 1 / math.sqrt(x)
    if x < 1e-6:
        return 1 / x
    y = 0.5 + 1 / x
    for _ in range(51):
        tri = float(special.polygamma(1, y))
        step = tri * (1 - tri / x) / float(special.polygamma(2, y))
        y += step
        if -step / y < 1e-8:
            break
    return y


def logmdigamma(x: np.ndarray | float) -> np.ndarray:
    """log(x) − digamma(x), as statmod's ``logmdigamma``."""
    return np.log(x) - special.digamma(x)
