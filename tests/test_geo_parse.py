import gzip
import math

import pytest

from geo_analyzer.geo_parse import parse_platform_annotation, parse_series_matrix

# ---------------------------------------------------------------- series matrix


def test_expression_table_has_one_row_per_probe_and_one_column_per_sample(mini_matrix_text):
    matrix = parse_series_matrix(mini_matrix_text)

    assert matrix.expression.shape == (8, 6)
    assert list(matrix.expression.columns) == [f"GSM000000{i}" for i in range(1, 7)]
    assert matrix.expression.loc["1053_at", "GSM0000003"] == 7.5


def test_sample_characteristics_become_columns(mini_matrix_text):
    samples = parse_series_matrix(mini_matrix_text).samples

    assert samples.loc["GSM0000002", "title"] == "Normal Lung_GT00001"
    assert samples.loc["GSM0000002", "Cigarette Smoking Status"] == "Current Smoker"
    assert samples.loc["GSM0000003", "Age at Diagnosis"] == "70"


def test_characteristic_without_space_after_colon_is_split(mini_matrix_text):
    # GSE10072 writes "Stage:IA" rather than "Stage: IA".
    samples = parse_series_matrix(mini_matrix_text).samples

    assert samples.loc["GSM0000005", "Stage"] == "IIA"


def test_repeated_series_fields_are_all_kept(mini_matrix_text):
    matrix = parse_series_matrix(mini_matrix_text)

    assert matrix.series["summary"] == ["First summary line.", "Keywords: test fixture"]
    assert matrix.accession == "GSE10072"
    assert matrix.platforms == ["GPL96"]


def test_gzip_bytes_are_accepted(mini_matrix_text):
    compressed = gzip.compress(mini_matrix_text.encode())

    matrix = parse_series_matrix(compressed)

    assert matrix.expression.loc["1053_at", "GSM0000003"] == 7.5


def test_null_values_become_missing():
    text = "\n".join(
        [
            '!Series_geo_accession\t"GSE1"',
            '!Sample_geo_accession\t"GSM1"\t"GSM2"',
            "!series_matrix_table_begin",
            '"ID_REF"\t"GSM1"\t"GSM2"',
            '"p1"\t1.5\tnull',
            "!series_matrix_table_end",
        ]
    )

    expression = parse_series_matrix(text).expression

    assert expression.loc["p1", "GSM1"] == 1.5
    assert math.isnan(expression.loc["p1", "GSM2"])


def test_characteristic_without_colon_is_kept_under_a_fallback_name():
    text = "\n".join(
        [
            '!Series_geo_accession\t"GSE1"',
            '!Sample_geo_accession\t"GSM1"',
            '!Sample_characteristics_ch1\t"lung tumor"',
            "!series_matrix_table_begin",
            '"ID_REF"\t"GSM1"',
            '"p1"\t1.0',
            "!series_matrix_table_end",
        ]
    )

    samples = parse_series_matrix(text).samples

    assert samples.loc["GSM1", "characteristics_ch1_1"] == "lung tumor"


def test_characteristic_named_like_a_geo_field_is_kept_apart():
    text = "\n".join(
        [
            '!Series_geo_accession\t"GSE1"',
            '!Sample_type\t"RNA"',
            '!Sample_geo_accession\t"GSM1"',
            '!Sample_characteristics_ch1\t"type: tumor"',
            "!series_matrix_table_begin",
            '"ID_REF"\t"GSM1"',
            '"p1"\t1.0',
            "!series_matrix_table_end",
        ]
    )

    matrix = parse_series_matrix(text)

    assert matrix.fields.loc["GSM1", "type"] == "RNA"
    assert matrix.characteristics.loc["GSM1", "type"] == "tumor"
    with pytest.raises(ValueError, match="clash"):
        _ = matrix.samples


def test_text_without_expression_table_is_rejected():
    with pytest.raises(ValueError, match="table"):
        parse_series_matrix('!Series_geo_accession\t"GSE1"\n')


# ---------------------------------------------------------- platform annotation


def test_annotation_table_keeps_gene_columns_as_text(mini_annot_text):
    table = parse_platform_annotation(mini_annot_text).table

    assert list(table.columns) == ["probe_id", "gene_title", "gene_symbol", "gene_id"]
    assert len(table) == 7
    row = table.set_index("probe_id").loc["1053_at"]
    assert row["gene_symbol"] == "RFC2"
    assert row["gene_id"] == "5982"


def test_annotation_without_gene_has_empty_text_not_nan(mini_annot_text):
    table = parse_platform_annotation(mini_annot_text).table.set_index("probe_id")

    assert table.loc["1316_at", "gene_id"] == ""


def test_annotation_header_gives_platform_and_date(mini_annot_text):
    annotation = parse_platform_annotation(mini_annot_text)

    assert annotation.platform == "GPL96"
    assert annotation.date == "Aug 09 2016"


def test_annotation_missing_required_column_is_rejected():
    text = "!platform_table_begin\nID\tGene title\n1053_at\tsomething\n!platform_table_end\n"

    with pytest.raises(ValueError, match="Gene symbol"):
        parse_platform_annotation(text)
