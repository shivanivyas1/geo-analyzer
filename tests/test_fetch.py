import hashlib
import json
from pathlib import Path
from urllib.parse import urlparse

import pytest

from geo_analyzer.fetch import (
    DownloadError,
    download_file,
    fetch_series,
    platform_annot_url,
    series_matrix_url,
)

HELLO_SHA256 = "5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03"  # of b"hello\n"


# ------------------------------------------------------------------------- URLs


def test_series_matrix_url_follows_geo_folder_layout():
    assert series_matrix_url("GSE10072") == (
        "https://ftp.ncbi.nlm.nih.gov/geo/series/GSE10nnn/GSE10072/matrix/"
        "GSE10072_series_matrix.txt.gz"
    )


def test_series_with_three_digit_number_lives_in_the_bare_prefix_folder():
    assert series_matrix_url("GSE123") == (
        "https://ftp.ncbi.nlm.nih.gov/geo/series/GSEnnn/GSE123/matrix/GSE123_series_matrix.txt.gz"
    )


@pytest.mark.parametrize(
    ("platform", "url"),
    [
        ("GPL96", "https://ftp.ncbi.nlm.nih.gov/geo/platforms/GPLnnn/GPL96/annot/GPL96.annot.gz"),
        (
            "GPL6884",
            "https://ftp.ncbi.nlm.nih.gov/geo/platforms/GPL6nnn/GPL6884/annot/GPL6884.annot.gz",
        ),
    ],
)
def test_platform_annotation_url_follows_geo_folder_layout(platform, url):
    assert platform_annot_url(platform) == url


@pytest.mark.parametrize("accession", ["GSE10072x", "10072", "gse10072", "GDS123"])
def test_malformed_accession_is_rejected(accession):
    with pytest.raises(ValueError, match="accession"):
        series_matrix_url(accession)


# --------------------------------------------------------------------- download


def test_download_writes_the_file_and_records_its_checksum(tmp_path):
    source = tmp_path / "source.txt"
    source.write_bytes(b"hello\n")

    record = download_file(source.as_uri(), tmp_path / "out" / "copy.txt")

    assert (tmp_path / "out" / "copy.txt").read_bytes() == b"hello\n"
    assert record.sha256 == HELLO_SHA256
    assert record.bytes == 6
    assert record.file == "copy.txt"


def test_existing_download_is_reused_unless_forced(tmp_path):
    source = tmp_path / "source.txt"
    destination = tmp_path / "copy.txt"
    source.write_bytes(b"first\n")
    download_file(source.as_uri(), destination)
    source.write_bytes(b"second\n")

    download_file(source.as_uri(), destination)
    assert destination.read_bytes() == b"first\n"

    download_file(source.as_uri(), destination, force=True)
    assert destination.read_bytes() == b"second\n"


def test_failed_download_raises_a_clear_error_and_leaves_no_file(tmp_path):
    missing = (tmp_path / "does_not_exist.gz").as_uri()

    with pytest.raises(DownloadError, match="does_not_exist"):
        download_file(missing, tmp_path / "copy.gz")
    assert not (tmp_path / "copy.gz").exists()


# ------------------------------------------------------------------ fetch_series


def test_fetch_series_downloads_matrix_and_its_platform_annotation(tmp_path, geo_mirror):
    raw_dir = tmp_path / "raw"

    manifest = fetch_series("GSE10072", raw_dir, base_url=geo_mirror)

    folder = raw_dir / "GSE10072"
    assert manifest["platforms"] == ["GPL96"]
    assert (folder / "GSE10072_series_matrix.txt.gz").exists()
    assert (folder / "GPL96.annot.gz").exists()


def test_fetch_series_writes_a_manifest_with_checksums(tmp_path, geo_mirror):
    raw_dir = tmp_path / "raw"

    fetch_series("GSE10072", raw_dir, base_url=geo_mirror)

    manifest = json.loads((raw_dir / "GSE10072" / "manifest.json").read_text())
    source = Path(urlparse(geo_mirror).path) / "platforms/GPLnnn/GPL96/annot/GPL96.annot.gz"
    expected_sha = hashlib.sha256(source.read_bytes()).hexdigest()
    assert manifest["files"]["annotation"]["GPL96"]["sha256"] == expected_sha
    assert manifest["files"]["series_matrix"]["file"] == "GSE10072_series_matrix.txt.gz"


def test_fetch_series_for_unknown_accession_names_it_in_the_error(tmp_path, geo_mirror):
    with pytest.raises(DownloadError, match="GSE99999"):
        fetch_series("GSE99999", tmp_path / "raw", base_url=geo_mirror)


def test_fetch_again_refuses_a_file_that_changed_since_download(tmp_path, geo_mirror):
    # CI restores data/raw/ from a cache and runs fetch before prepare: fetch must not
    # record a damaged or replaced file as if it were the original download.
    raw_dir = tmp_path / "raw"
    fetch_series("GSE10072", raw_dir, base_url=geo_mirror)
    matrix = raw_dir / "GSE10072" / "GSE10072_series_matrix.txt.gz"
    matrix.write_bytes(matrix.read_bytes() + b"\x00")

    with pytest.raises(DownloadError, match="series_matrix.txt.gz has changed since it was"):
        fetch_series("GSE10072", raw_dir, base_url=geo_mirror)


def test_fetch_again_with_unchanged_files_keeps_the_manifest(tmp_path, geo_mirror):
    raw_dir = tmp_path / "raw"
    first = fetch_series("GSE10072", raw_dir, base_url=geo_mirror)

    assert fetch_series("GSE10072", raw_dir, base_url=geo_mirror) == first
