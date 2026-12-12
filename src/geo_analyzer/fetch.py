"""Download GEO files to ``data/raw/<accession>/`` (command line only).

This is the only module that touches the network. Browser code never imports it: in the
browser, files are fetched with ``pyodide.http.pyfetch`` and handed to the same parsers.

Every download is recorded in ``manifest.json`` (URL, size, SHA-256 checksum, time), so an
analysis can always say exactly which input files it used.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import re
import shutil
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path

from geo_analyzer import __version__
from geo_analyzer.config import GEO_BASE_URL
from geo_analyzer.geo_parse import SERIES_TABLE_BEGIN, parse_metadata_line

USER_AGENT = f"geo-analyzer/{__version__} (educational bioinformatics project)"
ACCESSION_PATTERN = re.compile(r"(GSE|GPL)(\d+)")


class DownloadError(RuntimeError):
    """A file could not be downloaded."""


@dataclass(frozen=True)
class FileRecord:
    """Where a file came from and how to check it hasn't changed."""

    url: str
    file: str
    bytes: int
    sha256: str
    downloaded_at: str


def geo_folder(accession: str) -> str:
    """GEO groups files in folders of 1,000: GSE10072 -> GSE10nnn, GPL96 -> GPLnnn."""
    match = ACCESSION_PATTERN.fullmatch(accession)
    if not match:
        raise ValueError(
            f"'{accession}' is not a GEO series (GSE...) or platform (GPL...) accession."
        )
    prefix, number = match.groups()
    return f"{prefix}{number[:-3]}nnn"


def series_matrix_url(accession: str, base_url: str = GEO_BASE_URL) -> str:
    """URL of a series' processed data, e.g. GSE10072 -> .../GSE10072_series_matrix.txt.gz."""
    folder = geo_folder(accession)
    return f"{base_url}/series/{folder}/{accession}/matrix/{accession}_series_matrix.txt.gz"


def platform_annot_url(platform: str, base_url: str = GEO_BASE_URL) -> str:
    """URL of a platform's probe-to-gene annotation, e.g. GPL96 -> .../GPL96.annot.gz."""
    return f"{base_url}/platforms/{geo_folder(platform)}/{platform}/annot/{platform}.annot.gz"


def download_file(
    url: str, destination: Path, *, force: bool = False, timeout: int = 120
) -> FileRecord:
    """Download ``url`` to ``destination`` unless it is already there (or ``force``)."""
    destination = Path(destination)
    if destination.exists() and not force:
        return _record(url, destination)

    destination.parent.mkdir(parents=True, exist_ok=True)
    partial = destination.with_name(destination.name + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with (
            urllib.request.urlopen(request, timeout=timeout) as response,
            partial.open("wb") as out,
        ):
            shutil.copyfileobj(response, out, length=1024 * 1024)
    except (urllib.error.URLError, OSError) as error:
        partial.unlink(missing_ok=True)
        reason = getattr(error, "reason", error)
        raise DownloadError(f"Could not download {url}: {reason}") from error
    partial.replace(destination)  # only a complete download gets the real name
    return _record(url, destination)


def read_series_platforms(path: Path) -> list[str]:
    """Read just the header of a gzipped series matrix and return its platform IDs."""
    platforms: list[str] = []
    with gzip.open(path, "rt", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            if line.strip().lower() == SERIES_TABLE_BEGIN:
                break
            if line.startswith("!Series_platform_id"):
                platforms.extend(parse_metadata_line(line)[1])
    return platforms


def fetch_series(
    accession: str, raw_dir: Path, *, base_url: str = GEO_BASE_URL, force: bool = False
) -> dict:
    """Download a series matrix and its platform annotation, and write ``manifest.json``."""
    folder = Path(raw_dir) / accession
    try:
        matrix = download_file(
            series_matrix_url(accession, base_url),
            folder / f"{accession}_series_matrix.txt.gz",
            force=force,
        )
    except DownloadError as error:
        raise DownloadError(
            f"{error}\nCheck that {accession} exists. Series spanning several platforms "
            "(files named GSE...-GPL..._series_matrix.txt.gz) are not supported yet."
        ) from error

    platforms = read_series_platforms(folder / matrix.file)
    if len(platforms) != 1:
        raise DownloadError(
            f"{accession} lists {len(platforms)} platforms {platforms}; exactly one is supported."
        )
    annotations = {
        platform: download_file(
            platform_annot_url(platform, base_url), folder / f"{platform}.annot.gz", force=force
        )
        for platform in platforms
    }

    manifest = {
        "accession": accession,
        "platforms": platforms,
        "files": {
            "series_matrix": asdict(matrix),
            "annotation": {platform: asdict(record) for platform, record in annotations.items()},
        },
        "tool": f"geo-analyzer {__version__}",
    }
    (folder / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    return manifest


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _record(url: str, path: Path) -> FileRecord:
    stat = path.stat()
    return FileRecord(
        url=url,
        file=path.name,
        bytes=stat.st_size,
        sha256=sha256_of(path),
        downloaded_at=datetime.fromtimestamp(stat.st_mtime, UTC).isoformat(timespec="seconds"),
    )
