import json

import pandas as pd
import pytest
from conftest import make_geo_mirror

from geo_analyzer.fetch import fetch_series
from geo_analyzer.prepare import format_summary, prepare_dataset, write_prepared
from geo_analyzer.validation import ValidationError


@pytest.fixture
def raw_dir(tmp_path, geo_mirror):
    raw = tmp_path / "raw"
    fetch_series("GSE10072", raw, base_url=geo_mirror)
    return raw


def test_summary_describes_the_study_design(raw_dir):
    summary = prepare_dataset("GSE10072", raw_dir).summary

    assert summary["samples"] == 6
    assert summary["tissue_counts"] == {"normal": 3, "tumor": 3}
    assert summary["patients"] == 4
    assert summary["complete_pairs"] == 2
    assert summary["smoking_by_tissue"]["tumor"] == {"current": 1, "former": 1, "never": 1}


def test_summary_records_scale_check_and_annotation_provenance(raw_dir):
    summary = prepare_dataset("GSE10072", raw_dir).summary

    assert summary["log_scale"]["needs_log2"] is False
    assert summary["annotation"]["genes"] == 3
    assert summary["annotation_file"]["date"] == "Aug 09 2016"


def test_metadata_rows_follow_expression_column_order(raw_dir):
    prepared = prepare_dataset("GSE10072", raw_dir)

    assert list(prepared.metadata.index) == list(prepared.gene_expression.columns)


def test_raw_intensities_are_log2_transformed(tmp_path, mini_matrix_text, mini_annot_text):
    # Replace every log2 value v with 2**v * 100, i.e. raw-looking intensities.
    lines = mini_matrix_text.splitlines()
    begin = lines.index("!series_matrix_table_begin")
    end = lines.index("!series_matrix_table_end")
    for i in range(begin + 2, end):
        probe, *values = lines[i].split("\t")
        lines[i] = "\t".join([probe] + [str(2 ** float(v) * 100) for v in values])
    mirror = make_geo_mirror(tmp_path / "mirror", "\n".join(lines) + "\n", mini_annot_text)
    fetch_series("GSE10072", tmp_path / "raw", base_url=mirror)

    prepared = prepare_dataset("GSE10072", tmp_path / "raw")

    assert prepared.summary["log_scale"]["needs_log2"] is True
    assert prepared.gene_expression.loc["7849", "GSM0000001"] == pytest.approx(
        10 + 6.643856, abs=1e-6
    )


def test_validation_errors_stop_preparation(tmp_path, mini_matrix_text, mini_annot_text):
    broken = mini_matrix_text.replace('"ID_REF"\t"GSM0000001"', '"ID_REF"\t"GSM0000009"')
    mirror = make_geo_mirror(tmp_path / "mirror", broken, mini_annot_text)
    fetch_series("GSE10072", tmp_path / "raw", base_url=mirror)

    with pytest.raises(ValidationError) as failure:
        prepare_dataset("GSE10072", tmp_path / "raw")
    assert "GSM0000009" in str(failure.value)


def test_file_changed_after_download_is_refused(raw_dir):
    matrix_file = raw_dir / "GSE10072" / "GSE10072_series_matrix.txt.gz"
    matrix_file.write_bytes(matrix_file.read_bytes() + b"tampered")

    with pytest.raises(ValueError, match="checksum"):
        prepare_dataset("GSE10072", raw_dir)


def test_missing_download_explains_the_next_command(tmp_path):
    with pytest.raises(FileNotFoundError, match="fetch GSE10072"):
        prepare_dataset("GSE10072", tmp_path / "raw")


def test_written_files_can_be_read_back(raw_dir, tmp_path):
    out = tmp_path / "processed"
    write_prepared(prepare_dataset("GSE10072", raw_dir), out)

    genes = pd.read_csv(out / "expression_genes.csv.gz", index_col=0, dtype={"gene_id": str})
    assert genes.shape == (3, 6)
    assert genes.loc["7849"].tolist() == [10.0] * 6
    assert json.loads((out / "summary.json").read_text())["complete_pairs"] == 2
    assert pd.read_csv(out / "metadata.csv", index_col=0).loc["GSM0000003", "smoking"] == "never"


def test_outputs_are_byte_identical_between_runs(raw_dir, tmp_path):
    write_prepared(prepare_dataset("GSE10072", raw_dir), tmp_path / "run1")
    write_prepared(prepare_dataset("GSE10072", raw_dir), tmp_path / "run2")

    for name in [
        "expression_genes.csv.gz",
        "expression_probes.csv.gz",
        "metadata.csv",
        "genes.csv",
    ]:
        assert (tmp_path / "run1" / name).read_bytes() == (tmp_path / "run2" / name).read_bytes()


def test_text_summary_states_the_key_numbers(raw_dir):
    text = format_summary(prepare_dataset("GSE10072", raw_dir).summary)

    assert "6 (normal 3, tumor 3)" in text
    assert "4 patients" in text
    assert "pairs: 2" in text


def test_summary_records_the_pubmed_id(raw_dir):
    assert prepare_dataset("GSE10072", raw_dir).summary["pubmed_ids"] == ["18297132"]
