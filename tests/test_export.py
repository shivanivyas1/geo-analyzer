import hashlib
import json

import numpy as np
import pandas as pd
import pytest

from geo_analyzer.analyses import run
from geo_analyzer.bundle import read_bundle
from geo_analyzer.config import GENE_SET_MAX, GENE_SET_MIN
from geo_analyzer.export import columns, export_bundle


def test_matrix_is_little_endian_float32_with_one_row_per_gene(mini_bundle_dir):
    raw = (mini_bundle_dir / "expression.f32").read_bytes()
    matrix = np.frombuffer(raw, dtype="<f4").reshape(3, 6)
    assert matrix[1].tolist() == [7.0, 6.0, 7.5, 6.5, 7.25, 6.25]  # gene 5982, RFC2


def test_tables_are_stored_column_by_column_in_matrix_order(mini_bundle_dir):
    samples = json.loads((mini_bundle_dir / "samples.json").read_text())
    genes = json.loads((mini_bundle_dir / "genes.json").read_text())
    assert list(samples)[0] == "sample_id"
    assert samples["sample_id"] == [f"GSM000000{i}" for i in range(1, 7)]
    assert samples["tissue"] == ["tumor", "normal", "tumor", "normal", "tumor", "normal"]
    assert samples["age"] == [65, 65, 70, 70, 58, 61]
    assert genes == {
        "gene_id": ["3310", "5982", "7849"],
        "gene_symbol": ["HSPA6", "RFC2", "PAX8"],
        "gene_title": [
            "heat shock protein family A (Hsp70) member 6",
            "replication factor C subunit 2",
            "paired box 8",
        ],
        "probe_id": ["117_at", "1053_at", "121_at"],
    }


def test_manifest_describes_the_dataset_and_checksums_each_file(mini_bundle_dir):
    manifest = json.loads((mini_bundle_dir / "manifest.json").read_text())
    raw = (mini_bundle_dir / "expression.f32").read_bytes()
    assert manifest["format_version"] == 4
    assert manifest["origin"] == "build"
    assert manifest["sample_fields"] == manifest["traits"]
    assert (manifest["accession"], manifest["n_genes"], manifest["n_samples"]) == ("GSE10072", 3, 6)
    assert manifest["tissue_counts"] == {"normal": 3, "tumor": 3}
    assert manifest["pubmed_ids"] == ["18297132"]
    assert set(manifest["files"]) == {
        "expression.f32",
        "genes.json",
        "samples.json",
        "gene_sets.json",
    }
    assert manifest["files"]["expression.f32"] == {
        "bytes": 72,
        "sha256": hashlib.sha256(raw).hexdigest(),
    }
    assert set(manifest["software"]) == {"geo_analyzer", "numpy", "pandas", "python", "scipy"}
    assert manifest["traits"] == ["tissue", "smoking", "sex", "age", "stage"]
    assert manifest["gene_sets"]["version"] == "2026.2.Hs"


def test_manifest_carries_the_preparation_summary(mini_bundle_dir):
    preparation = json.loads((mini_bundle_dir / "manifest.json").read_text())["preparation"]
    assert (preparation["annotation"]["probes_total"], preparation["annotation"]["genes"]) == (8, 3)
    assert preparation["collapse_method"] == "max_mean"
    assert preparation["annotation_file"]["date"] == "Aug 09 2016"
    assert (
        preparation["log_scale"]["explanation"]
        == "Values span 4.0-13.2: they already look log2-scaled."
    )
    assert preparation["validation_warnings"] == []


def test_manifest_cites_the_dataset(mini_bundle_dir):
    manifest = json.loads((mini_bundle_dir / "manifest.json").read_text())
    assert manifest["citation"] == "Landi et al. 2008, PLoS ONE, PMID 18297132"


def test_exporting_twice_gives_identical_files(mini_bundle_dir, tmp_path, export_mini):
    export_mini(tmp_path / "processed" / "GSE10072", tmp_path / "again")
    for path in mini_bundle_dir.iterdir():
        assert (tmp_path / "again" / path.name).read_bytes() == path.read_bytes()


def test_gene_sets_are_stored_column_by_column(mini_bundle_dir):
    gene_sets = json.loads((mini_bundle_dir / "gene_sets.json").read_text())
    assert list(gene_sets) == ["name", "gene_ids"]
    assert len(gene_sets["name"]) == 50
    assert gene_sets["name"][0] == "HALLMARK_ADIPOGENESIS"
    assert gene_sets["gene_ids"][0][:2] == ["19", "11194"]


def test_export_refuses_gene_sets_that_are_not_the_hallmark_file(mini_bundle_dir, tmp_path):
    other = tmp_path / "other.gmt"
    other.write_text("SET_A\turl\t1\t2\n")
    with pytest.raises(ValueError, match="checksum mismatch"):
        export_bundle(tmp_path / "processed" / "GSE10072", tmp_path / "out", gene_sets_file=other)


def test_each_precomputed_result_is_what_the_worker_returns(mini_bundle_dir):
    manifest = json.loads((mini_bundle_dir / "manifest.json").read_text())
    files = {path.name: path.read_bytes() for path in mini_bundle_dir.iterdir()}
    bundle = read_bundle(files)
    assert [result["file"] for result in manifest["results"]] == [
        "qc.json",
        "pca.json",
        "compare.tumor-vs-normal.json",
        "pathways.tumor-vs-normal.json",
    ]
    for result in manifest["results"]:
        data = files[result["file"]]
        assert data.decode() == run(bundle, result["function"], result["kwargs"])
        assert (result["bytes"], result["sha256"]) == (len(data), hashlib.sha256(data).hexdigest())


def test_the_worker_downloads_only_the_inputs(mini_bundle_dir):
    manifest = json.loads((mini_bundle_dir / "manifest.json").read_text())
    assert set(manifest["files"]) == {
        "expression.f32",
        "samples.json",
        "genes.json",
        "gene_sets.json",
    }
    assert manifest["default_comparison"] == "tumor-vs-normal"


def test_missing_values_become_null():
    frame = pd.DataFrame(
        {"age": [61.0, np.nan], "stage": ["IA", None]}, index=pd.Index(["a", "b"], name="sample_id")
    )
    assert columns(frame) == {"sample_id": ["a", "b"], "age": [61.0, None], "stage": ["IA", None]}


def test_export_without_prepared_data_says_what_to_run(tmp_path):
    with pytest.raises(FileNotFoundError, match="prepare GSE10072"):
        export_bundle(tmp_path / "processed" / "GSE10072", tmp_path / "bundle")


def test_the_manifest_records_the_gene_set_size_window(mini_bundle_dir):
    manifest = json.loads((mini_bundle_dir / "manifest.json").read_text())
    assert manifest["gene_sets"]["min_size"] == GENE_SET_MIN
    assert manifest["gene_sets"]["max_size"] == GENE_SET_MAX
