import json

import pytest

from geo_analyzer.bundle import read_bundle


@pytest.fixture
def files(mini_bundle_dir):
    return {path.name: path.read_bytes() for path in mini_bundle_dir.iterdir()}


def test_reading_a_bundle_gives_back_the_matrix_and_its_labels(files):
    bundle = read_bundle(files)
    assert bundle.matrix.dtype == "float64" and bundle.matrix.shape == (3, 6)
    assert bundle.matrix[1].tolist() == [7.0, 6.0, 7.5, 6.5, 7.25, 6.25]
    assert bundle.genes["gene_id"] == ["3310", "5982", "7849"]
    assert bundle.samples["sample_id"][0] == "GSM0000001"


def test_a_missing_file_is_named(files):
    del files["expression.f32"]
    with pytest.raises(ValueError, match="missing expression.f32"):
        read_bundle(files)


@pytest.mark.parametrize("damage", ["cut short", "one byte changed"])
def test_a_damaged_matrix_is_refused(files, damage):
    data = bytearray(files["expression.f32"])
    if damage == "cut short":
        del data[-4:]
    else:
        data[0] ^= 0xFF
    files["expression.f32"] = bytes(data)
    with pytest.raises(ValueError, match="expression.f32 does not match manifest.json"):
        read_bundle(files)


def test_a_newer_bundle_format_is_refused(files):
    manifest = json.loads(files["manifest.json"])
    manifest["format_version"] = 5
    files["manifest.json"] = json.dumps(manifest).encode()
    with pytest.raises(ValueError, match="format 5"):
        read_bundle(files)


def test_reading_a_bundle_gives_back_its_gene_sets(files):
    gene_sets = read_bundle(files).gene_sets
    assert len(gene_sets) == 50
    assert gene_sets["HALLMARK_ADIPOGENESIS"][:2] == ["19", "11194"]
