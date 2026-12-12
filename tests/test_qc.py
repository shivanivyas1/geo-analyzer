import warnings

import numpy as np
import pytest

from geo_analyzer.qc import (
    QUARTILES,
    flag_outliers,
    median_correlations,
    sample_correlations,
    sample_quartiles,
)


def test_each_sample_gets_its_minimum_quartiles_and_maximum():
    matrix = np.array([[1.0, 10.0], [2.0, 20.0], [3.0, 30.0], [4.0, 40.0], [5.0, 50.0]])
    assert sample_quartiles(matrix) == {
        "min": [1.0, 10.0],
        "q1": [2.0, 20.0],
        "median": [3.0, 30.0],
        "q3": [4.0, 40.0],
        "max": [5.0, 50.0],
    }


def test_quartiles_interpolate_like_r_quantile_type_7():
    # In R, quantile(c(1, 2, 3, 4)) gives 1.75, 2.5 and 3.25 for the quartiles.
    result = sample_quartiles(np.array([[1.0], [2.0], [3.0], [4.0]]))
    assert [result[key][0] for key in QUARTILES] == [1.0, 1.75, 2.5, 3.25, 4.0]


def test_missing_values_are_ignored_and_an_empty_sample_gives_none():
    matrix = np.array([[1.0, np.nan], [np.nan, np.nan], [3.0, np.nan]])
    with warnings.catch_warnings():
        warnings.simplefilter("error")  # numpy's "All-NaN slice" warning must not escape
        result = sample_quartiles(matrix)
    assert result["median"] == [2.0, None]
    assert result["max"] == [3.0, None]


def test_rejects_input_that_is_not_a_filled_two_dimensional_matrix():
    with pytest.raises(ValueError, match="2-D"):
        sample_quartiles(np.ones(3))
    with pytest.raises(ValueError, match="empty"):
        sample_quartiles(np.ones((0, 3)))


def test_correlations_are_pearson_between_samples():
    m = np.random.default_rng(5).normal(size=(50, 4))
    np.testing.assert_allclose(sample_correlations(m), np.corrcoef(m, rowvar=False), rtol=1e-12)


def test_genes_missing_in_any_sample_are_left_out_of_correlations():
    m = np.random.default_rng(6).normal(size=(50, 4))
    m[0, 1] = np.nan
    expected = np.corrcoef(m[1:], rowvar=False)
    np.testing.assert_allclose(sample_correlations(m), expected, rtol=1e-12)


def test_median_correlation_leaves_out_the_sample_itself():
    corr = np.array([[1.0, 0.9, 0.8], [0.9, 1.0, 0.7], [0.8, 0.7, 1.0]])
    np.testing.assert_allclose(median_correlations(corr), [0.85, 0.8, 0.75])


def test_a_sample_far_below_the_others_is_flagged():
    flags, cutoff = flag_outliers(np.array([0.95, 0.96, 0.94, 0.95, 0.97, 0.80]))
    assert flags.tolist() == [False, False, False, False, False, True]
    # median 0.95; MAD 0.01, scaled by 1.4826 to match a standard deviation for normal data
    assert cutoff == pytest.approx(0.95 - 3 * 1.482602218505602 * 0.01)


def test_identical_samples_raise_no_flags():
    flags, cutoff = flag_outliers(np.full(5, 0.95))
    assert not flags.any()
    assert cutoff == pytest.approx(0.95)
