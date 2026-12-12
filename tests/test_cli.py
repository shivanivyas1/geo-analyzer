from pathlib import Path

from geo_analyzer.__main__ import main
from geo_analyzer.config import HALLMARK_GMT, PRECOMPUTED_COMPARISONS

REPO = Path(__file__).parents[1]


def test_fetch_then_prepare_from_the_command_line(tmp_path, geo_mirror, capsys):
    data_dir = str(tmp_path / "data")

    assert main(["fetch", "GSE10072", "--data-dir", data_dir, "--base-url", geo_mirror]) == 0
    assert main(["prepare", "GSE10072", "--data-dir", data_dir]) == 0

    output = capsys.readouterr().out
    assert "pairs: 2" in output
    assert (tmp_path / "data" / "processed" / "GSE10072" / "summary.json").exists()


def test_prepare_before_fetch_fails_with_a_helpful_message(tmp_path, capsys):
    exit_code = main(["prepare", "GSE10072", "--data-dir", str(tmp_path / "data")])

    assert exit_code == 1
    assert "fetch GSE10072" in capsys.readouterr().err


def test_collapse_method_option_is_passed_through(tmp_path, geo_mirror):
    data_dir = str(tmp_path / "data")
    main(["fetch", "GSE10072", "--data-dir", data_dir, "--base-url", geo_mirror])

    main(["prepare", "GSE10072", "--data-dir", data_dir, "--collapse", "max_iqr"])

    genes_csv = (tmp_path / "data" / "processed" / "GSE10072" / "genes.csv").read_text()
    assert "214528_s_at" in genes_csv


def test_export_writes_a_bundle_from_the_command_line(
    tmp_path, geo_mirror, capsys, monkeypatch, mini_comparisons
):
    monkeypatch.setitem(PRECOMPUTED_COMPARISONS, "GSE10072", mini_comparisons)
    data_dir = str(tmp_path / "data")
    main(["fetch", "GSE10072", "--data-dir", data_dir, "--base-url", geo_mirror])
    main(["prepare", "GSE10072", "--data-dir", data_dir])

    out = str(tmp_path / "bundle")
    gene_sets = str(REPO / HALLMARK_GMT)
    command = ["export", "GSE10072", "--data-dir", data_dir, "--out", out, "--gene-sets", gene_sets]
    assert main(command) == 0
    assert (tmp_path / "bundle" / "manifest.json").exists()
    output = capsys.readouterr().out
    assert "quality:" in output and "tumor-vs-normal:" in output and "genes tested" in output


def test_export_before_prepare_fails_with_a_helpful_message(tmp_path, capsys):
    out = str(tmp_path / "bundle")
    assert main(["export", "GSE10072", "--data-dir", str(tmp_path / "data"), "--out", out]) == 1
    assert "prepare GSE10072" in capsys.readouterr().err
