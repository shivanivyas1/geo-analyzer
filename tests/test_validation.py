import numpy as np
import pandas as pd
import pytest

from geo_analyzer.validation import (
    find_complete_pairs,
    validate_comparison,
    validate_expression,
    validate_groups,
    validate_sample_matching,
)


def _expression(columns=("s1", "s2"), index=("p1", "p2")) -> pd.DataFrame:
    return pd.DataFrame(
        np.arange(len(index) * len(columns), dtype=float).reshape(len(index), len(columns)),
        index=list(index),
        columns=list(columns),
    )


def _metadata(rows: dict[str, dict]) -> pd.DataFrame:
    return pd.DataFrame.from_dict(rows, orient="index")


# ------------------------------------------------------------------ expression


def test_clean_expression_matrix_passes():
    report = validate_expression(_expression())

    assert report.ok
    assert report.info["missing_values"] == 0


def test_non_numeric_values_are_an_error_naming_the_column():
    expression = _expression()
    expression["s2"] = ["1.0", "abc"]

    report = validate_expression(expression)

    assert not report.ok
    assert "s2" in report.errors[0]


def test_duplicate_probe_ids_are_an_error():
    report = validate_expression(_expression(index=("p1", "p1")))

    assert not report.ok
    assert "p1" in " ".join(report.errors)


def test_duplicate_sample_names_are_an_error():
    report = validate_expression(_expression(columns=("s1", "s1")))

    assert not report.ok
    assert "s1" in " ".join(report.errors)


def test_missing_values_are_counted_as_a_warning_not_an_error():
    expression = _expression()
    expression.loc["p2", "s1"] = np.nan

    report = validate_expression(expression)

    assert report.ok
    assert report.info["missing_values"] == 1
    assert len(report.warnings) == 1


def test_empty_matrix_is_an_error():
    report = validate_expression(pd.DataFrame())

    assert not report.ok


# --------------------------------------------------------------- sample matching


def test_metadata_sample_absent_from_expression_is_an_error():
    metadata = _metadata({"s1": {"g": "a"}, "s2": {"g": "b"}, "s3": {"g": "b"}})

    report = validate_sample_matching(_expression(), metadata)

    assert not report.ok
    assert "s3" in " ".join(report.errors)


def test_expression_sample_without_metadata_is_an_error():
    metadata = _metadata({"s1": {"g": "a"}})

    report = validate_sample_matching(_expression(), metadata)

    assert not report.ok
    assert "s2" in " ".join(report.errors)


def test_matching_samples_pass():
    metadata = _metadata({"s2": {"g": "b"}, "s1": {"g": "a"}})  # order does not matter

    assert validate_sample_matching(_expression(), metadata).ok


# ------------------------------------------------------------------------ groups


def test_missing_group_column_is_an_error():
    metadata = _metadata({"s1": {"tissue": "tumor"}, "s2": {"tissue": "normal"}})

    assert not validate_groups(metadata, "treatment").ok


def test_empty_group_label_is_an_error_naming_the_sample():
    metadata = _metadata({"s1": {"tissue": "tumor"}, "s2": {"tissue": " "}})

    report = validate_groups(metadata, "tissue")

    assert not report.ok
    assert "s2" in " ".join(report.errors)


def test_single_group_is_an_error():
    metadata = _metadata({"s1": {"tissue": "tumor"}, "s2": {"tissue": "tumor"}})

    assert not validate_groups(metadata, "tissue").ok


def test_group_sizes_are_reported():
    metadata = _metadata({"s1": {"t": "tumor"}, "s2": {"t": "tumor"}, "s3": {"t": "normal"}})

    assert validate_groups(metadata, "t").info["group_sizes"] == {"tumor": 2, "normal": 1}


# -------------------------------------------------------------------- comparison


@pytest.fixture
def paired_metadata() -> pd.DataFrame:
    # Same layout as the GSE10072 mini fixture: 4 patients, 2 complete pairs.
    return _metadata(
        {
            "S1": {"tissue": "tumor", "patient_id": "GT00001"},
            "S2": {"tissue": "normal", "patient_id": "GT00001"},
            "S3": {"tissue": "tumor", "patient_id": "GT00002"},
            "S4": {"tissue": "normal", "patient_id": "GT00002"},
            "S5": {"tissue": "tumor", "patient_id": "GT00003"},
            "S6": {"tissue": "normal", "patient_id": "GT00004"},
        }
    )


def test_comparison_needs_minimum_samples_per_group(paired_metadata):
    report = validate_comparison(paired_metadata, "tissue", "normal", "tumor", min_per_group=4)

    assert not report.ok
    assert "normal" in " ".join(report.errors)


def test_comparison_with_unknown_group_is_an_error(paired_metadata):
    report = validate_comparison(paired_metadata, "tissue", "normal", "metastasis", min_per_group=1)

    assert not report.ok
    assert "metastasis" in " ".join(report.errors)


def test_complete_pairs_are_patients_with_one_sample_in_each_group(paired_metadata):
    pairs = find_complete_pairs(paired_metadata, "tissue", "normal", "tumor", "patient_id")

    assert pairs.to_dict("records") == [
        {"patient_id": "GT00001", "sample_a": "S2", "sample_b": "S1"},
        {"patient_id": "GT00002", "sample_a": "S4", "sample_b": "S3"},
    ]


def test_paired_comparison_reports_the_number_of_pairs(paired_metadata):
    report = validate_comparison(
        paired_metadata, "tissue", "normal", "tumor", min_per_group=1, paired_by="patient_id"
    )

    assert report.ok
    assert report.info["complete_pairs"] == 2


def test_patient_with_two_samples_in_one_group_cannot_be_paired(paired_metadata):
    paired_metadata.loc["S5", "patient_id"] = "GT00001"  # GT00001 now has two tumors

    report = validate_comparison(
        paired_metadata, "tissue", "normal", "tumor", min_per_group=1, paired_by="patient_id"
    )

    assert not report.ok
    assert "GT00001" in " ".join(report.errors)
