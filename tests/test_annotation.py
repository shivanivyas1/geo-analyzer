import numpy as np
import pandas as pd
import pytest

from geo_analyzer.annotation import classify_probes, collapse_to_genes, summarize_annotation
from geo_analyzer.geo_parse import parse_platform_annotation, parse_series_matrix


@pytest.fixture
def expression(mini_matrix_text) -> pd.DataFrame:
    return parse_series_matrix(mini_matrix_text).expression


@pytest.fixture
def probes(expression, mini_annot_text) -> pd.DataFrame:
    annotation = parse_platform_annotation(mini_annot_text).table
    return classify_probes(expression.index, annotation)


def test_every_probe_gets_a_status(probes):
    assert probes["status"].to_dict() == {
        "1007_s_at": "multi_gene",
        "1053_at": "unique",
        "117_at": "unique",
        "121_at": "unique",
        "214528_s_at": "unique",
        "1316_at": "unannotated",
        "AFFX-HUMGAPDH/M33197_3_at": "control",
        "999999_at": "not_in_annotation",
    }


def test_probe_listed_twice_in_annotation_is_an_error():
    annotation = pd.DataFrame(
        {
            "probe_id": ["p1", "p1"],
            "gene_title": ["a", "a"],
            "gene_symbol": ["A", "A"],
            "gene_id": ["1", "1"],
        }
    )

    with pytest.raises(ValueError, match="p1"):
        classify_probes(["p1"], annotation)


def test_max_mean_keeps_the_brightest_probe_for_each_gene(expression, probes):
    result = collapse_to_genes(expression, probes, method="max_mean")

    assert sorted(result.expression.index) == ["3310", "5982", "7849"]
    assert result.genes.loc["7849", "probe_id"] == "121_at"
    assert result.expression.loc["7849"].tolist() == [10.0] * 6


def test_max_iqr_keeps_the_most_variable_probe_for_each_gene(expression, probes):
    result = collapse_to_genes(expression, probes, method="max_iqr")

    assert result.genes.loc["7849", "probe_id"] == "214528_s_at"
    assert result.expression.loc["7849"].tolist() == [4.0, 12.0, 4.0, 12.0, 4.0, 12.0]


def test_gene_table_carries_the_gene_symbol(expression, probes):
    genes = collapse_to_genes(expression, probes).genes

    assert genes.loc["5982", "gene_symbol"] == "RFC2"


def test_ties_are_broken_by_probe_id_not_by_file_order():
    expression = pd.DataFrame([[5.0, 6.0], [5.0, 6.0]], index=["b_at", "a_at"])
    probes = pd.DataFrame(
        {
            "gene_id": ["1", "1"],
            "gene_symbol": ["G", "G"],
            "gene_title": ["", ""],
            "status": "unique",
        },
        index=pd.Index(["b_at", "a_at"], name="probe_id"),
    )

    assert collapse_to_genes(expression, probes).genes.loc["1", "probe_id"] == "a_at"


def test_probe_with_only_missing_values_is_never_chosen():
    expression = pd.DataFrame([[np.nan, np.nan], [1.0, 2.0]], index=["empty_at", "good_at"])
    probes = pd.DataFrame(
        {
            "gene_id": ["1", "1"],
            "gene_symbol": ["G", "G"],
            "gene_title": ["", ""],
            "status": "unique",
        },
        index=pd.Index(["empty_at", "good_at"], name="probe_id"),
    )

    result = collapse_to_genes(expression, probes)

    assert result.genes.loc["1", "probe_id"] == "good_at"
    assert result.n_probes_all_missing == 1


def test_unknown_collapse_method_is_an_error(expression, probes):
    with pytest.raises(ValueError, match="median"):
        collapse_to_genes(expression, probes, method="median")


def test_summary_accounts_for_every_probe(expression, probes):
    summary = summarize_annotation(probes, collapse_to_genes(expression, probes))

    assert summary == {
        "probes_total": 8,
        "probes_unique_gene": 4,
        "probes_multi_gene": 1,
        "probes_unannotated": 1,
        "probes_not_in_annotation": 1,
        "probes_control": 1,
        "probes_all_missing": 0,
        "probes_dropped_by_collapsing": 1,
        "genes": 3,
    }
