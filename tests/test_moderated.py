"""limma's moderated t-test (decision D20), checked against limma's own definitions: its
linear models fitted by least squares, a known prior recovered from simulated variances, and
the special cases in its source. The check against limma itself is test_limma_reference.py."""

import numpy as np
import pytest
from scipy import special, stats

from geo_analyzer.moderated import (
    fit_f_dist,
    moderated_paired_t,
    moderated_t,
    squeeze_var,
    trigamma_inverse,
)


@pytest.mark.parametrize("y", [0.01, 0.5, 1.0, 3.0, 10.0, 1e3])
def test_trigamma_inverse_undoes_trigamma(y):
    assert trigamma_inverse(float(special.polygamma(1, y))) == pytest.approx(y, rel=1e-7)


def test_trigamma_inverse_handles_values_beyond_newtons_range_as_limma_does():
    assert trigamma_inverse(4e8) == 1 / np.sqrt(4e8)
    assert trigamma_inverse(1e-7) == 1 / 1e-7


def test_fit_f_dist_recovers_a_known_prior():
    rng = np.random.default_rng(3)
    prior_df, prior_var, df, genes = 4.0, 0.05, 6.0, 20_000
    true_var = prior_df * prior_var / rng.chisquare(prior_df, genes)
    sample_var = true_var * rng.chisquare(df, genes) / df
    scale, df2 = fit_f_dist(sample_var, np.full(genes, df))
    assert df2 == pytest.approx(prior_df, rel=0.1)
    assert scale == pytest.approx(prior_var, rel=0.05)


def test_fit_f_dist_gives_infinite_df_when_variances_agree():
    rng = np.random.default_rng(4)
    sample_var = 0.05 * (1 + 0.01 * rng.standard_normal(100))
    scale, df2 = fit_f_dist(sample_var, np.full(100, 6.0))
    assert df2 == np.inf
    assert scale == pytest.approx(sample_var.mean(), rel=1e-12)


def fit(y, design, coefficient):
    """limma's lmFit for one gene without missing values: the coefficient, its unscaled
    standard deviation, the residual variance and its degrees of freedom."""
    beta, rss, rank, _ = np.linalg.lstsq(design, y, rcond=None)
    df = len(y) - rank
    unscaled = np.sqrt(np.linalg.inv(design.T @ design)[coefficient, coefficient])
    return beta[coefficient], unscaled, rss[0] / df, df


def limma_t(coef, unscaled, variance, df):
    """limma's eBayes: posterior variances, then t and its p on the total df."""
    posterior, prior_df, _ = squeeze_var(variance, df)
    t = coef / unscaled / np.sqrt(posterior)
    p = 2 * stats.t.sf(np.abs(t), np.minimum(df + prior_df, df.sum()))
    return t, p, prior_df


def test_moderated_t_matches_limmas_two_group_model():
    rng = np.random.default_rng(5)
    a, b = rng.normal(8, 0.5, (50, 4)), rng.normal(8.3, 0.5, (50, 5))
    design = np.column_stack([np.ones(9), np.r_[np.zeros(4), np.ones(5)]])
    fits = np.array([fit(np.r_[a[g], b[g]], design, 1) for g in range(50)]).T
    t, p, prior_df = limma_t(*fits)
    result = moderated_t(a, b)
    np.testing.assert_allclose(result.t, t, rtol=1e-10)
    np.testing.assert_allclose(result.p, p, rtol=1e-10)
    np.testing.assert_allclose(result.log2fc, fits[0], rtol=1e-12)
    assert result.prior_df == pytest.approx(prior_df, rel=1e-12)


def test_paired_moderated_t_matches_limmas_patient_plus_group_model():
    rng = np.random.default_rng(6)
    a = rng.normal(8, 1, (50, 6))
    b = a + rng.normal(0.3, 0.5, (50, 6))
    design = np.column_stack([np.vstack([np.eye(6), np.eye(6)]), np.r_[np.zeros(6), np.ones(6)]])
    fits = np.array([fit(np.r_[a[g], b[g]], design, 6) for g in range(50)]).T
    t, p, prior_df = limma_t(*fits)
    result = moderated_paired_t(a, b)
    np.testing.assert_allclose(result.t, t, rtol=1e-8)
    np.testing.assert_allclose(result.p, p, rtol=1e-8)
    assert result.prior_df == pytest.approx(prior_df, rel=1e-8)
    assert (result.n_a == 6).all() and (result.n_b == 6).all()


def test_fewer_than_3_genes_are_not_moderated():
    rng = np.random.default_rng(7)
    a, b = rng.normal(8, 1, (2, 5)), rng.normal(9, 1, (2, 6))
    result = moderated_t(a, b)
    ref = stats.ttest_ind(b, a, axis=1, equal_var=True)
    np.testing.assert_allclose(result.t, ref.statistic, rtol=1e-10)
    np.testing.assert_allclose(result.p, ref.pvalue, rtol=1e-10)
    assert result.prior_df == 0


def test_genes_that_dont_vary_are_tested():
    rng = np.random.default_rng(8)
    a, b = rng.normal(8, 0.5, (30, 4)), rng.normal(8, 0.5, (30, 5))
    a[0], b[0] = 5.0, 5.0  # the same in every sample
    a[1], b[1] = 5.0, 6.0  # flat within each group
    result = moderated_t(a, b)
    assert (result.t[0], result.p[0]) == (0.0, 1.0)
    assert np.isfinite(result.t[1]) and result.t[1] > 0


def test_a_group_with_too_few_values_is_not_tested_or_used_for_the_prior():
    rng = np.random.default_rng(9)
    a, b = rng.normal(8, 0.5, (30, 4)), rng.normal(8, 0.5, (30, 5))
    a[0, :2] = np.nan  # 2 values left in group A
    result = moderated_t(a, b)
    assert np.isnan(result.t[0]) and np.isnan(result.p[0])
    pooled = (3 * a[1:].var(axis=1, ddof=1) + 4 * b[1:].var(axis=1, ddof=1)) / 7
    _, prior_df, prior_var = squeeze_var(pooled, np.full(29, 7.0))
    assert result.prior_df == pytest.approx(prior_df, rel=1e-12)
    assert result.prior_var == pytest.approx(prior_var, rel=1e-12)
