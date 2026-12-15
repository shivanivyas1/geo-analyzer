"""The data bundle: the files the web app downloads for one dataset, and how to read them back.

    manifest.json    dataset facts, the size and SHA-256 of every other file, software versions
    expression.f32   the gene x sample matrix: float32, little-endian, one row per gene
    samples.json     sample metadata, one list per column, in matrix column order
    genes.json       gene IDs, symbols, names and the probe kept for each gene, in matrix row order
    gene_sets.json   the gene sets pathway analysis tests: names and Entrez IDs

The manifest's ``results`` lists precomputed analysis results (qc.json, pca.json,
compare.<id>.json, pathways.<id>.json). The page reads those directly; Python reads only
the files above, the ones in the manifest's ``files``.

This module imports only numpy and the standard library, so the browser (Pyodide) can load it
without pandas. Analysis code gets the matrix through ``read_bundle``, at build time and in the
browser alike, so both compute from the same float32 values.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping
from dataclasses import dataclass

import numpy as np

BUNDLE_FORMAT_VERSION = 4
MANIFEST_FILE = "manifest.json"
MATRIX_FILE = "expression.f32"
SAMPLES_FILE = "samples.json"
GENES_FILE = "genes.json"
GENE_SETS_FILE = "gene_sets.json"
MATRIX_DTYPE = "<f4"  # float32, little-endian


@dataclass(frozen=True)
class Bundle:
    """One dataset, as the web app receives it."""

    manifest: dict
    matrix: np.ndarray  # genes x samples, float64
    samples: dict[str, list]  # one list per column; "sample_id" follows the matrix columns
    genes: dict[str, list]  # gene_id, gene_symbol, gene_title, probe_id; in matrix row order
    gene_sets: dict[str, list[str]]  # set name -> Entrez IDs, in file order


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_bundle(files: Mapping[str, bytes]) -> Bundle:
    """Check every file against the manifest, then decode them. Raises ``ValueError``."""
    manifest = json.loads(_require(files, MANIFEST_FILE))
    version = manifest.get("format_version")
    if version != BUNDLE_FORMAT_VERSION:
        raise ValueError(
            f"This data bundle uses format {version}; "
            f"this version reads format {BUNDLE_FORMAT_VERSION}."
        )
    for name, record in manifest["files"].items():
        data = _require(files, name)
        if len(data) != record["bytes"] or sha256_hex(data) != record["sha256"]:
            raise _mismatch(name)

    n_genes, n_samples = manifest["n_genes"], manifest["n_samples"]
    matrix_bytes = _require(files, MATRIX_FILE)
    if len(matrix_bytes) != n_genes * n_samples * np.dtype(MATRIX_DTYPE).itemsize:
        raise _mismatch(MATRIX_FILE)
    matrix = np.frombuffer(matrix_bytes, dtype=MATRIX_DTYPE).reshape(n_genes, n_samples)

    samples = json.loads(_require(files, SAMPLES_FILE))
    genes = json.loads(_require(files, GENES_FILE))
    if len(samples["sample_id"]) != n_samples:
        raise _mismatch(SAMPLES_FILE)
    if len(genes["gene_id"]) != n_genes:
        raise _mismatch(GENES_FILE)
    gene_sets = json.loads(_require(files, GENE_SETS_FILE))
    if len(gene_sets["name"]) != len(gene_sets["gene_ids"]):
        raise _mismatch(GENE_SETS_FILE)
    return Bundle(
        manifest,
        matrix.astype(np.float64),
        samples,
        genes,
        dict(zip(gene_sets["name"], gene_sets["gene_ids"], strict=True)),
    )


def _require(files: Mapping[str, bytes], name: str) -> bytes:
    if name not in files:
        raise ValueError(f"The data bundle is missing {name}.")
    return files[name]


def _mismatch(name: str) -> ValueError:
    return ValueError(
        f"{name} does not match {MANIFEST_FILE} (size or checksum). "
        "The download may be incomplete or out of date."
    )
