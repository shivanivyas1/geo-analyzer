import warnings

import numpy as np
import pytest

from geo_analyzer.qc import QUARTILES, sample_quartiles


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
