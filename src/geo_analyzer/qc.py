"""Quality checks on an expression matrix (genes x samples).

Milestone 2 has per-sample quartiles, drawn as the Quality step's boxplot. Milestone 3 adds
sample-to-sample correlation and outlier flags.
"""

from __future__ import annotations

import numpy as np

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
