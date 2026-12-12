import warnings

import numpy as np
import pytest
from scipy import stats
from statsmodels.stats.multitest import multipletests

from geo_analyzer.stats import bh_fdr, paired_t, welch_t


def test_welch_matches_scipy():
    rng = np.random.default_rng(1)
    a, b = rng.normal(8, 1, (200, 7)), rng.normal(8.5, 2, (200, 11))
    result = welch_t(a, b)
    ref = stats.ttest_ind(b, a, axis=1, equal_var=False)
    np.testing.assert_allclose(result.t, ref.statistic, rtol=1e-10)
    np.testing.assert_allclose(result.p, ref.pvalue, rtol=1e-10)
    np.testing.assert_allclose(result.log2fc, b.mean(axis=1) - a.mean(axis=1), rtol=1e-12)


def test_paired_matches_scipy():
    rng = np.random.default_rng(2)
    a = rng.normal(8, 1, (200, 9))
    b = a + rng.normal(0.3, 0.5, (200, 9))
    result = paired_t(a, b)
    ref = stats.ttest_rel(b, a, axis=1)
    np.testing.assert_allclose(result.t, ref.statistic, rtol=1e-10)
    np.testing.assert_allclose(result.p, ref.pvalue, rtol=1e-10)
    np.testing.assert_allclose(result.log2fc, (b - a).mean(axis=1), rtol=1e-12)
    assert (result.n_a == 9).all() and (result.n_b == 9).all()


def test_higher_in_group_b_gives_positive_log2fc_and_t():
    result = welch_t(np.array([[1.0, 2.0, 3.0]]), np.array([[4.0, 5.0, 6.0]]))
    assert result.log2fc[0] == 3.0
    assert result.t[0] == pytest.approx(3 / np.sqrt(2 / 3))


def test_fewer_than_three_values_in_a_group_means_not_tested():
    a = np.array([[1.0, 2.0, np.nan], [1.0, 2.0, 3.0]])
    b = np.array([[4.0, 5.0, 6.0], [4.0, 5.0, 6.0]])
    result = welch_t(a, b)
    assert np.isnan(result.t[0]) and np.isnan(result.p[0])
    assert not np.isnan(result.p[1])
    assert result.n_a.tolist() == [2, 3]


def test_no_variance_in_either_group_means_not_tested():
    a = np.array([[5.0, 5.0, 5.0], [5.0, 5.0, 5.0]])
    b = np.array([[5.0, 5.0, 5.0], [6.0, 7.0, 8.0]])
    result = welch_t(a, b)
    assert np.isnan(result.p[0])  # both groups constant
    assert not np.isnan(result.p[1])  # one group varies: Welch's test still works


def test_missing_values_are_left_out_gene_by_gene():
    rng = np.random.default_rng(3)
    a, b = rng.normal(8, 1, (5, 6)), rng.normal(9, 1, (5, 6))
    a[0, 2] = np.nan
    result = welch_t(a, b)
    ref = stats.ttest_ind(b[0], a[0, [0, 1, 3, 4, 5]], equal_var=False)
    assert result.p[0] == pytest.approx(ref.pvalue, rel=1e-10)
    assert result.n_a.tolist() == [5, 6, 6, 6, 6]


def test_paired_uses_only_pairs_with_both_values():
    result = paired_t(np.array([[1.0, 2.0, 3.0, np.nan]]), np.array([[2.0, 4.0, 6.0, 8.0]]))
    assert result.n_a[0] == 3
    assert (result.log2fc[0], result.mean_a[0], result.mean_b[0]) == (2.0, 2.0, 4.0)


def test_untested_genes_raise_no_warnings():
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        welch_t(np.array([[np.nan] * 3, [5.0] * 3]), np.array([[1.0, 2.0, 3.0], [5.0] * 3]))
        paired_t(np.array([[np.nan] * 3]), np.array([[1.0, 2.0, 3.0]]))
        bh_fdr(np.array([np.nan, np.nan]))


def test_bh_matches_statsmodels():
    p = np.random.default_rng(4).uniform(size=500) ** 3
    np.testing.assert_allclose(bh_fdr(p), multipletests(p, method="fdr_bh")[1], rtol=1e-12)


def test_bh_leaves_untested_genes_out():
    fdr = bh_fdr(np.array([0.01, np.nan, 0.04, 0.03]))
    np.testing.assert_allclose(fdr, [0.03, np.nan, 0.04, 0.04])
