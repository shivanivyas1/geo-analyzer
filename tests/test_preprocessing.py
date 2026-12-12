import math

import numpy as np
import pandas as pd

from geo_analyzer.preprocessing import check_log_scale, log2_transform


def _frame(values) -> pd.DataFrame:
    return pd.DataFrame(np.asarray(values, dtype=float))


def test_rma_like_values_are_recognised_as_already_log2():
    # Typical RMA output: roughly 2-15 on a log2 scale.
    check = check_log_scale(_frame(np.linspace(2.0, 15.0, 100).reshape(20, 5)))

    assert check.needs_log2 is False


def test_raw_intensities_need_log2():
    # Raw microarray intensities run into the thousands: 99th percentile > 100.
    check = check_log_scale(_frame(np.linspace(50.0, 20000.0, 100).reshape(20, 5)))

    assert check.needs_log2 is True


def test_wide_positive_range_needs_log2_even_below_100():
    # 99th percentile is under 100, but max - min > 50 and the 25th percentile is > 0.
    check = check_log_scale(_frame(np.arange(1.0, 100.0).reshape(9, 11)))

    assert check.needs_log2 is True


def test_log_ratios_with_negative_values_are_left_alone():
    check = check_log_scale(_frame(np.linspace(-3.0, 3.0, 100).reshape(20, 5)))

    assert check.needs_log2 is False


def test_check_reports_the_quantiles_it_used():
    check = check_log_scale(_frame([[1.0, 2.0], [3.0, 5.0]]))

    assert check.quantiles["min"] == 1.0
    assert check.quantiles["max"] == 5.0


def test_log2_transform_turns_non_positive_values_into_missing():
    transformed, n_non_positive = log2_transform(_frame([[0.0, 1.0, 4.0], [-1.0, 8.0, 16.0]]))

    assert n_non_positive == 2
    assert math.isnan(transformed.iloc[0, 0])
    assert math.isnan(transformed.iloc[1, 0])
    assert transformed.iloc[0, 1:].tolist() == [0.0, 2.0]
    assert transformed.iloc[1, 1:].tolist() == [3.0, 4.0]


def test_log2_transform_keeps_row_and_column_labels():
    frame = pd.DataFrame([[2.0, 4.0]], index=["probe_a"], columns=["s1", "s2"])

    transformed, _ = log2_transform(frame)

    assert list(transformed.index) == ["probe_a"]
    assert list(transformed.columns) == ["s1", "s2"]
