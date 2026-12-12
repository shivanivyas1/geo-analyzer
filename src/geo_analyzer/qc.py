"""Quality checks on an expression matrix (genes x samples).

Per-sample quartiles (the Quality step's boxplot), the correlation between every pair of
samples, and flags for samples that look unlike the others. Flags are advice: no sample is
ever removed automatically.
"""

from __future__ import annotations

import numpy as np
from scipy.stats import median_abs_deviation

from geo_analyzer.config import OUTLIER_MADS

# The five numbers of a boxplot, in drawing order.
QUARTILES = ("min", "q1", "median", "q3", "max")
_PERCENTILES = (0, 25, 50, 75, 100)


def sample_quartiles(matrix: np.ndarray) -> dict[str, list[float | None]]:
    """Minimum, quartiles and maximum of each sample (column), ignoring missing values.

    Quartiles use linear interpolation: numpy's default, the same as R's ``quantile()`` type 7
    (decision D9). A sample with no values at all gets ``None``.
    """
    values = np.asarray(matrix, dtype=float)
    if values.ndim != 2:
        raise ValueError(f"Expected a 2-D matrix (genes x samples), got {values.ndim}-D")
    if values.size == 0:
        raise ValueError("The expression matrix is empty")

    # numpy warns about columns with no values at all, so only those with values are computed.
    has_values = ~np.isnan(values).all(axis=0)
    stats = np.full((len(_PERCENTILES), values.shape[1]), np.nan)
    if has_values.any():
        stats[:, has_values] = np.nanpercentile(values[:, has_values], _PERCENTILES, axis=0)
    return {
        key: [None if np.isnan(value) else float(value) for value in row]
        for key, row in zip(QUARTILES, stats, strict=True)
    }


def sample_correlations(matrix: np.ndarray) -> np.ndarray:
    """Pearson correlation between every pair of samples (columns), over the genes that have
    a value in every sample."""
    values = np.asarray(matrix, dtype=float)
    complete = values[~np.isnan(values).any(axis=1)]
    return np.corrcoef(complete, rowvar=False)


def median_correlations(correlations: np.ndarray) -> np.ndarray:
    """Each sample's median correlation to the other samples (its own 1.0 left out)."""
    corr = np.asarray(correlations, dtype=float)
    others = ~np.eye(corr.shape[0], dtype=bool)
    return np.array([np.median(row[keep]) for row, keep in zip(corr, others, strict=True)])


def flag_outliers(values: np.ndarray, n_mads: float = OUTLIER_MADS) -> tuple[np.ndarray, float]:
    """Flag values more than ``n_mads`` scaled MADs below the median (decision D12).

    The MAD (median absolute deviation) is scaled by 1.4826, so it estimates a standard
    deviation for normally distributed values. Returns the flags and the cutoff.
    """
    values = np.asarray(values, dtype=float)
    center = float(np.median(values))
    spread = float(median_abs_deviation(values, scale="normal"))
    cutoff = center - n_mads * spread
    return values < cutoff, cutoff
