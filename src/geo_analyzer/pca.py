"""Sample map: principal component analysis (PCA) of the samples, and tests of which sample
traits line up with each component."""

from __future__ import annotations

import numbers
import warnings
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

import numpy as np
from scipy import stats

from geo_analyzer.config import PCA_COMPONENTS, PCA_TRAIT_PCS
from geo_analyzer.stats import bh_fdr


@dataclass(frozen=True)
class Pca:
    scores: np.ndarray  # samples x k
    variance_explained: np.ndarray  # k fractions of the total variance


def pca(matrix: np.ndarray, n_components: int = PCA_COMPONENTS) -> Pca:
    """PCA of the samples (columns) of a genes x samples matrix.

    Uses the genes with a value in every sample, each centered on its mean. Keeps at most
    ``n_components`` components, and never more than samples - 1 or the number of genes.
    In each component the gene with the largest absolute loading is positive, so the
    picture does not flip between runs or machines.
    """
    values = np.asarray(matrix, dtype=float)
    complete = values[~np.isnan(values).any(axis=1)]
    centered = (complete - complete.mean(axis=1, keepdims=True)).T  # samples x genes
    u, s, vt = np.linalg.svd(centered, full_matrices=False)
    n_samples, n_genes = centered.shape
    k = min(n_components, n_samples - 1, n_genes)
    largest = np.argmax(np.abs(vt[:k]), axis=1)
    signs = np.sign(vt[np.arange(k), largest])
    return Pca(scores=u[:, :k] * s[:k] * signs, variance_explained=s[:k] ** 2 / np.sum(s**2))


def trait_associations(
    scores: np.ndarray, traits: Mapping[str, Sequence], n_pcs: int = PCA_TRAIT_PCS
) -> dict[str, list]:
    """Test each of the first ``n_pcs`` components against each sample trait.

    Number traits get Spearman correlation; text traits get Kruskal-Wallis. Samples with a
    missing value are left out of that trait's tests, and a trait with fewer than 2
    distinct values is skipped. A test SciPy cannot compute gets NaN. ``fdr`` is
    Benjamini-Hochberg over every row.
    """
    scores = np.asarray(scores, dtype=float)
    table: dict[str, list] = {"trait": [], "pc": [], "test": [], "statistic": [], "p": []}
    for trait, values in traits.items():
        keep = [i for i, value in enumerate(values) if not _missing(value)]
        kept = [values[i] for i in keep]
        if len(set(kept)) < 2:
            continue
        numeric = all(_is_number(value) for value in kept)
        for pc in range(min(n_pcs, scores.shape[1])):
            x = scores[keep, pc]
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                if numeric:
                    result = stats.spearmanr(x, kept)
                else:
                    groups = np.array(kept, dtype=object)
                    result = stats.kruskal(*(x[groups == g] for g in dict.fromkeys(kept)))
            table["trait"].append(trait)
            table["pc"].append(pc + 1)
            table["test"].append("spearman" if numeric else "kruskal")
            table["statistic"].append(float(result.statistic))
            table["p"].append(float(result.pvalue))
    table["fdr"] = bh_fdr(np.array(table["p"], dtype=float)).tolist()
    return table


def _missing(value: object) -> bool:
    return value is None or (isinstance(value, float) and np.isnan(value))


def _is_number(value: object) -> bool:
    return isinstance(value, numbers.Real) and not isinstance(value, (bool, np.bool_))
