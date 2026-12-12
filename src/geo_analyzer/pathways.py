"""Pathway analysis: which gene sets hold more of the changed genes than chance would give.

Over-representation analysis: a one-sided hypergeometric test per gene set, the same as
Fisher's exact test, with Benjamini-Hochberg FDR across the sets tested.
"""

from __future__ import annotations

import math
from collections.abc import Collection, Mapping, Sequence

import numpy as np
from scipy.stats import hypergeom

from geo_analyzer.config import GENE_SET_MAX, GENE_SET_MIN
from geo_analyzer.stats import bh_fdr


def over_representation(
    changed: Collection[str],
    background: Sequence[str],
    gene_sets: Mapping[str, Sequence[str]],
    min_size: int = GENE_SET_MIN,
    max_size: int = GENE_SET_MAX,
) -> dict[str, list]:
    """Test each gene set for more changed genes than chance would give.

    ``background`` is every gene that could have changed (the genes in the data). A set's
    ``size`` counts only its genes in the background; sets whose size is outside
    [min_size, max_size] are left out. Rows are sorted by p, then by name.
    """
    universe = set(background)
    changed = set(changed)
    if not changed <= universe:
        raise ValueError("Every changed gene must be in the background.")
    m, n_changed = len(universe), len(changed)

    rows = []
    for name, genes in gene_sets.items():
        members = [gene for gene in dict.fromkeys(genes) if gene in universe]
        size = len(members)
        if not min_size <= size <= max_size:
            continue
        hits = [gene for gene in members if gene in changed]
        k = len(hits)
        expected = n_changed * size / m
        fold = k / expected if expected else math.nan
        p = float(hypergeom.sf(k - 1, m, size, n_changed))  # P(X >= k)
        rows.append((name, size, k, expected, fold, p, hits))
    rows.sort(key=lambda row: (row[5], row[0]))

    columns = ("name", "size", "overlap", "expected", "fold_enrichment", "p", "genes")
    table = {column: [row[i] for row in rows] for i, column in enumerate(columns)}
    table["fdr"] = bh_fdr(np.array(table["p"], dtype=float)).tolist()
    return table
