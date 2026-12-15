"""Opening any GEO series: sample fields, patient field, default comparison, preparation."""

from __future__ import annotations

import json
from pathlib import Path

import pandas as pd
import pytest

from geo_analyzer.bundle import read_bundle
from geo_analyzer.series import (
    UnsupportedSeriesError,
    comparison_id,
    default_comparison,
    find_patient_field,
    prepare_series,
    read_header,
    sample_fields,
    series_bundle,
    source_record,
    trait_fields,
)
from geo_analyzer.validation import ValidationError

FIXTURES = Path(__file__).parent / "fixtures"
SERIES = (FIXTURES / "gse900001_series_matrix.txt").read_bytes()
ANNOTATION = (FIXTURES / "gpl900001.annot").read_bytes()
GENE_SETS = {"SET_A": [str(1001 + i) for i in range(12)]}


def frame(**columns):
    return pd.DataFrame(
        columns, index=[f"GSM{i}" for i in range(len(next(iter(columns.values()))))]
    )


def test_fields_keep_file_order_values_as_written_and_numbers():
    fields = frame(source_name_ch1=["Lung tumor ", "Normal lung", "Normal lung"])
    chars = frame(title=["a", "b", "c"], stage=["IA", "n/a", ""], age=["61", "", "70"])
    table = sample_fields(fields, chars)
    assert list(table.columns) == ["source name", "title (2)", "stage", "age"]
    assert table["source name"].iloc[0] == "Lung tumor"
    assert table["stage"].tolist()[:2] == ["IA", "n/a"] and pd.isna(table["stage"].iloc[2])
    assert table["age"].iloc[0] == 61 and pd.isna(table["age"].iloc[1])
    # "inf" is not a number a sample field can hold (JSON has no infinity)
    assert sample_fields(fields, frame(dose=["1", "inf", "2"]))["dose"].tolist()[1] == "inf"


def test_patient_field_is_the_one_whose_values_name_two_samples():
    table = frame(
        subject=["S1", "S1", "S2", "S2", "S3", "S3"],
        batch=["B1", "B1", "B1", "B2", "B2", "B3"],  # B1 on three samples: ruled out
        pair=["P1", "P1", "P2", "P2", "P3", "P4"],  # only two shared values
    )
    assert find_patient_field(table) == "subject"
    assert find_patient_field(table[["batch", "pair"]]) is None


def test_traits_leave_out_constant_unique_and_patient_fields():
    table = frame(
        kind=["a", "a", "b", "b"],
        same=["x"] * 4,
        ids=["1a", "2b", "3c", "4d"],
        age=[1, 2, 3, 4],
        subject=["S1", "S1", "S2", "S2"],
    )
    assert trait_fields(table, "subject") == ["kind", "age"]


@pytest.mark.parametrize(
    ("values", "a", "b"),
    [
        (["Lung tumor"] * 4 + ["Normal lung"] * 4, "Normal lung", "Lung tumor"),
        (["COPD"] * 3 + ["asthma"] * 3, "COPD", "asthma"),
        (["control"] * 5 + ["drug A"] * 4 + ["drug B"] * 3, "control", "drug A"),
    ],
)
def test_default_comparison_picks_two_groups_and_the_reference(values, a, b):
    table = frame(group=values)
    choice = default_comparison(table, ["group"])
    assert (choice["trait"], choice["group_a"], choice["group_b"]) == ("group", a, b)


def test_no_default_when_no_field_has_two_groups_of_three():
    assert default_comparison(frame(group=["a", "a", "b", "b", "b"]), ["group"]) is None


def test_comparison_id_is_a_lower_case_slug():
    assert comparison_id({"group_a": "Normal lung", "group_b": "Lung tumor"}) == (
        "lung-tumor-vs-normal-lung"
    )


@pytest.mark.parametrize(
    ("old", "new", "message"),
    [
        (
            '"Homo sapiens"',
            '"Mus musculus"',
            "GSE900001 is from Mus musculus. Only human series are supported, "
            "because the pathway gene sets are human.",
        ),
        (
            '!Sample_channel_count\t"1"',
            '!Sample_channel_count\t"2"',
            "GSE900001 uses two-colour arrays, which measure ratios between samples. "
            "Only one-colour arrays are supported.",
        ),
        (
            '!Series_platform_id\t"GPL900001"',
            '!Series_platform_id\t"GPL570"\t"GPL96"',
            "GSE900001 has a separate file for each platform (GPL570, GPL96). "
            "Series with several platforms aren't supported yet.",
        ),
        (
            '"P001"',
            '!series_matrix_table_end\n"P001"',
            "GSE900001 has no expression values in its series matrix. RNA-seq series usually "
            "keep them in separate files, which this app can't read yet.",
        ),
    ],
)
def test_unsupported_series_get_their_message(old, new, message):
    text = SERIES.decode().replace(old, new, 1 if old == '"P001"' else -1)
    with pytest.raises(UnsupportedSeriesError) as error:
        prepare_series("GSE900001", text.encode(), ANNOTATION)
    assert str(error.value) == message


def test_probes_missing_from_the_annotation_are_refused():
    lines = ANNOTATION.decode().splitlines()
    short = "\n".join(line for line in lines if not line.startswith(("P01", "P02", "P03")))
    with pytest.raises(UnsupportedSeriesError, match="Only 9 of 30 probes of GSE900001 are in"):
        prepare_series("GSE900001", SERIES, short.encode())


def test_a_file_for_another_series_is_refused():
    with pytest.raises(
        UnsupportedSeriesError, match="The downloaded file is for GSE900001, not GSE5."
    ):
        prepare_series("GSE5", SERIES, ANNOTATION)


def test_text_in_the_value_table_stops_preparation():
    with pytest.raises(ValidationError):
        prepare_series("GSE900001", SERIES.replace(b"\t6.", b"\tabc", 1), ANNOTATION)


def test_the_fixture_prepares_into_28_genes_with_subject_as_patient():
    assert read_header(SERIES).platforms == ["GPL900001"]
    prepared = prepare_series("GSE900001", SERIES, ANNOTATION)
    summary = prepared.summary
    assert prepared.gene_expression.shape == (28, 8)
    assert summary["patient_field"] == "subject"
    assert summary["traits"] == ["source name", "type", "Smoking Status", "age", "batch", "stage"]
    assert list(prepared.metadata.columns[:3]) == ["title", "patient_id", "source name"]


def test_series_bundle_holds_the_default_comparison_and_its_results():
    prepared = prepare_series("GSE900001", SERIES, ANNOTATION)
    sources = {
        "series_matrix": source_record("https://x/m.txt.gz", "m.txt.gz", SERIES),
        "annotation": {
            "GPL900001": source_record("https://x/a.annot.gz", "a.annot.gz", ANNOTATION)
        },
    }
    manifest, files = series_bundle(prepared, GENE_SETS, sources)
    assert manifest["origin"] == "browser"
    assert manifest["default_comparison"] == "lung-tumor-vs-normal-lung"
    assert manifest["citation"] == "A made-up lung series for tests. PubMed 12345678"
    assert manifest["source"]["series_matrix"]["bytes"] == len(SERIES)
    assert {
        "qc.json",
        "pca.json",
        "compare.lung-tumor-vs-normal-lung.json",
        "pathways.lung-tumor-vs-normal-lung.json",
    } <= set(files)
    compare = json.loads(files["compare.lung-tumor-vs-normal-lung.json"])
    assert len(compare["samples_a"]) == len(compare["samples_b"]) == 4
    read_bundle(files)
